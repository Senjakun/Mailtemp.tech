const SMTPServer = require("smtp-server").SMTPServer;
const parser = require("mailparser").simpleParser;
const fs = require('fs');
const path = require('path');
const config = require('../config');

// File-based storage paths
const emailsDir = path.join(__dirname, '..', 'storage', 'emails');
const attachmentsDir = path.join(__dirname, '..', 'storage', 'attachments');

// Ensure directories exist
function ensureDirectories() {
    if (!fs.existsSync(path.join(__dirname, '..', 'storage'))) {
        fs.mkdirSync(path.join(__dirname, '..', 'storage'));
    }
    if (!fs.existsSync(emailsDir)) {
        fs.mkdirSync(emailsDir);
    }
    if (!fs.existsSync(attachmentsDir)) {
        fs.mkdirSync(attachmentsDir);
    }
}

// File-based email storage functions
function getEmailFile(recipient) {
    const safeRecipient = recipient.replace(/[^a-zA-Z0-9@.-]/g, '_');
    return path.join(emailsDir, `${safeRecipient}.json`);
}

function loadEmails(recipient) {
    try {
        const emailFile = getEmailFile(recipient);
        if (fs.existsSync(emailFile)) {
            const data = fs.readFileSync(emailFile, 'utf8');
            return JSON.parse(data);
        }
        return [];
    } catch (error) {
        console.error('Error loading emails for', recipient, ':', error);
        return [];
    }
}

function saveEmails(recipient, emails) {
    try {
        const emailFile = getEmailFile(recipient);
        // Limit emails per address to prevent memory issues
        const limitedEmails = emails.slice(0, config.email.maxEmailsPerAddress);
        fs.writeFileSync(emailFile, JSON.stringify(limitedEmails, null, 2), 'utf8');
        return true;
    } catch (error) {
        console.error('Error saving emails for', recipient, ':', error);
        return false;
    }
}

function normalizeEmail(email) {
    return email.toLowerCase().trim();
}

function isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
}

function createEmailHash(email) {
    return `${email.from}_${email.subject}_${email.html}_${JSON.stringify(email.attachments)}`;
}

function generateUniqueFilename(filename) {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substr(2, 9);
    const ext = path.extname(filename);
    const name = path.basename(filename, ext);
    return `${name}_${timestamp}_${random}${ext}`;
}

// Cleanup old files to prevent disk space issues
function cleanupOldFiles() {
    try {
        const maxAge = 7 * 24 * 60 * 60 * 1000; // 7 days
        const now = Date.now();
        
        // Clean up old email files
        fs.readdirSync(emailsDir).forEach(file => {
            const filePath = path.join(emailsDir, file);
            const stats = fs.statSync(filePath);
            if (now - stats.mtime.getTime() > maxAge) {
                fs.unlinkSync(filePath);
                console.log(`Deleted old email file: ${file}`);
            }
        });
        
        // Clean up old attachments
        fs.readdirSync(attachmentsDir).forEach(file => {
            const filePath = path.join(attachmentsDir, file);
            const stats = fs.statSync(filePath);
            if (now - stats.mtime.getTime() > maxAge) {
                fs.unlinkSync(filePath);
                console.log(`Deleted old attachment: ${file}`);
            }
        });
        
        console.log('Cleanup completed successfully');
    } catch (error) {
        console.error('Error during cleanup:', error);
    }
}

function checkStorageUsage() {
    try {
        let totalSize = 0;
        
        // Check emails directory
        if (fs.existsSync(emailsDir)) {
            fs.readdirSync(emailsDir).forEach(file => {
                const filePath = path.join(emailsDir, file);
                totalSize += fs.statSync(filePath).size;
            });
        }
        
        // Check attachments directory
        if (fs.existsSync(attachmentsDir)) {
            fs.readdirSync(attachmentsDir).forEach(file => {
                const filePath = path.join(attachmentsDir, file);
                totalSize += fs.statSync(filePath).size;
            });
        }
        
        console.log(`Total storage usage: ${Math.round(totalSize / 1024 / 1024)}MB`);
        
        // If storage exceeds limit, trigger cleanup
        if (totalSize > config.email.maxStorageSize) {
            console.log('Storage limit exceeded, triggering cleanup...');
            cleanupOldFiles();
        }
        
        return totalSize;
    } catch (error) {
        console.error('Error checking storage usage:', error);
        return 0;
    }
}

let smtpServer = null;

function init(app) {
    ensureDirectories();
    
    // Start SMTP server
    smtpServer = new SMTPServer({
        onData(stream, session, callback) {
            parser(stream, {}, (err, parsed) => {
                if (err) {
                    console.log("SMTP Parser Error:", err);
                    return callback(err);
                }

                try {
                    const recipient = normalizeEmail(session.envelope.rcptTo[0].address);
                    console.log('Receiving email for:', recipient);

                    // Load existing emails from file
                    let emails = loadEmails(recipient);

                    let attachments = [];
                    if (parsed.attachments && parsed.attachments.length > 0) {
                        parsed.attachments.forEach(attachment => {
                            if (attachment.content.length > config.email.maxAttachmentSize) {
                                console.warn(`Attachment ${attachment.filename} too large, skipped`);
                                return;
                            }
                            const safeFilename = generateUniqueFilename(attachment.filename);
                            const attachmentPath = path.join(attachmentsDir, safeFilename);
                            try {
                                fs.writeFileSync(attachmentPath, attachment.content);
                                attachments.push({
                                    filename: attachment.filename,
                                    savedAs: safeFilename,
                                    contentType: attachment.contentType,
                                    path: `/attachments/${safeFilename}`
                                });
                            } catch (error) {
                                console.error('Error saving attachment:', error);
                            }
                        });
                    }

                    const newEmail = {
                        from: parsed.from.text,
                        subject: parsed.subject || '(no subject)',
                        text: parsed.text || '',
                        html: parsed.html || '',
                        attachments: attachments,
                        time: new Date().toISOString(),
                        count: 1
                    };

                    // DEBUGGING: Log email content untuk troubleshooting
                    console.log('=== EMAIL DEBUG ===');
                    console.log('From:', newEmail.from);
                    console.log('Subject:', newEmail.subject);
                    console.log('HTML Length:', newEmail.html.length);
                    console.log('HTML Content:', JSON.stringify(newEmail.html).substring(0, 200) + '...');
                    console.log('TEXT Content:', JSON.stringify(newEmail.text).substring(0, 200) + '...');

                    const newEmailHash = createEmailHash(newEmail);
                    console.log('Generated Hash:', newEmailHash.substring(0, 50) + '...');

                    const existingEmailIndex = emails.findIndex(email => {
                        const existingHash = createEmailHash(email);
                        const isMatch = existingHash === newEmailHash;
                        
                        if (isMatch) {
                            console.log('DUPLICATE EMAIL DETECTED!');
                            console.log('Existing Email Hash:', existingHash.substring(0, 50) + '...');
                            console.log('New Email Hash:', newEmailHash.substring(0, 50) + '...');
                            console.log('HTML Match:', email.html === newEmail.html);
                            console.log('Subject Match:', email.subject === newEmail.subject);
                            console.log('From Match:', email.from === newEmail.from);
                        }
                        
                        return isMatch;
                    });
                    console.log('===================');

                    if (existingEmailIndex !== -1) {
                        emails[existingEmailIndex].count++;
                        emails[existingEmailIndex].time = newEmail.time;
                        console.log(`Duplicate email found, incrementing counter to ${emails[existingEmailIndex].count}`);
                    } else {
                        emails.unshift(newEmail);
                        console.log('New unique email added to list');
                    }

                    // Save to file
                    saveEmails(recipient, emails);

                    stream.on("end", callback);
                } catch (e) {
                    console.error("SMTP handler error:", e);
                    callback();
                }
            });
        },
        disabledCommands: ['AUTH']
    });

    smtpServer.listen(25, "0.0.0.0", () => {
        console.log("SMTP server listening on port 25");
    });

    // Serve attachments
    app.use('/attachments', require('express').static(attachmentsDir));

    // Email routes
    app.get("/email", (req, res) => {
        res.send(`
            <!DOCTYPE html>
            <html lang="id">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Temporary Email Service</title>
                <style>
                    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                    
                    * {
                        margin: 0;
                        padding: 0;
                        box-sizing: border-box;
                    }
                    
                    body {
                        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        display: flex;
                        justify-content: center;
                        align-items: center;
                        min-height: 100vh;
                        margin: 0;
                        padding: 20px;
                        box-sizing: border-box;
                    }
                    .container {
                        background: rgba(255, 255, 255, 0.95);
                        backdrop-filter: blur(10px);
                        padding: 40px;
                        border-radius: 24px;
                        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                        text-align: center;
                        max-width: 520px;
                        width: 100%;
                        animation: slideUp 0.5s ease-out;
                    }
                    @keyframes slideUp {
                        from {
                            opacity: 0;
                            transform: translateY(30px);
                        }
                        to {
                            opacity: 1;
                            transform: translateY(0);
                        }
                    }
                    h1 {
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        -webkit-background-clip: text;
                        -webkit-text-fill-color: transparent;
                        background-clip: text;
                        margin-bottom: 12px;
                        font-size: 2.2em;
                        font-weight: 700;
                        letter-spacing: -0.5px;
                    }
                    .subtitle {
                        color: #6b7280;
                        font-size: 0.95em;
                        margin-bottom: 30px;
                        font-weight: 500;
                    }
                    .info-box {
                        background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%);
                        border: none;
                        border-radius: 16px;
                        padding: 20px;
                        margin-bottom: 30px;
                        color: #166534;
                        font-size: 0.9em;
                        line-height: 1.6;
                    }
                    form {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        gap: 16px;
                    }
                    label {
                        font-size: 1em;
                        font-weight: 600;
                        color: #374151;
                    }
                    input {
                        width: 100%;
                        max-width: 380px;
                        padding: 14px 18px;
                        border: 2px solid #e5e7eb;
                        border-radius: 12px;
                        font-size: 16px;
                        transition: all 0.3s;
                        box-sizing: border-box;
                        font-family: 'Inter', sans-serif;
                    }
                    input:focus {
                        border-color: #667eea;
                        outline: none;
                        box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
                    }
                    button {
                        padding: 14px 32px;
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        color: #fff;
                        border: none;
                        border-radius: 12px;
                        cursor: pointer;
                        font-size: 15px;
                        font-weight: 600;
                        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                        font-family: 'Inter', sans-serif;
                    }
                    button:hover {
                        transform: translateY(-3px);
                        box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                    }
                    .back-button {
                        background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%);
                        margin-top: 8px;
                    }
                    .back-button:hover {
                        box-shadow: 0 10px 25px rgba(107, 114, 128, 0.3);
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <h1>📧 Temporary Mail</h1>
                    <p class="subtitle">Cek inbox email kamu dengan mudah</p>
                    <div class="info-box">
                        <strong>💾 Optimized Service</strong><br>
                        • File-based storage<br>
                        • Auto cleanup system<br>
                        • Memory-efficient processing
                    </div>
                    <form id="emailForm">
                        <label for="recipient">Masukkan Alamat Email:</label>
                        <input type="email" id="recipient" name="recipient" required placeholder="yourmail@domain.com">
                        <button type="submit">🔍 Cek Inbox</button>
                        <button type="button" class="back-button" onclick="goHome()">← Kembali</button>
                    </form>
                </div>
                <script>
                    document.getElementById('emailForm').addEventListener('submit', function(event) {
                        event.preventDefault();
                        let recipient = document.getElementById('recipient').value;
                        window.location.href = '/email/' + encodeURIComponent(recipient);
                    });
                    
                    function goHome() {
                        window.location.href = '/';
                    }
                </script>
            </body>
            </html>
        `);
    });

    app.get("/email/:recipient", (req, res) => {
        try {
            const recipient = req.params.recipient;
            const emailKey = decodeURIComponent(recipient);

            // Load emails from file
            const emails = loadEmails(emailKey);

            if (emails.length === 0) {
                return res.send(`
                    <!DOCTYPE html>
                    <html lang="id">
                    <head>
                        <meta charset="UTF-8">
                        <meta name="viewport" content="width=device-width, initial-scale=1.0">
                        <title>Inbox Kosong</title>
                        <style>
                            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                            
                            * {
                                margin: 0;
                                padding: 0;
                                box-sizing: border-box;
                            }
                            
                            body {
                                font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                                display: flex;
                                justify-content: center;
                                align-items: center;
                                min-height: 100vh;
                                margin: 0;
                                padding: 20px;
                                box-sizing: border-box;
                            }
                            .container {
                                background: rgba(255, 255, 255, 0.95);
                                backdrop-filter: blur(10px);
                                padding: 50px 40px;
                                border-radius: 24px;
                                box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                                text-align: center;
                                max-width: 520px;
                                width: 100%;
                                animation: slideUp 0.5s ease-out;
                            }
                            @keyframes slideUp {
                                from {
                                    opacity: 0;
                                    transform: translateY(30px);
                                }
                                to {
                                    opacity: 1;
                                    transform: translateY(0);
                                }
                            }
                            .emoji {
                                font-size: 4em;
                                margin-bottom: 20px;
                                animation: float 3s ease-in-out infinite;
                            }
                            @keyframes float {
                                0%, 100% { transform: translateY(0); }
                                50% { transform: translateY(-10px); }
                            }
                            h1 { 
                                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                                -webkit-background-clip: text;
                                -webkit-text-fill-color: transparent;
                                background-clip: text;
                                margin-bottom: 12px;
                                font-size: 2em;
                                font-weight: 700;
                            }
                            p { 
                                font-size: 1em; 
                                color: #6b7280; 
                                margin-bottom: 30px;
                                line-height: 1.6;
                            }
                            .email-badge {
                                display: inline-block;
                                background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%);
                                color: #166534;
                                padding: 8px 16px;
                                border-radius: 8px;
                                font-weight: 600;
                                margin: 12px 0 30px;
                                font-size: 0.9em;
                            }
                            .button-container { 
                                display: flex; 
                                flex-direction: column; 
                                gap: 12px; 
                            }
                            a {
                                display: inline-block;
                                padding: 14px 28px;
                                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                                color: #fff;
                                border-radius: 12px;
                                text-decoration: none;
                                font-weight: 600;
                                transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                                font-family: 'Inter', sans-serif;
                            }
                            a:hover {
                                transform: translateY(-3px);
                                box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                            }
                            .secondary { 
                                background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%);
                            }
                            .secondary:hover { 
                                box-shadow: 0 10px 25px rgba(107, 114, 128, 0.3);
                            }
                        </style>
                    </head>
                    <body>
                        <div class="container">
                            <div class="emoji">📭</div>
                            <h1>Inbox Kosong</h1>
                            <p>Belum ada pesan masuk untuk</p>
                            <div class="email-badge">${emailKey}</div>
                            <div class="button-container">
                                <a href="/email/${encodeURIComponent(recipient)}" onclick="window.location.reload();">🔄 Refresh</a>
                                <a href="/email" class="secondary">← Kembali</a>
                                <a href="/" class="secondary">🏠 Zync Hub</a>
                            </div>
                        </div>
                    </body>
                    </html>
                `);
            }

            res.send(`
                <!DOCTYPE html>
                <html lang="id">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <title>Inbox - ${recipient}</title>
                    <style>
                        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                        
                        * {
                            margin: 0;
                            padding: 0;
                            box-sizing: border-box;
                        }
                        
                        html {
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                            background-attachment: fixed;
                            min-height: 100vh;
                            overflow-x: hidden;
                        }
                        
                        body {
                            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%) !important;
                            background-attachment: fixed !important;
                            background-size: cover !important;
                            display: flex;
                            justify-content: center;
                            align-items: flex-start;
                            min-height: 100vh;
                            width: 100%;
                            margin: 0;
                            padding: 20px;
                            box-sizing: border-box;
                            overflow-x: hidden;
                        }
                        .container {
                            background: rgba(255, 255, 255, 0.95);
                            backdrop-filter: blur(10px);
                            padding: 40px;
                            border-radius: 24px;
                            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                            width: 100%;
                            max-width: 1200px;
                            margin: 20px auto;
                            animation: slideUp 0.5s ease-out;
                        }
                        @keyframes slideUp {
                            from {
                                opacity: 0;
                                transform: translateY(30px);
                            }
                            to {
                                opacity: 1;
                                transform: translateY(0);
                            }
                        }
                        h1 { 
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                            -webkit-background-clip: text;
                            -webkit-text-fill-color: transparent;
                            background-clip: text;
                            text-align: center; 
                            margin-bottom: 30px;
                            font-size: 2em;
                            font-weight: 700;
                            word-break: break-word;
                        }
                        .button-container {
                            display: flex;
                            justify-content: center;
                            gap: 12px;
                            margin-bottom: 25px;
                            flex-wrap: wrap;
                        }
                        .table-container {
                            max-height: 520px;
                            overflow-y: auto;
                            margin-top: 20px;
                            border-radius: 16px;
                            border: 2px solid #e5e7eb;
                            background: white;
                            overflow-x: auto;
                            -webkit-overflow-scrolling: touch;
                        }
                        table { 
                            width: 100%; 
                            border-collapse: collapse;
                            min-width: 600px;
                        }
                        th, td { 
                            padding: 16px; 
                            text-align: left; 
                            border-bottom: 1px solid #f3f4f6;
                            word-break: break-word;
                        }
                        th { 
                            background: linear-gradient(135deg, #f9fafb 0%, #f3f4f6 100%);
                            position: sticky; 
                            top: 0;
                            font-weight: 600;
                            color: #374151;
                            z-index: 10;
                            white-space: nowrap;
                        }
                        td {
                            max-width: 200px;
                        }
                        td:first-child {
                            max-width: 150px;
                        }
                        td:nth-child(2) {
                            max-width: 250px;
                        }
                        tr:hover { background-color: #f9fafb; }
                        a { 
                            color: #667eea; 
                            text-decoration: none; 
                            font-weight: 500;
                            display: block;
                            overflow: hidden;
                            text-overflow: ellipsis;
                            white-space: nowrap;
                        }
                        a:hover { text-decoration: underline; }
                        .button {
                            padding: 12px 24px;
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                            color: #fff;
                            border: none;
                            border-radius: 12px;
                            cursor: pointer;
                            text-decoration: none;
                            font-weight: 600;
                            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                            font-family: 'Inter', sans-serif;
                            font-size: 14px;
                        }
                        .button:hover { 
                            transform: translateY(-3px);
                            box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                        }
                        .button.secondary { 
                            background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%);
                        }
                        .button.secondary:hover { 
                            box-shadow: 0 10px 25px rgba(107, 114, 128, 0.3);
                        }
                        .email-count { 
                            font-size: 0.85em; 
                            color: #10b981; 
                            font-weight: 600;
                            background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%);
                            padding: 4px 10px;
                            border-radius: 6px;
                            white-space: nowrap;
                            display: inline-block;
                        }
                        .new-badge {
                            background: linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%);
                            color: #1e40af;
                        }
                        
                        /* Mobile Responsive */
                        @media (max-width: 768px) {
                            body {
                                padding: 10px;
                            }
                            
                            .container {
                                padding: 20px 16px;
                                border-radius: 16px;
                                margin: 10px auto;
                            }
                            
                            h1 {
                                font-size: 1.5em;
                                margin-bottom: 20px;
                            }
                            
                            .button-container {
                                gap: 8px;
                                margin-bottom: 20px;
                            }
                            
                            .button {
                                padding: 10px 16px;
                                font-size: 13px;
                                flex: 1;
                                min-width: 100px;
                            }
                            
                            .table-container {
                                max-height: 60vh;
                                border-radius: 12px;
                                border: 1px solid #e5e7eb;
                                margin-top: 15px;
                            }
                            
                            table {
                                min-width: 100%;
                                font-size: 14px;
                            }
                            
                            th, td {
                                padding: 12px 8px;
                                font-size: 13px;
                            }
                            
                            th {
                                font-size: 12px;
                                padding: 10px 8px;
                            }
                            
                            td {
                                max-width: none;
                            }
                            
                            td:first-child {
                                max-width: 120px;
                            }
                            
                            td:nth-child(2) {
                                max-width: 180px;
                            }
                            
                            a {
                                white-space: normal;
                                word-break: break-word;
                                line-height: 1.4;
                            }
                        }
                        
                        @media (max-width: 480px) {
                            body {
                                padding: 8px;
                            }
                            
                            .container {
                                padding: 16px 12px;
                            }
                            
                            h1 {
                                font-size: 1.3em;
                            }
                            
                            .button {
                                padding: 10px 12px;
                                font-size: 12px;
                            }
                            
                            th, td {
                                padding: 10px 6px;
                                font-size: 12px;
                            }
                            
                            th {
                                font-size: 11px;
                                padding: 8px 6px;
                            }
                        }
                    </style>
                    <script>
                        function openEmail(event, url) {
                            event.preventDefault();
                            window.location.href = url;
                        }
                        function fetchEmails() {
                            window.location.reload();
                        }
                        function goBack() {
                            window.location.href = '/email';
                        }
                        function goHome() {
                            window.location.href = '/';
                        }
                    </script>
                </head>
                <body>
                    <div class="container">
                        <h1>📬 Inbox - ${recipient}</h1>
                        <div class="button-container">
                            <button class="button" onclick="fetchEmails()">🔄 Refresh</button>
                            <button class="button secondary" onclick="goBack()">← Kembali</button>
                            <button class="button secondary" onclick="goHome()">🏠 Zync Hub</button>
                        </div>
                        <div class="table-container">
                            <table>
                                <thead>
                                    <tr>
                                        <th>📨 Pengirim</th>
                                        <th>💬 Subjek</th>
                                        <th>🕒 Waktu</th>
                                        <th>✨ Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${emails.map((email, index) => `
                                        <tr>
                                            <td><a href="/email/${encodeURIComponent(recipient)}/${index}" onclick="openEmail(event, this.href)">${email.from}</a></td>
                                            <td><a href="/email/${encodeURIComponent(recipient)}/${index}" onclick="openEmail(event, this.href)">${email.subject}</a></td>
                                            <td>${new Date(email.time).toLocaleString('id-ID')}</td>
                                            <td><span class="email-count ${email.count === 1 ? 'new-badge' : ''}">${email.count > 1 ? `${email.count}x` : 'Baru'}</span></td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </body>
                </html>
            `);
        } catch (e) {
            console.error("Error displaying emails:", e);
            res.status(500).send("Terjadi kesalahan saat memproses permintaan.");
        }
    });

    app.get("/email/:recipient/:id", (req, res) => {
        try {
            const recipient = req.params.recipient;
            const id = parseInt(req.params.id);
            const emailKey = decodeURIComponent(recipient);

            const emails = loadEmails(emailKey);

            if (!emails || !emails[id]) {
                return res.status(404).send(`
                    <!DOCTYPE html>
                    <html lang="id">
                    <head>
                        <meta charset="UTF-8">
                        <meta name="viewport" content="width=device-width, initial-scale=1.0">
                        <title>Email Tidak Ditemukan</title>
                        <style>
                            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                            
                            * {
                                margin: 0;
                                padding: 0;
                                box-sizing: border-box;
                            }
                            
                            body {
                                font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                                display: flex;
                                justify-content: center;
                                align-items: center;
                                min-height: 100vh;
                                margin: 0;
                                padding: 20px;
                                box-sizing: border-box;
                            }
                            .container {
                                background: rgba(255, 255, 255, 0.95);
                                backdrop-filter: blur(10px);
                                padding: 50px 40px;
                                border-radius: 24px;
                                box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                                text-align: center;
                                max-width: 520px;
                                width: 100%;
                                animation: slideUp 0.5s ease-out;
                            }
                            @keyframes slideUp {
                                from {
                                    opacity: 0;
                                    transform: translateY(30px);
                                }
                                to {
                                    opacity: 1;
                                    transform: translateY(0);
                                }
                            }
                            .emoji {
                                font-size: 4em;
                                margin-bottom: 20px;
                            }
                            h1 { 
                                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                                -webkit-background-clip: text;
                                -webkit-text-fill-color: transparent;
                                background-clip: text;
                                margin-bottom: 16px;
                                font-size: 2em;
                                font-weight: 700;
                            }
                            p { 
                                font-size: 1em; 
                                color: #6b7280;
                                margin-bottom: 30px;
                            }
                            .button-container { 
                                display: flex; 
                                flex-direction: column; 
                                gap: 12px;
                            }
                            a {
                                display: inline-block;
                                padding: 14px 28px;
                                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                                color: #fff;
                                border-radius: 12px;
                                text-decoration: none;
                                font-weight: 600;
                                transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                                font-family: 'Inter', sans-serif;
                            }
                            a:hover { 
                                transform: translateY(-3px);
                                box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                            }
                            .secondary { 
                                background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%);
                            }
                            .secondary:hover { 
                                box-shadow: 0 10px 25px rgba(107, 114, 128, 0.3);
                            }
                        </style>
                    </head>
                    <body>
                        <div class="container">
                            <div class="emoji">❌</div>
                            <h1>Email Tidak Ditemukan</h1>
                            <p>Pesan dengan ID #${id} tidak ditemukan</p>
                            <div class="button-container">
                                <a href="/email/${encodeURIComponent(recipient)}">← Kembali ke Inbox</a>
                                <a href="/email" class="secondary">Pilih Email Lain</a>
                                <a href="/" class="secondary">🏠 Zync Hub</a>
                            </div>
                        </div>
                    </body>
                    </html>
                `);
            }

            const email = emails[id];

            res.send(`
                <!DOCTYPE html>
                <html lang="id" style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); margin: 0; padding: 0;">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <title>Detail Email - ${recipient}</title>
                    <style>
                        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                        
                        * {
                            margin: 0;
                            padding: 0;
                            box-sizing: border-box;
                        }
                        
                        html {
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%) !important;
                            min-height: 100vh;
                            overflow-x: hidden;
                        }
                        
                        body {
                            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%) !important;
                            background-attachment: fixed !important;
                            background-size: cover !important;
                            display: flex;
                            justify-content: center;
                            align-items: flex-start;
                            min-height: 100vh;
                            width: 100%;
                            margin: 0;
                            padding: 20px;
                            box-sizing: border-box;
                            overflow-x: hidden;
                        }
                        .container {
                            background: rgba(255, 255, 255, 0.95);
                            backdrop-filter: blur(10px);
                            padding: 40px;
                            border-radius: 24px;
                            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                            width: 100%;
                            max-width: 1000px;
                            margin: 20px auto;
                            animation: slideUp 0.5s ease-out;
                        }
                        @keyframes slideUp {
                            from {
                                opacity: 0;
                                transform: translateY(30px);
                            }
                            to {
                                opacity: 1;
                                transform: translateY(0);
                            }
                        }
                        h1 { 
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                            -webkit-background-clip: text;
                            -webkit-text-fill-color: transparent;
                            background-clip: text;
                            text-align: center;
                            margin-bottom: 30px;
                            font-size: 2em;
                            font-weight: 700;
                        }
                        .button-container {
                            display: flex;
                            justify-content: center;
                            gap: 12px;
                            margin-bottom: 25px;
                            flex-wrap: wrap;
                        }
                        table { 
                            width: 100%; 
                            border-collapse: collapse; 
                            margin-bottom: 25px;
                            border-radius: 16px;
                            overflow: hidden;
                        }
                        th, td { 
                            padding: 16px; 
                            text-align: left; 
                            border-bottom: 1px solid #f3f4f6;
                            word-break: break-word;
                        }
                        th { 
                            background: linear-gradient(135deg, #f9fafb 0%, #f3f4f6 100%);
                            font-weight: 600;
                            color: #374151;
                            width: 150px;
                        }
                        td {
                            background: white;
                            word-break: break-word;
                        }
                        .content {
                            border: 2px solid #e5e7eb;
                            border-radius: 16px;
                            padding: 24px;
                            background: white;
                            max-height: 450px;
                            overflow-y: auto;
                        }
                        .content h3 {
                            color: #374151;
                            margin-bottom: 16px;
                            font-size: 1.1em;
                            font-weight: 600;
                        }
                        .content > div {
                            font-size: 14px !important;
                            line-height: 1.6 !important;
                            color: #1f2937 !important;
                        }
                        .content > div * {
                            font-size: 14px !important;
                            line-height: 1.6 !important;
                            color: #1f2937 !important;
                        }
                        .content > div p,
                        .content > div span,
                        .content > div td,
                        .content > div div {
                            font-size: 14px !important;
                            line-height: 1.6 !important;
                        }
                        .content > div table {
                            font-size: 14px !important;
                        }
                        .content > div table * {
                            font-size: 14px !important;
                            line-height: 1.6 !important;
                        }
                        .content pre {
                            font-size: 14px !important;
                            line-height: 1.6 !important;
                            color: #1f2937 !important;
                            font-family: 'Inter', sans-serif !important;
                            white-space: pre-wrap !important;
                            word-wrap: break-word !important;
                        }
                        .content iframe { width: 100%; min-height: 300px; border: none; }
                        /* Mobile Responsive */
                        @media (max-width: 768px) {
                            body {
                                padding: 10px;
                            }
                            
                            .container {
                                padding: 20px 16px;
                                border-radius: 16px;
                                margin: 10px auto;
                            }
                            
                            h1 {
                                font-size: 1.5em;
                                margin-bottom: 20px;
                            }
                            
                            .button-container {
                                gap: 8px;
                                margin-bottom: 20px;
                                flex-wrap: wrap;
                            }
                            
                        .button {
                                padding: 10px 16px;
                                font-size: 13px;
                                flex: 1;
                                min-width: 100px;
                            }
                            
                            table {
                                margin-bottom: 20px;
                                font-size: 14px;
                            }
                            
                            th, td {
                                padding: 12px 8px;
                                font-size: 13px;
                                word-break: break-word;
                            }
                            
                            th {
                                font-size: 12px;
                                width: 120px;
                                padding: 10px 8px;
                                white-space: nowrap;
                            }
                            
                            td {
                                max-width: none;
                            }
                            
                            .content {
                                padding: 20px;
                                max-height: 50vh;
                                border-radius: 12px;
                            }
                            
                            .content h3 {
                                font-size: 1em;
                                margin-bottom: 12px;
                            }
                            
                            .content > div {
                                font-size: 14px !important;
                                line-height: 1.6 !important;
                            }
                            .content > div * {
                                font-size: 14px !important;
                                line-height: 1.6 !important;
                            }
                            .content > div p,
                            .content > div span,
                            .content > div td,
                            .content > div div {
                                font-size: 14px !important;
                                line-height: 1.6 !important;
                            }
                            .content > div table {
                                font-size: 14px !important;
                            }
                            .content > div table * {
                                font-size: 14px !important;
                                line-height: 1.6 !important;
                            }
                            .content pre {
                                font-size: 14px !important;
                                line-height: 1.6 !important;
                            }
                        }
                        
                        @media (max-width: 480px) {
                            body {
                                padding: 8px;
                            }
                            
                            .container {
                                padding: 16px 12px;
                                border-radius: 12px;
                            }
                            
                            h1 {
                                font-size: 1.3em;
                                margin-bottom: 16px;
                            }
                            
                            .button {
                                padding: 10px 12px;
                                font-size: 12px;
                                min-width: 90px;
                            }
                            
                            table {
                                font-size: 13px;
                            }
                            
                            th, td {
                                padding: 10px 6px;
                                font-size: 12px;
                                word-break: break-word;
                            }
                            
                            th {
                                font-size: 11px;
                                width: 100px;
                                padding: 8px 6px;
                                white-space: nowrap;
                            }
                            
                            td {
                                max-width: none;
                            }
                            
                            .content {
                                padding: 16px;
                                max-height: 45vh;
                                border-radius: 12px;
                            }
                            
                            .content h3 {
                                font-size: 0.95em;
                                margin-bottom: 10px;
                            }
                            
                            .content > div {
                                font-size: 13px !important;
                                line-height: 1.5 !important;
                            }
                            .content > div * {
                                font-size: 13px !important;
                                line-height: 1.5 !important;
                            }
                            .content > div p,
                            .content > div span,
                            .content > div td,
                            .content > div div {
                                font-size: 13px !important;
                                line-height: 1.5 !important;
                            }
                            .content > div table {
                                font-size: 13px !important;
                            }
                            .content > div table * {
                                font-size: 13px !important;
                                line-height: 1.5 !important;
                            }
                            .content pre {
                                font-size: 13px !important;
                                line-height: 1.5 !important;
                            }
                        }
                        .button {
                            padding: 12px 24px;
                            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                            color: #fff;
                            border: none;
                            border-radius: 12px;
                            cursor: pointer;
                            text-decoration: none;
                            font-weight: 600;
                            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                            font-family: 'Inter', sans-serif;
                        }
                        .button:hover { 
                            transform: translateY(-3px);
                            box-shadow: 0 10px 25px rgba(102, 126, 234, 0.3);
                        }
                        .button.secondary { 
                            background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%);
                        }
                        .button.secondary:hover { 
                            box-shadow: 0 10px 25px rgba(107, 114, 128, 0.3);
                        }
                        ul { list-style-type: none; padding: 0; }
                        li { 
                            margin: 8px 0;
                            padding: 8px 12px;
                            background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%);
                            border-radius: 8px;
                        }
                        a { color: #667eea; text-decoration: none; font-weight: 500; }
                        a:hover { text-decoration: underline; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <h1>📧 Detail Email</h1>
                        <div class="button-container">
                            <button class="button secondary" onclick="window.location.href='/email/${encodeURIComponent(recipient)}'">← Kembali ke Inbox</button>
                            <button class="button secondary" onclick="window.location.href='/email'">Pilih Email Lain</button>
                            <button class="button secondary" onclick="window.location.href='/'">🏠 Zync Hub</button>
                        </div>
                        <table>
                            <tr><th>📨 Pengirim</th><td>${email.from}</td></tr>
                            <tr><th>💬 Subjek</th><td>${email.subject}</td></tr>
                            <tr><th>🕒 Waktu</th><td>${new Date(email.time).toLocaleString('id-ID')}</td></tr>
                            ${email.count > 1 ? `<tr><th>🔄 Jumlah</th><td>${email.count} kali</td></tr>` : ''}
                            ${email.attachments && email.attachments.length > 0 ? `
                                <tr>
                                    <th>📎 Lampiran</th>
                                    <td>
                                        <ul>
                                            ${email.attachments.map(attachment => `
                                                <li>📄 <a href="${attachment.path}" download>${attachment.filename}</a> <span style="color: #6b7280; font-size: 0.9em;">(${attachment.contentType})</span></li>
                                            `).join('')}
                                        </ul>
                                    </td>
                                </tr>
                            ` : ''}
                        </table>
                        <div class="content">
                            <h3>📝 Isi Pesan</h3>
                            ${email.html ? `<div style="font-size: 14px !important; line-height: 1.6 !important; color: #1f2937 !important;">${email.html}</div>` : `<pre>${email.text}</pre>`}
                        </div>
                    </div>
                </body>
                </html>
            `);
        } catch (e) {
            console.error("Error displaying email detail:", e);
            res.status(500).send("Terjadi kesalahan saat memproses permintaan.");
        }
    });

    // Periodic cleanup
    setInterval(() => {
        cleanupOldFiles();
        checkStorageUsage();
    }, config.email.cleanupInterval);

    console.log(`Email service initialized with file-based storage and debugging enabled`);
}

module.exports = { init };