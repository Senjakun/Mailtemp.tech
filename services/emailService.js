const SMTPServer = require("smtp-server").SMTPServer;
const parser = require("mailparser").simpleParser;
const fs = require('fs');
const path = require('path');
const config = require('../config');
const userMailboxService = require('./userMailboxService');
let db = null;
try { db = require('./databaseService'); } catch (error) { db = null; }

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
        // Hard cap remains as a last-resort guard. The auto-purge threshold below is the abuse-control rule.
        const limitedEmails = emails.slice(0, config.email.maxEmailsPerAddress);
        fs.writeFileSync(emailFile, JSON.stringify(limitedEmails, null, 2), 'utf8');
        return true;
    } catch (error) {
        console.error('Error saving emails for', recipient, ':', error);
        return false;
    }
}

function getInboxAutoPurgeLimit() {
    const raw = Number(
        process.env.INBOX_AUTO_PURGE_LIMIT ||
        (config.email && config.email.autoPurgeAtInboxCount) ||
        15
    );
    if (!Number.isFinite(raw)) return 15;
    // Keep it sane: 0 disables the feature, 5-500 are valid thresholds.
    if (raw === 0) return 0;
    return Math.max(5, Math.min(500, Math.floor(raw)));
}

function attachmentDiskPath(attachment) {
    const rawPath = String((attachment && (attachment.path || attachment.savedAs)) || '').trim();
    if (!rawPath) return null;
    const filename = path.basename(rawPath.replace(/^\/attachments\//, ''));
    if (!filename || filename === '.' || filename === '..') return null;
    return path.join(attachmentsDir, filename);
}

function removeEmailAttachments(emails) {
    let removed = 0;
    (emails || []).forEach((email) => {
        (Array.isArray(email && email.attachments) ? email.attachments : []).forEach((attachment) => {
            const filePath = attachmentDiskPath(attachment);
            if (!filePath || !filePath.startsWith(attachmentsDir)) return;
            try {
                if (fs.existsSync(filePath)) {
                    fs.unlinkSync(filePath);
                    removed += 1;
                }
            } catch (error) {
                console.warn('Failed deleting purged attachment:', filePath, error.message);
            }
        });
    });
    return removed;
}

function purgeRecipientInbox(recipient, emails, reason) {
    try {
        const removedAttachments = removeEmailAttachments(emails);
        const emailFile = getEmailFile(recipient);
        fs.writeFileSync(emailFile, JSON.stringify([], null, 2), 'utf8');
        console.warn('[INBOX_AUTO_PURGE]', {
            recipient,
            reason,
            removedMessages: Array.isArray(emails) ? emails.length : 0,
            removedAttachments
        });
        return true;
    } catch (error) {
        console.error('Error purging inbox for', recipient, ':', error);
        return false;
    }
}

function shouldPurgeInbox(emails) {
    const limit = getInboxAutoPurgeLimit();
    return limit > 0 && Array.isArray(emails) && emails.length >= limit;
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
        const maxAge = 6 * 60 * 60 * 1000; // 6 hours for temp-mail inbox retention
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

function normalizeMailDomain(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^mailto:/, '')
        .replace(/^@+/, '')
        .replace(/\/.*$/, '')
        .replace(/[^a-z0-9.-]/g, '')
        .replace(/\.{2,}/g, '.')
        .replace(/^\.+|\.+$/g, '')
        .slice(0, 190);
}

function uniqueCleanDomains(items) {
    const seen = new Set();
    const out = [];
    (items || []).forEach((item) => {
        const domain = normalizeMailDomain(item);
        if (!domain || !domain.includes('.') || seen.has(domain)) return;
        seen.add(domain);
        out.push(domain);
    });
    return out;
}

async function getPublicMailDomains(req) {
    const envDomains = uniqueCleanDomains((process.env.PUBLIC_MAIL_DOMAINS || '').split(','));

    const configDomains = Array.isArray(config.email.publicDomains)
        ? uniqueCleanDomains(config.email.publicDomains)
        : [];

    let adminDomains = [];
    if (db && typeof db.query === 'function') {
        try {
            const rows = await db.query("SELECT id, domain FROM public_mail_domains WHERE status = 'active' ORDER BY is_primary DESC, sort_order ASC, domain ASC");
            adminDomains = uniqueCleanDomains((rows || []).map(row => row.domain));
            // Repair old rows that were accidentally saved/displayed with @, URL, or spaces.
            for (const row of rows || []) {
                const clean = normalizeMailDomain(row.domain);
                if (clean && clean !== String(row.domain || '').trim().toLowerCase()) {
                    db.query('UPDATE public_mail_domains SET domain = ? WHERE id = ?', [clean, row.id]).catch(() => {});
                }
            }
        } catch (error) {
            // Table may not exist yet on first boot; fallback to env/config/default domains.
        }
    }

    // If admin has configured public homepage domains, treat them as the source of truth.
    // This prevents the brand/support domain (mailtemp.tech) from coming back as a temp-mail domain.
    if (adminDomains.length) return adminDomains;

    const requestHost = req && req.get ? normalizeMailDomain(String(req.get('host') || '').split(':')[0]) : '';
    const defaultDomains = uniqueCleanDomains([requestHost, 'mailtemp.tech']);

    return uniqueCleanDomains([...envDomains, ...configDomains, ...defaultDomains]);
}

function generateRandomLocalPart() {
    const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    let value = 'mt';
    for (let i = 0; i < 8; i++) {
        value += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return value;
}

function buildPreviewText(email) {
    const raw = (email && (email.text || email.subject || '') || '').replace(/\s+/g, ' ').trim();
    return raw.length > 140 ? raw.slice(0, 137) + '...' : raw;
}

function stripDangerousHtml(html) {
    let out = String(html || '');
    if (!out.trim()) return '';
    out = out.replace(/<!doctype[\s\S]*?>/gi, '');
    out = out.replace(/<script[\s\S]*?<\/script\s*>/gi, '');
    out = out.replace(/<iframe[\s\S]*?<\/iframe\s*>/gi, '');
    out = out.replace(/<object[\s\S]*?<\/object\s*>/gi, '');
    out = out.replace(/<embed[\s\S]*?>/gi, '');
    out = out.replace(/<form[\s\S]*?<\/form\s*>/gi, '');
    out = out.replace(/<svg[\s\S]*?<\/svg\s*>/gi, '');
    out = out.replace(/<math[\s\S]*?<\/math\s*>/gi, '');
    out = out.replace(/<base[\s\S]*?>/gi, '');
    out = out.replace(/<meta[\s\S]*?>/gi, '');
    out = out.replace(/<link[\s\S]*?>/gi, '');
    out = out.replace(/\s+on[a-z0-9_-]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    out = out.replace(/\s+(?:srcdoc|formaction)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    out = out.replace(/\s+(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text|data:application)\s*:[\s\S]*?\2/gi, ' $1="#"');
    out = out.replace(/\s+(href|src)\s*=\s*(?!["'])(?:javascript|vbscript|data:text|data:application)\s*:[^\s>]+/gi, ' $1="#"');
    return out;
}

function publicEmailPayload(email, id) {
    return {
        id,
        from: email.from || '',
        subject: email.subject || '(no subject)',
        time: email.time,
        count: email.count || 1,
        textPreview: buildPreviewText(email),
        text: email.text || '',
        html: stripDangerousHtml(email.html || ''),
        hasHtml: Boolean(email.html),
        attachments: Array.isArray(email.attachments) ? email.attachments : [],
        attachmentsCount: Array.isArray(email.attachments) ? email.attachments.length : 0
    };
}


function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[char]);
}

function formatDateTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return escapeHtml(value || '');
    return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short'
    }).format(date);
}

function renderMailboxShell({ title, body, subtitle = '', recipient = '' }) {
    return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<style>
:root{--bg:#0b0f1b;--panel:#101828;--panel-2:#131d31;--line:rgba(255,255,255,.08);--text:#eef4ff;--muted:#9fb0d0;--primary:#3b6ef8;--primary-2:#315fe0;--card:#f8fbff;--card-line:#dce6f5;}
*{box-sizing:border-box} body{margin:0;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;background:linear-gradient(180deg,#0b0f1b 0%,#121b30 100%);color:var(--text);min-height:100vh;padding:22px}
a{text-decoration:none;color:inherit} button{font:inherit}
.shell{max-width:1100px;margin:0 auto}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px;flex-wrap:wrap}.brand{font-weight:800;font-size:1.05rem}.sub{color:var(--muted);font-size:.95rem}.actions{display:flex;gap:10px;flex-wrap:wrap}
.btn{border:none;border-radius:14px;padding:12px 16px;cursor:pointer;font-weight:800}.btn.primary{background:linear-gradient(180deg,var(--primary),var(--primary-2));color:#fff;box-shadow:0 10px 24px rgba(59,110,248,.28)}.btn.secondary{background:rgba(255,255,255,.06);color:var(--text);border:1px solid var(--line)}
.card{background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:26px;padding:24px;box-shadow:0 18px 40px rgba(0,0,0,.22)}.hero{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:18px}.hero h1{margin:0 0 8px;font-size:clamp(1.7rem,4vw,2.6rem)}.hero p{margin:0;color:var(--muted);max-width:66ch}.badge{display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;background:rgba(59,110,248,.12);border:1px solid rgba(59,110,248,.24);font-size:.83rem;font-weight:800;color:#cfe0ff;margin-top:10px}
.list{display:grid;gap:14px}.item{display:block;background:var(--card);border:1px solid var(--card-line);border-radius:20px;padding:18px;color:#111827}.item:hover{transform:translateY(-1px);box-shadow:0 10px 24px rgba(15,23,42,.08)}.row{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap}.subject{font-size:1.05rem;font-weight:800}.time{font-size:.88rem;color:#64748b}.from{margin-top:6px;color:#334155;font-weight:600}.snippet{margin-top:10px;color:#475569}.empty{padding:36px;border-radius:20px;background:rgba(255,255,255,.03);border:1px dashed rgba(255,255,255,.12);color:var(--muted);text-align:center}.message-card{background:var(--card);color:#111827;border:1px solid var(--card-line);border-radius:24px;padding:24px}.meta{display:grid;grid-template-columns:160px 1fr;gap:10px 14px;margin:18px 0 22px}.meta div:nth-child(odd){color:#64748b;font-weight:700}.body{padding:18px;border-radius:18px;background:#fff;border:1px solid #e5edf8;overflow:auto}.attachments{margin-top:22px;display:grid;gap:10px}.attachment{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:14px 16px;border-radius:16px;background:#f8fbff;border:1px solid #e5edf8;color:#111827}
@media (max-width:720px){body{padding:14px}.card{padding:18px;border-radius:20px}.meta{grid-template-columns:1fr}.actions,.top{width:100%}.actions .btn{flex:1;justify-content:center;text-align:center}.row{flex-direction:column}.subject{font-size:1rem}}
</style>
</head>
<body>
<div class="shell">
  <div class="top">
    <div>
      <div class="brand">mailtemp.tech</div>
      <div class="sub">${subtitle}</div>
      ${recipient ? `<div class="badge">Alamat aktif: ${escapeHtml(recipient)}</div>` : ''}
    </div>
    <div class="actions">
      <a class="btn secondary" href="/">Beranda</a>
      ${recipient ? `<a class="btn primary" href="/mailbox/${encodeURIComponent(recipient)}">Full inbox</a>` : ''}
    </div>
  </div>
  ${body}
</div>
<script>
(function(){
  try {
    const recipient = ${JSON.stringify(recipient)};
    if (recipient) localStorage.setItem('mailtemp_active_recipient', recipient);
  } catch (error) {}
})();
</script>
</body>
</html>`;
}

function renderMailboxListPage(recipient, emails) {
    const normalized = normalizeEmail(recipient);
    const body = emails.length
        ? `<div class="card">
            <div class="hero">
              <div>
                <h1>Inbox utama</h1>
                <p>Ini full inbox baru untuk alamat aktifmu. Halaman ini terpisah dari viewer lama, jadi flow utama tetap konsisten dengan homepage.</p>
              </div>
              <div class="actions">
                <button class="btn secondary" onclick="location.reload()">Refresh</button>
                <button class="btn secondary" onclick="navigator.clipboard.writeText(${JSON.stringify(normalized)})">Copy email</button>
              </div>
            </div>
            <div class="list">
              ${emails.map((email, index) => {
                    const countBadge = email.count > 1 ? `<span class="badge">x${email.count}</span>` : '';
                    return `<a class="item" href="/mailbox/${encodeURIComponent(normalized)}/${index}">
                      <div class="row"><div class="subject">${escapeHtml(email.subject || '(no subject)')} ${countBadge}</div><div class="time">${formatDateTime(email.time)}</div></div>
                      <div class="from">${escapeHtml(email.from || '-')}</div>
                      <div class="snippet">${escapeHtml(buildPreviewText(email) || 'Buka pesan untuk melihat isi lengkap.')}</div>
                    </a>`;
                }).join('')}
            </div>
          </div>`
        : `<div class="card"><div class="hero"><div><h1>Inbox utama</h1><p>Belum ada email untuk alamat ini. Saat email masuk, daftar pesan akan tampil di halaman ini dan preview di homepage.</p></div><div class="actions"><button class="btn secondary" onclick="location.reload()">Refresh</button><a class="btn primary" href="/">Kembali ke homepage</a></div></div><div class="empty">Inbox untuk <strong>${escapeHtml(normalized)}</strong> masih kosong.</div></div>`;
    return renderMailboxShell({
        title: `Inbox - ${normalized}`,
        subtitle: 'Flow inbox baru untuk homepage utama',
        recipient: normalized,
        body
    });
}

function renderMailboxMessagePage(recipient, email, index) {
    const normalized = normalizeEmail(recipient);
    const bodyHtml = email.html && String(email.html).trim()
        ? email.html
        : `<pre style="white-space:pre-wrap;margin:0;font:inherit;color:#111827">${escapeHtml(email.text || '')}</pre>`;
    const attachments = Array.isArray(email.attachments) ? email.attachments : [];
    const attachmentHtml = attachments.length
        ? `<div class="attachments">${attachments.map(att => `<a class="attachment" href="${escapeHtml(att.path || '#')}" target="_blank" rel="noopener"><span>${escapeHtml(att.filename || 'attachment')}</span><strong>Unduh</strong></a>`).join('')}</div>`
        : '';
    const body = `<div class="card">
      <div class="hero">
        <div>
          <h1>${escapeHtml(email.subject || '(no subject)')}</h1>
          <p>Detail email dari sistem inbox baru. Halaman ini dipakai user, bukan viewer lama.</p>
        </div>
        <div class="actions">
          <a class="btn secondary" href="/mailbox/${encodeURIComponent(normalized)}">Kembali</a>
          <button class="btn primary" onclick="navigator.clipboard.writeText(${JSON.stringify(normalized)})">Copy email</button>
        </div>
      </div>
      <div class="message-card">
        <div class="meta">
          <div>Dari</div><div>${escapeHtml(email.from || '-')}</div>
          <div>Ke</div><div>${escapeHtml(normalized)}</div>
          <div>Waktu</div><div>${formatDateTime(email.time)}</div>
          <div>Index</div><div>#${index}</div>
        </div>
        <div class="body">${bodyHtml}</div>
        ${attachmentHtml}
      </div>
    </div>`;
    return renderMailboxShell({
        title: `${email.subject || '(no subject)'} - ${normalized}`,
        subtitle: 'Detail email dari flow baru',
        recipient: normalized,
        body
    });
}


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
                        from: (parsed.from && parsed.from.text) || '',
                        subject: parsed.subject || '(no subject)',
                        text: parsed.text || '',
                        html: parsed.html || '',
                        attachments: attachments,
                        time: new Date().toISOString(),
                        count: 1
                    };
                    newEmail.message_key = createEmailHash(newEmail);

                    console.log('SMTP received email:', { recipient, from: newEmail.from, subject: newEmail.subject, textLength: newEmail.text.length, htmlLength: newEmail.html.length, attachments: attachments.length });

                    const existingEmailIndex = emails.findIndex((email) => {
                        if (!email) return false;
                        if (email.message_key && email.message_key === newEmail.message_key) return true;
                        return createEmailHash(email) === newEmail.message_key;
                    });

                    if (existingEmailIndex !== -1) {
                        emails[existingEmailIndex].count = (emails[existingEmailIndex].count || 1) + 1;
                        emails[existingEmailIndex].time = newEmail.time;
                        emails[existingEmailIndex].message_key = newEmail.message_key;
                        console.log(`Duplicate email found, incrementing counter to ${emails[existingEmailIndex].count}`);
                    } else {
                        emails.unshift(newEmail);
                        console.log('New unique email added to list');
                    }

                    const autoPurgeLimit = getInboxAutoPurgeLimit();
                    const purgeThisFileInbox = shouldPurgeInbox(emails);

                    userMailboxService.indexIncomingEmail(recipient, newEmail)
                      .then((result) => {
                        if (result && result.indexed && !result.duplicated) {
                          console.log('Indexed incoming email for user mailbox:', result.mailboxId);
                        }
                        if (result && result.purged) {
                          console.warn('[INBOX_AUTO_PURGE] user mailbox purged:', {
                            recipient,
                            mailboxId: result.mailboxId,
                            limit: result.purgeLimit,
                            removedMessages: result.removedMessages
                          });
                        }
                      })
                      .catch((mailboxError) => {
                        console.error('User mailbox indexing failed:', mailboxError.message);
                      });

                    if (purgeThisFileInbox) {
                        purgeRecipientInbox(recipient, emails, `file inbox reached ${emails.length}/${autoPurgeLimit}`);
                    } else {
                        // Save to file only when below the auto-purge threshold.
                        saveEmails(recipient, emails);
                    }

                    stream.on("end", callback);
                } catch (e) {
                    console.error("SMTP handler error:", e);
                    callback();
                }
            });
        },
        disabledCommands: ['AUTH']
    });

    const smtpPort = config.email.smtpPort || 25;
    smtpServer.listen(smtpPort, "0.0.0.0", () => {
        console.log(`SMTP server listening on port ${smtpPort}`);
    });

    // Serve attachments
    app.use('/attachments', require('express').static(attachmentsDir));

    // Email routes
    // Temp-mail API routes for homepage launcher
    app.get('/api/temp-mail/domains', async (req, res) => {
        try {
            const domains = await getPublicMailDomains(req);
            res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            return res.json({ success: true, domains });
        } catch (error) {
            console.error('Error loading temp mail domains:', error);
            return res.status(500).json({ success: false, message: 'Gagal memuat domain publik.' });
        }
    });

    app.post('/api/temp-mail/generate', async (req, res) => {
        try {
            const domains = await getPublicMailDomains(req);
            if (!domains.length) {
                return res.status(500).json({ success: false, message: 'Belum ada domain publik untuk temp mail.' });
            }

            const requestedLocalPart = String((req.body && req.body.localPart) || '').toLowerCase().trim();
            const requestedDomain = normalizeMailDomain((req.body && req.body.domain) || '');

            let localPart = generateRandomLocalPart();
            let domain = domains[Math.floor(Math.random() * domains.length)];

            if (requestedLocalPart || requestedDomain) {
                const normalizedLocalPart = requestedLocalPart
                    .replace(/[^a-z0-9._-]/g, '')
                    .replace(/^[._-]+|[._-]+$/g, '')
                    .slice(0, 28);

                if (!normalizedLocalPart || normalizedLocalPart.length < 3) {
                    return res.status(400).json({ success: false, message: 'Nama email minimal 3 karakter.' });
                }

                if (requestedDomain && !domains.includes(requestedDomain)) {
                    return res.status(400).json({ success: false, message: 'Domain publik yang dipilih tidak tersedia.' });
                }

                localPart = normalizedLocalPart;
                domain = requestedDomain || domain;
            }

            const recipient = `${localPart}@${domain}`;

            res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            return res.json({
                success: true,
                recipient,
                domain,
                inboxUrl: `/email/${encodeURIComponent(recipient)}`
            });
        } catch (error) {
            console.error('Error generating temp mail:', error);
            return res.status(500).json({ success: false, message: 'Gagal membuat email baru.' });
        }
    });

    app.get('/api/temp-mail/inbox/:recipient', (req, res) => {
        try {
            const recipient = normalizeEmail(decodeURIComponent(req.params.recipient));
            if (!isValidEmail(recipient)) {
                return res.status(400).json({ success: false, message: 'Alamat email tidak valid.' });
            }

            const emails = loadEmails(recipient).map((email, index) => {
                const item = publicEmailPayload(email, index);
                delete item.text;
                delete item.html;
                delete item.attachments;
                return item;
            });

            res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            return res.json({ success: true, recipient, emails });
        } catch (error) {
            console.error('Error loading inbox API:', error);
            return res.status(500).json({ success: false, message: 'Gagal memuat inbox.' });
        }
    });

    app.get('/api/temp-mail/inbox/:recipient/:id', (req, res) => {
        try {
            const recipient = normalizeEmail(decodeURIComponent(req.params.recipient));
            const id = Number(req.params.id);
            if (!isValidEmail(recipient) || Number.isNaN(id) || id < 0) {
                return res.status(400).json({ success: false, message: 'Permintaan email tidak valid.' });
            }
            const emails = loadEmails(recipient);
            const email = emails[id];
            if (!email) {
                return res.status(404).json({ success: false, message: 'Email tidak ditemukan atau sudah dihapus.' });
            }
            res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            return res.json({ success: true, recipient, email: publicEmailPayload(email, id) });
        } catch (error) {
            console.error('Error loading inbox detail API:', error);
            return res.status(500).json({ success: false, message: 'Gagal memuat detail email.' });
        }
    });


    app.get('/mailbox/:recipient/:id', (req, res) => {
        try {
            const recipient = normalizeEmail(decodeURIComponent(req.params.recipient));
            const id = Number(req.params.id);
            if (!isValidEmail(recipient) || Number.isNaN(id) || id < 0) {
                return res.status(400).send('Permintaan tidak valid.');
            }
            const emails = loadEmails(recipient);
            const email = emails[id];
            if (!email) {
                return res.status(404).send(renderMailboxShell({
                    title: 'Pesan tidak ditemukan',
                    subtitle: 'Flow inbox baru untuk homepage utama',
                    recipient,
                    body: `<div class="card"><div class="empty">Pesan yang kamu cari tidak ditemukan atau sudah dihapus.</div></div>`
                }));
            }
            return res.send(renderMailboxMessagePage(recipient, email, id));
        } catch (error) {
            console.error('Error rendering new mailbox message page:', error);
            return res.status(500).send('Terjadi kesalahan saat membuka pesan.');
        }
    });

    app.get('/mailbox/:recipient', (req, res) => {
        try {
            const recipient = normalizeEmail(decodeURIComponent(req.params.recipient));
            if (!isValidEmail(recipient)) {
                return res.status(400).send('Alamat email tidak valid.');
            }
            const emails = loadEmails(recipient);
            return res.send(renderMailboxListPage(recipient, emails));
        } catch (error) {
            console.error('Error rendering new mailbox page:', error);
            return res.status(500).send('Terjadi kesalahan saat membuka inbox.');
        }
    });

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
                    
                    <script>
                        (function(){
                            try {
                                localStorage.setItem('mailtemp_active_recipient', ${JSON.stringify(emailKey)});
                            } catch (error) {}
                        })();
                    </script>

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
                        const ACTIVE_KEY = 'mailtemp_active_recipient';
                        const CURRENT_RECIPIENT = ${JSON.stringify(emailKey)};
                        function syncActiveRecipient() {
                            try { localStorage.setItem(ACTIVE_KEY, CURRENT_RECIPIENT); } catch (error) {}
                        }
                        function openEmail(event, url) {
                            event.preventDefault();
                            syncActiveRecipient();
                            window.location.href = url;
                        }
                        function fetchEmails() {
                            syncActiveRecipient();
                            window.location.reload();
                        }
                        function goBack() {
                            syncActiveRecipient();
                            window.location.href = '/email';
                        }
                        function goHome() {
                            syncActiveRecipient();
                            window.location.href = '/?recipient=' + encodeURIComponent(CURRENT_RECIPIENT);
                        }
                        document.addEventListener('DOMContentLoaded', syncActiveRecipient);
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
                    <script>
                        try { localStorage.setItem('mailtemp_active_recipient', ${JSON.stringify(emailKey)}); } catch (error) {}
                    </script>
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
                    <script>
                        const ACTIVE_KEY = 'mailtemp_active_recipient';
                        const CURRENT_RECIPIENT = ${JSON.stringify(emailKey)};
                        try { localStorage.setItem(ACTIVE_KEY, CURRENT_RECIPIENT); } catch (error) {}
                    </script>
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
                                padding: 0;
                            }
                            
                            .container {
                                padding: 20px 16px;
                                border-radius: 0;
                                margin: 0;
                                width: 100%;
                                max-width: 100%;
                                min-height: 100vh;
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
                                padding: 0;
                            }
                            
                            .container {
                                padding: 16px 12px;
                                border-radius: 0;
                                margin: 0;
                                width: 100%;
                                max-width: 100%;
                                min-height: 100vh;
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
        userMailboxService.cleanupExpiredMailboxMessages(6).catch((error) => console.error('Mailbox message cleanup failed:', error.message));
        userMailboxService.cleanupExpiredMailboxShells(3).catch((error) => console.error('Mailbox shell cleanup failed:', error.message));
    }, config.email.cleanupInterval);

    console.log(`Email service initialized with file-based storage and debugging enabled`);
}

module.exports = { init };