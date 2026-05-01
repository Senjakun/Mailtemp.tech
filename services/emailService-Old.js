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

                    const newEmailHash = createEmailHash(newEmail);
                    const existingEmailIndex = emails.findIndex(email => 
                        createEmailHash(email) === newEmailHash
                    );

                    if (existingEmailIndex !== -1) {
                        emails[existingEmailIndex].count++;
                        emails[existingEmailIndex].time = newEmail.time;
                        console.log(`Duplicate email found, incrementing counter (${emails[existingEmailIndex].count})`);
                    } else {
                        emails.unshift(newEmail);
                        console.log('New email added');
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
    //app.use('/attachments', express.static(attachmentsDir));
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
                    body {
                        font-family: 'Roboto', sans-serif;
                        background: linear-gradient(to right, #74ebd5, #ACB6E5);
                        display: flex;
                        justify-content: center;
                        align-items: center;
                        min-height: 100vh;
                        margin: 0;
                        padding: 20px;
                        box-sizing: border-box;
                    }
                    .container {
                        background: #fff;
                        padding: 40px;
                        border-radius: 12px;
                        box-shadow: 0 10px 20px rgba(0, 0, 0, 0.1);
                        text-align: center;
                        max-width: 500px;
                        width: 100%;
                    }
                    h1 {
                        color: #333;
                        margin-bottom: 30px;
                        font-size: 2em;
                    }
                    .info-box {
                        background: #e8f5e8;
                        border: 1px solid #4CAF50;
                        border-radius: 8px;
                        padding: 15px;
                        margin-bottom: 20px;
                        color: #2e7d32;
                        font-size: 14px;
                    }
                    form {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                    }
                    label, input, button {
                        font-size: 1.1em;
                        margin: 10px 0;
                    }
                    input {
                        width: 100%;
                        max-width: 300px;
                        padding: 15px;
                        border: 2px solid #ddd;
                        border-radius: 8px;
                        transition: border-color 0.3s;
                        box-sizing: border-box;
                    }
                    input:focus {
                        border-color: #007BFF;
                        outline: none;
                    }
                    button {
                        padding: 12px 30px;
                        background-color: #007BFF;
                        color: #fff;
                        border: none;
                        border-radius: 8px;
                        cursor: pointer;
                        transition: background-color 0.3s, transform 0.2s;
                    }
                    button:hover {
                        background-color: #0056b3;
                        transform: translateY(-2px);
                    }
                    .back-button {
                        background-color: #6c757d;
                        margin-top: 15px;
                    }
                    .back-button:hover {
                        background-color: #545b62;
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <h1>Temporary Email Service</h1>
                    <div class="info-box">
                        <strong>Optimized for Low Memory:</strong><br>
                        • File-based storage<br>
                        • Automatic cleanup<br>
                        • Memory-efficient processing
                    </div>
                    <form id="emailForm">
                        <label for="recipient">Masukkan Alamat Email Lengkap:</label>
                        <input type="email" id="recipient" name="recipient" required placeholder="contoh@domain.com">
                        <button type="submit">Periksa Email</button>
                        <button type="button" class="back-button" onclick="goHome()">Kembali ke Portal</button>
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
                        <title>Email Tidak Ditemukan</title>
                        <style>
                            body {
                                font-family: 'Roboto', sans-serif;
                                background: linear-gradient(to right, #74ebd5, #ACB6E5);
                                display: flex;
                                justify-content: center;
                                align-items: center;
                                min-height: 100vh;
                                margin: 0;
                                padding: 20px;
                                box-sizing: border-box;
                            }
                            .container {
                                background: #fff;
                                padding: 40px;
                                border-radius: 12px;
                                box-shadow: 0 10px 20px rgba(0, 0, 0, 0.1);
                                text-align: center;
                                max-width: 500px;
                                width: 100%;
                            }
                            h1 { color: #333; margin-bottom: 20px; }
                            p { font-size: 1.2em; color: #555; margin-bottom: 30px; }
                            .button-container { display: flex; flex-direction: column; gap: 10px; }
                            a {
                                display: inline-block;
                                padding: 12px 25px;
                                background-color: #007BFF;
                                color: #fff;
                                border-radius: 8px;
                                text-decoration: none;
                                transition: all 0.3s;
                            }
                            a:hover {
                                background-color: #0056b3;
                                transform: translateY(-2px);
                            }
                            .secondary { background-color: #6c757d; }
                            .secondary:hover { background-color: #545b62; }
                        </style>
                    </head>
                    <body>
                        <div class="container">
                            <h1>Email Tidak Ditemukan</h1>
                            <p>Belum ada email untuk <strong>${emailKey}</strong></p>
                            <div class="button-container">
                                <a href="/email/${encodeURIComponent(recipient)}" onclick="window.location.reload();">Refresh</a>
                                <a href="/email" class="secondary">Kembali</a>
                                <a href="/" class="secondary">Portal Utama</a>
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
                    <title>Email untuk ${recipient}</title>
                    <style>
                        body {
                            font-family: 'Roboto', sans-serif;
                            background: linear-gradient(to right, #74ebd5, #ACB6E5);
                            display: flex;
                            justify-content: center;
                            align-items: center;
                            min-height: 100vh;
                            margin: 0;
                            padding: 20px;
                            box-sizing: border-box;
                        }
                        .container {
                            background: #fff;
                            padding: 40px;
                            border-radius: 12px;
                            box-shadow: 0 10px 20px rgba(0, 0, 0, 0.1);
                            width: 90%;
                            max-width: 1200px;
                        }
                        h1 { color: #333; text-align: center; margin-bottom: 30px; }
                        .button-container {
                            display: flex;
                            justify-content: center;
                            gap: 15px;
                            margin-bottom: 20px;
                            flex-wrap: wrap;
                        }
                        .table-container {
                            max-height: 500px;
                            overflow-y: auto;
                            margin-top: 20px;
                            border-radius: 8px;
                            border: 1px solid #ddd;
                        }
                        table { width: 100%; border-collapse: collapse; }
                        th, td { padding: 15px; text-align: left; border-bottom: 1px solid #ddd; }
                        th { background-color: #f8f9fa; position: sticky; top: 0; }
                        tr:hover { background-color: #f5f5f5; }
                        a { color: #007BFF; text-decoration: none; }
                        a:hover { text-decoration: underline; }
                        .button {
                            padding: 10px 20px;
                            background-color: #007BFF;
                            color: #fff;
                            border: none;
                            border-radius: 8px;
                            cursor: pointer;
                            text-decoration: none;
                            transition: all 0.3s;
                        }
                        .button:hover { background-color: #0056b3; transform: translateY(-2px); }
                        .button.secondary { background-color: #6c757d; }
                        .button.secondary:hover { background-color: #545b62; }
                        .email-count { font-size: 0.9em; color: #666; font-weight: bold; }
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
                        <h1>Email untuk ${recipient}</h1>
                        <div class="button-container">
                            <button class="button" onclick="fetchEmails()">Refresh</button>
                            <button class="button secondary" onclick="goBack()">Kembali</button>
                            <button class="button secondary" onclick="goHome()">Portal Utama</button>
                        </div>
                        <div class="table-container">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Pengirim</th>
                                        <th>Subjek</th>
                                        <th>Waktu</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${emails.map((email, index) => `
                                        <tr>
                                            <td><a href="/email/${encodeURIComponent(recipient)}/${index}" onclick="openEmail(event, this.href)">${email.from}</a></td>
                                            <td><a href="/email/${encodeURIComponent(recipient)}/${index}" onclick="openEmail(event, this.href)">${email.subject}</a></td>
                                            <td>${new Date(email.time).toLocaleString()}</td>
                                            <td class="email-count">${email.count > 1 ? `(${email.count}x)` : 'New'}</td>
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
                            body {
                                font-family: 'Roboto', sans-serif;
                                background: linear-gradient(to right, #74ebd5, #ACB6E5);
                                display: flex;
                                justify-content: center;
                                align-items: center;
                                min-height: 100vh;
                                margin: 0;
                                padding: 20px;
                                box-sizing: border-box;
                            }
                            .container {
                                background: #fff;
                                padding: 40px;
                                border-radius: 12px;
                                box-shadow: 0 10px 20px rgba(0, 0, 0, 0.1);
                                text-align: center;
                                max-width: 500px;
                                width: 100%;
                            }
                            h1 { color: #333; margin-bottom: 20px; }
                            p { font-size: 1.2em; color: #555; }
                            .button-container { display: flex; flex-direction: column; gap: 10px; margin-top: 20px; }
                            a {
                                display: inline-block;
                                padding: 12px 25px;
                                background-color: #007BFF;
                                color: #fff;
                                border-radius: 8px;
                                text-decoration: none;
                                transition: all 0.3s;
                            }
                            a:hover { background-color: #0056b3; transform: translateY(-2px); }
                            .secondary { background-color: #6c757d; }
                            .secondary:hover { background-color: #545b62; }
                        </style>
                    </head>
                    <body>
                        <div class="container">
                            <h1>Email Tidak Ditemukan</h1>
                            <p>Email tidak ditemukan untuk ID ${id}</p>
                            <div class="button-container">
                                <a href="/email/${encodeURIComponent(recipient)}">Kembali ke Daftar</a>
                                <a href="/email" class="secondary">Pilih Email Lain</a>
                                <a href="/" class="secondary">Portal Utama</a>
                            </div>
                        </div>
                    </body>
                    </html>
                `);
            }

            const email = emails[id];

            res.send(`
                <!DOCTYPE html>
                <html lang="id">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <title>Detail Email - ${recipient}</title>
                    <style>
                        body {
                            font-family: 'Roboto', sans-serif;
                            background: linear-gradient(to right, #74ebd5, #ACB6E5);
                            display: flex;
                            justify-content: center;
                            align-items: center;
                            min-height: 100vh;
                            margin: 0;
                            padding: 20px;
                            box-sizing: border-box;
                        }
                        .container {
                            background: #fff;
                            padding: 40px;
                            border-radius: 12px;
                            box-shadow: 0 10px 20px rgba(0, 0, 0, 0.1);
                            width: 90%;
                            max-width: 1000px;
                            max-height: 90vh;
                            overflow-y: auto;
                        }
                        h1 { color: #333; text-align: center; margin-bottom: 30px; }
                        .button-container {
                            display: flex;
                            justify-content: center;
                            gap: 15px;
                            margin-bottom: 20px;
                            flex-wrap: wrap;
                        }
                        table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                        th, td { padding: 15px; text-align: left; border: 1px solid #ddd; }
                        th { background-color: #f8f9fa; }
                        .content {
                            border: 1px solid #ddd;
                            border-radius: 8px;
                            padding: 20px;
                            background-color: #f9f9f9;
                            max-height: 400px;
                            overflow-y: auto;
                        }
                        .content iframe { width: 100%; min-height: 300px; border: none; }
                        .button {
                            padding: 10px 20px;
                            background-color: #007BFF;
                            color: #fff;
                            border: none;
                            border-radius: 8px;
                            cursor: pointer;
                            text-decoration: none;
                            transition: all 0.3s;
                        }
                        .button:hover { background-color: #0056b3; transform: translateY(-2px); }
                        .button.secondary { background-color: #6c757d; }
                        .button.secondary:hover { background-color: #545b62; }
                        ul { list-style-type: none; padding: 0; }
                        li { margin: 5px 0; }
                        a { color: #007BFF; text-decoration: none; }
                        a:hover { text-decoration: underline; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <h1>Detail Email</h1>
                        <div class="button-container">
                            <button class="button secondary" onclick="window.location.href='/email/${encodeURIComponent(recipient)}'">Kembali ke Daftar</button>
                            <button class="button secondary" onclick="window.location.href='/email'">Pilih Email Lain</button>
                            <button class="button secondary" onclick="window.location.href='/'">Portal Utama</button>
                        </div>
                        <table>
                            <tr><th>Pengirim</th><td>${email.from}</td></tr>
                            <tr><th>Subjek</th><td>${email.subject}</td></tr>
                            <tr><th>Waktu</th><td>${new Date(email.time).toLocaleString()}</td></tr>
                            ${email.count > 1 ? `<tr><th>Jumlah</th><td>${email.count} kali</td></tr>` : ''}
                            ${email.attachments && email.attachments.length > 0 ? `
                                <tr>
                                    <th>Lampiran</th>
                                    <td>
                                        <ul>
                                            ${email.attachments.map(attachment => `
                                                <li><a href="${attachment.path}" download>${attachment.filename}</a> (${attachment.contentType})</li>
                                            `).join('')}
                                        </ul>
                                    </td>
                                </tr>
                            ` : ''}
                        </table>
                        <div class="content">
                            <h3>Isi Email:</h3>
                            ${email.html ? `<div>${email.html}</div>` : `<pre style="white-space: pre-wrap; word-wrap: break-word;">${email.text}</pre>`}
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

    console.log(`Email service initialized with file-based storage`);
}

module.exports = { init };