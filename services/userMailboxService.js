const crypto = require('crypto');
const config = require('../config');
const db = require('./databaseService');

async function ensureColumn(table, column, sql) {
  const row = await db.queryOne(
    `SELECT COLUMN_NAME
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND COLUMN_NAME = ?`,
    [table, column]
  );
  if (!row) {
    await db.query(sql);
  }
}

async function ensureMailboxSchema() {
  await ensureColumn('user_mailbox_messages', 'text_body', "ALTER TABLE user_mailbox_messages ADD COLUMN text_body LONGTEXT NULL AFTER snippet");
  await ensureColumn('user_mailbox_messages', 'html_body', "ALTER TABLE user_mailbox_messages ADD COLUMN html_body LONGTEXT NULL AFTER text_body");
  await ensureColumn('user_mailbox_messages', 'attachments_json', "ALTER TABLE user_mailbox_messages ADD COLUMN attachments_json LONGTEXT NULL AFTER html_body");
  await ensureColumn('user_mailbox_messages', 'raw_recipient', "ALTER TABLE user_mailbox_messages ADD COLUMN raw_recipient VARCHAR(255) NULL AFTER attachments_json");
  await ensureColumn('user_mailbox_messages', 'message_hash', "ALTER TABLE user_mailbox_messages ADD COLUMN message_hash VARCHAR(64) NULL AFTER message_key");
  await ensureColumn('user_mailboxes', 'share_enabled', "ALTER TABLE user_mailboxes ADD COLUMN share_enabled TINYINT(1) NOT NULL DEFAULT 0 AFTER updated_at");
  await ensureColumn('user_mailboxes', 'share_token', "ALTER TABLE user_mailboxes ADD COLUMN share_token VARCHAR(190) NULL UNIQUE AFTER share_enabled");
  await ensureColumn('user_mailboxes', 'share_password_hash', "ALTER TABLE user_mailboxes ADD COLUMN share_password_hash VARCHAR(255) NULL AFTER share_token");
  await ensureColumn('user_mailboxes', 'expires_at', "ALTER TABLE user_mailboxes ADD COLUMN expires_at TIMESTAMP NULL DEFAULT NULL AFTER updated_at");
  await ensureColumn('user_mailboxes', 'last_opened_at', "ALTER TABLE user_mailboxes ADD COLUMN last_opened_at TIMESTAMP NULL DEFAULT NULL AFTER expires_at");
}

function normalizeEmail(input) {
  return String(input || '').trim().toLowerCase();
}

function splitEmailAddress(email) {
  const normalized = normalizeEmail(email);
  const idx = normalized.lastIndexOf('@');
  if (idx <= 0 || idx === normalized.length - 1) return null;
  return { localPart: normalized.slice(0, idx), domain: normalized.slice(idx + 1) };
}

function isValidLocalPart(localPart) {
  const value = String(localPart || '').trim().toLowerCase();
  return /^[a-z0-9](?:[a-z0-9._-]{1,62}[a-z0-9])?$/.test(value) && value.length >= 3 && value.length <= 64 && !value.includes('..');
}

function sanitizeHtmlContent(input) {
  let html = String(input || '');
  if (!html.trim()) return '';
  html = html.replace(/<!doctype[\s\S]*?>/gi, '');
  html = html.replace(/<\/?(?:html|head|body)[^>]*>/gi, '');
  html = html.replace(/<script[\s\S]*?<\/script\s*>/gi, '');
  html = html.replace(/<style[\s\S]*?<\/style\s*>/gi, '');
  html = html.replace(/<iframe[\s\S]*?<\/iframe\s*>/gi, '');
  html = html.replace(/<object[\s\S]*?<\/object\s*>/gi, '');
  html = html.replace(/<embed[\s\S]*?>/gi, '');
  html = html.replace(/<link[\s\S]*?>/gi, '');
  html = html.replace(/<meta[\s\S]*?>/gi, '');
  html = html.replace(/<base[\s\S]*?>/gi, '');
  html = html.replace(/<form[\s\S]*?<\/form\s*>/gi, '');
  html = html.replace(/<svg[\s\S]*?<\/svg\s*>/gi, '');
  html = html.replace(/<math[\s\S]*?<\/math\s*>/gi, '');
  html = html.replace(/\s+on[a-z0-9_-]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/\s+(?:srcdoc|formaction)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/\s+(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text|data:application)\s*:[\s\S]*?\2/gi, ' $1="#"');
  html = html.replace(/\s+(href|src)\s*=\s*(?!["'])(?:javascript|vbscript|data:text|data:application)\s*:[^\s>]+/gi, ' $1="#"');
  html = html.replace(/<\s*(?:script|iframe|object|embed|link|meta|base|svg|math)\b[^>]*>/gi, '');
  return html;
}

function sanitizeMessageRow(message) {
  if (!message) return message;
  return {
    ...message,
    html_body: sanitizeHtmlContent(message.html_body || ''),
    text_body: String(message.text_body || ''),
    snippet: String(message.snippet || '')
  };
}

function getClientKey(req) {
  const cfIp = req.headers['cf-connecting-ip'];
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return String(cfIp || forwarded || req.ip || (req.socket && req.socket.remoteAddress) || 'unknown');
}

function createRateLimiter({ windowMs = 60000, max = 60, message = 'Terlalu banyak request. Coba lagi sebentar.' } = {}) {
  const bucket = new Map();
  return function rateLimit(req, res, next) {
    const now = Date.now();
    const key = getClientKey(req) + ":" + (req.route && req.route.path ? req.route.path : req.path);
    const state = bucket.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > state.resetAt) {
      state.count = 0;
      state.resetAt = now + windowMs;
    }
    state.count += 1;
    bucket.set(key, state);
    if (bucket.size > 5000 && Math.random() < 0.02) {
      for (const [itemKey, item] of bucket.entries()) {
        if (now > item.resetAt) bucket.delete(itemKey);
      }
    }
    if (state.count > max) {
      res.set('Retry-After', String(Math.ceil((state.resetAt - now) / 1000)));
      return res.status(429).json({ ok: false, success: false, message });
    }
    return next();
  };
}

function addHours(date, hours) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

function getInboxAutoPurgeLimit() {
  const raw = Number(
    process.env.INBOX_AUTO_PURGE_LIMIT ||
    (config.email && config.email.autoPurgeAtInboxCount) ||
    15
  );
  if (!Number.isFinite(raw)) return 15;
  // 0 disables the feature. Normal use should stay at 15.
  if (raw === 0) return 0;
  return Math.max(5, Math.min(500, Math.floor(raw)));
}

async function purgeMailboxMessagesIfLimitReached(mailboxId) {
  const limit = getInboxAutoPurgeLimit();
  if (!limit) return { purged: false, purgeLimit: 0, removedMessages: 0 };

  const row = await db.queryOne(
    'SELECT COUNT(*) AS total FROM user_mailbox_messages WHERE user_mailbox_id = ?',
    [mailboxId]
  );
  const total = Number((row && row.total) || 0);
  if (total < limit) return { purged: false, purgeLimit: limit, removedMessages: 0, messageCount: total };

  await db.query('DELETE FROM user_mailbox_messages WHERE user_mailbox_id = ?', [mailboxId]);
  await db.query('UPDATE user_mailboxes SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [mailboxId]);
  console.warn('[INBOX_AUTO_PURGE] user mailbox reached message limit:', {
    mailboxId,
    removedMessages: total,
    purgeLimit: limit
  });
  return { purged: true, purgeLimit: limit, removedMessages: total };
}

function formatMysqlDate(value) {
  const date = value instanceof Date ? value : new Date(value || Date.now());
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 19).replace('T', ' ');
  }
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function userSlugFromRow(row) {
  const username = String(row.username || '').trim().toLowerCase();
  if (username) return username;
  const email = String(row.email || '').trim().toLowerCase();
  const at = email.indexOf('@');
  if (at > 0) return email.slice(0, at);
  const full = String(row.full_name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return full || `user-${row.id}`;
}

async function getUserPortalBySlug(slug) {
  const users = await db.query(`SELECT u.id, u.email, u.username, u.full_name, u.status, u.premium_expires_at, p.code AS plan_code, p.name AS plan_name
      FROM users u
      JOIN plans p ON p.id = u.plan_id
     WHERE u.status = 'active'`);
  const wanted = String(slug || '').trim().toLowerCase();
  return users.find((row) => userSlugFromRow(row) === wanted) || null;
}

async function findOrCreateEphemeralMailboxForPortal(userRow, emailAddress) {
  const parts = splitEmailAddress(emailAddress);
  if (!parts) throw new Error('Alamat email tidak valid.');
  if (!isValidLocalPart(parts.localPart)) {
    throw new Error('Nama email harus 3-64 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau minus.');
  }
  const normalized = `${parts.localPart}@${parts.domain}`;
  const domainRow = await db.queryOne(`SELECT id, user_id, domain, status
      FROM user_domains
     WHERE user_id = ? AND domain = ? AND status = 'active'
     LIMIT 1`, [userRow.id, parts.domain]);
  if (!domainRow) throw new Error('Domain ini tidak aktif atau bukan milik user tersebut.');
  let mailbox = await findMailboxByDomainAndLocalPart(domainRow.id, parts.localPart);
  const mailboxExpiresAt = addHours(new Date(), 72);
  if (!mailbox) {
    const result = await db.query(
      `INSERT INTO user_mailboxes (user_id, user_domain_id, local_part, email_address, status, expires_at, last_opened_at)
       VALUES (?, ?, ?, ?, 'active', ?, CURRENT_TIMESTAMP)`,
      [userRow.id, domainRow.id, parts.localPart, normalized, mailboxExpiresAt]
    );
    mailbox = await db.queryOne(`SELECT um.*, ud.domain, ud.status AS domain_status
      FROM user_mailboxes um JOIN user_domains ud ON ud.id = um.user_domain_id
      WHERE um.id = ? LIMIT 1`, [result.insertId]);
  } else {
    await db.query(`UPDATE user_mailboxes SET status='active', expires_at=?, last_opened_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=?`, [mailboxExpiresAt, mailbox.id]);
    mailbox = await db.queryOne(`SELECT um.*, ud.domain, ud.status AS domain_status
      FROM user_mailboxes um JOIN user_domains ud ON ud.id = um.user_domain_id
      WHERE um.id = ? LIMIT 1`, [mailbox.id]);
  }
  return mailbox;
}

async function getPortalContextByUsername(username) {
  const user = await getUserPortalBySlug(username);
  if (!user) return null;
  const domains = await getActiveDomainsForUser(user.id);
  return { user: { ...user, portal_slug: userSlugFromRow(user) }, domains };
}

async function getPortalMailboxMessages(username, emailAddress) {
  const portal = await getPortalContextByUsername(username);
  if (!portal) throw new Error('User portal tidak ditemukan.');
  const mailbox = await findOrCreateEphemeralMailboxForPortal(portal.user, emailAddress);
  const messages = await db.query(`SELECT id, sender, subject, snippet, has_html, has_attachments, received_at
      FROM user_mailbox_messages WHERE user_mailbox_id = ?
      ORDER BY received_at DESC, id DESC`, [mailbox.id]);
  return { portal: portal.user, mailbox, messages };
}

async function getPortalMailboxMessage(username, emailAddress, messageId) {
  const data = await getPortalMailboxMessages(username, emailAddress);
  const message = await db.queryOne(`SELECT id, sender, subject, snippet, text_body, html_body, attachments_json, has_html, has_attachments, received_at
      FROM user_mailbox_messages WHERE user_mailbox_id=? AND id=? LIMIT 1`, [data.mailbox.id, messageId]);
  if (!message) throw new Error('Pesan tidak ditemukan.');
  return { ...data, message: sanitizeMessageRow(message) };
}

async function cleanupExpiredMailboxMessages(hours = 6) {
  const safeHours = Math.max(1, Math.min(720, Number(hours) || 6));
  return db.query(`DELETE FROM user_mailbox_messages WHERE received_at < (NOW() - INTERVAL ${safeHours} HOUR)`);
}

async function cleanupExpiredMailboxShells(days = 3) {
  const safeDays = Math.max(1, Math.min(365, Number(days) || 3));
  return db.query(`DELETE FROM user_mailboxes WHERE (expires_at IS NOT NULL AND expires_at < NOW()) OR (created_at < (NOW() - INTERVAL ${safeDays} DAY) AND id NOT IN (SELECT user_mailbox_id FROM user_mailbox_messages))`);
}

async function cleanupEphemeralData() {
  try {
    await cleanupExpiredMailboxMessages(6);
    await cleanupExpiredMailboxShells(3);
  } catch (error) {
    console.error('Mailbox cleanup failed:', error.message);
  }
}

function buildMessageHash(recipient, email) {
  return crypto.createHash('sha256').update(JSON.stringify({
    recipient: normalizeEmail(recipient),
    from: email.from || '',
    subject: email.subject || '',
    text: email.text || '',
    html: email.html || '',
    attachments: Array.isArray(email.attachments) ? email.attachments.map((item) => item.filename || item.path || '') : []
  })).digest('hex');
}

function makeShareToken() {
  return crypto.randomBytes(18).toString('hex');
}

function hashSharePassword(password) {
  if (!password) return null;
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifySharePassword(password, stored) {
  if (!stored) return true;
  if (!password) return false;
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(derived, 'hex'));
  } catch {
    return false;
  }
}

async function getActiveUserDomainByName(domain) {
  return db.queryOne(
    `SELECT ud.*, u.email AS user_email, u.full_name, u.status AS user_status, p.code AS plan_code, p.name AS plan_name
       FROM user_domains ud
       JOIN users u ON u.id = ud.user_id
       JOIN plans p ON p.id = u.plan_id
      WHERE ud.domain = ?
        AND ud.status = 'active'
        AND u.status = 'active'
      LIMIT 1`,
    [String(domain || '').toLowerCase()]
  );
}

async function getActiveDomainsForUser(userId) {
  return db.query(
    `SELECT id, domain, status, dns_provider, connected_at, created_at
       FROM user_domains
      WHERE user_id = ?
        AND status = 'active'
      ORDER BY domain ASC`,
    [userId]
  );
}

async function getUserDomainUsage(userId) {
  return db.queryOne(
    `SELECT u.id AS user_id, p.max_custom_domains, COUNT(ud.id) AS current_domains
       FROM users u
       JOIN plans p ON p.id = u.plan_id
       LEFT JOIN user_domains ud
         ON ud.user_id = u.id
        AND ud.status IN ('pending_dns', 'verifying', 'active')
      WHERE u.id = ?
      GROUP BY u.id, p.max_custom_domains`,
    [userId]
  );
}

async function findMailboxByDomainAndLocalPart(userDomainId, localPart) {
  return db.queryOne(
    `SELECT um.*, ud.domain, ud.status AS domain_status
       FROM user_mailboxes um
       JOIN user_domains ud ON ud.id = um.user_domain_id
      WHERE um.user_domain_id = ?
        AND um.local_part = ?
      LIMIT 1`,
    [userDomainId, String(localPart || '').trim().toLowerCase()]
  );
}

async function createMailboxForUser(userId, userDomainId, localPart) {
  const domainRow = await db.queryOne(
    `SELECT id, user_id, domain, status
       FROM user_domains
      WHERE id = ? AND user_id = ?
      LIMIT 1`,
    [userDomainId, userId]
  );
  if (!domainRow) {
    throw new Error('Domain tidak ditemukan.');
  }
  if (domainRow.status !== 'active') {
    throw new Error('Domain belum aktif. Aktifkan domain dulu sebelum membuat mailbox.');
  }
  const normalizedLocal = String(localPart || '').trim().toLowerCase();
  if (!normalizedLocal) {
    throw new Error('Local part mailbox wajib diisi.');
  }
  if (!/^[a-z0-9._-]{1,64}$/.test(normalizedLocal)) {
    throw new Error('Local part hanya boleh huruf kecil, angka, titik, garis bawah, atau minus.');
  }
  const existing = await findMailboxByDomainAndLocalPart(domainRow.id, normalizedLocal);
  if (existing) {
    throw new Error('Mailbox sudah ada pada domain ini.');
  }
  const emailAddress = `${normalizedLocal}@${String(domainRow.domain).toLowerCase()}`;
  const result = await db.query(
    `INSERT INTO user_mailboxes (user_id, user_domain_id, local_part, email_address, status)
     VALUES (?, ?, ?, ?, 'active')`,
    [userId, domainRow.id, normalizedLocal, emailAddress]
  );
  return db.queryOne(
    `SELECT um.*, ud.domain, ud.status AS domain_status
       FROM user_mailboxes um
       JOIN user_domains ud ON ud.id = um.user_domain_id
      WHERE um.id = ?
      LIMIT 1`,
    [result.insertId]
  );
}

async function listUserMailboxes(userId) {
  const usage = await getUserDomainUsage(userId);
  const activeDomains = await getActiveDomainsForUser(userId);
  const mailboxes = await db.query(
    `SELECT um.id, um.email_address, um.local_part, um.status, um.share_enabled, um.share_token,
            um.created_at, um.updated_at,
            ud.id AS user_domain_id, ud.domain, ud.status AS domain_status,
            COUNT(umm.id) AS message_count,
            MAX(umm.received_at) AS last_received_at
       FROM user_mailboxes um
       JOIN user_domains ud ON ud.id = um.user_domain_id
       LEFT JOIN user_mailbox_messages umm ON umm.user_mailbox_id = um.id
      WHERE um.user_id = ?
      GROUP BY um.id, ud.id
      ORDER BY last_received_at DESC, um.created_at DESC`,
    [userId]
  );
  return { usage, activeDomains, mailboxes };
}

async function getMailboxForUser(mailboxId, userId) {
  return db.queryOne(
    `SELECT um.id, um.user_id, um.user_domain_id, um.local_part, um.email_address, um.status, um.share_enabled, um.share_token, um.created_at, um.updated_at,
            ud.domain, ud.status AS domain_status
       FROM user_mailboxes um
       JOIN user_domains ud ON ud.id = um.user_domain_id
      WHERE um.id = ? AND um.user_id = ?
      LIMIT 1`,
    [mailboxId, userId]
  );
}

async function listMailboxMessages(mailboxId, userId) {
  const mailbox = await getMailboxForUser(mailboxId, userId);
  if (!mailbox) return null;
  const messages = await db.query(
    `SELECT id, sender, subject, snippet, has_html, has_attachments, received_at
       FROM user_mailbox_messages
      WHERE user_mailbox_id = ?
      ORDER BY received_at DESC, id DESC`,
    [mailboxId]
  );
  return { mailbox, messages };
}

async function getMailboxMessage(mailboxId, messageId, userId) {
  const mailbox = await getMailboxForUser(mailboxId, userId);
  if (!mailbox) return null;
  const message = await db.queryOne(
    `SELECT id, sender, subject, snippet, text_body, html_body, attachments_json, has_html, has_attachments, received_at
       FROM user_mailbox_messages
      WHERE user_mailbox_id = ? AND id = ?
      LIMIT 1`,
    [mailboxId, messageId]
  );
  if (!message) return { mailbox, message: null };
  return { mailbox, message: sanitizeMessageRow(message) };
}

async function setMailboxShare(mailboxId, userId, { enabled, password }) {
  const mailbox = await getMailboxForUser(mailboxId, userId);
  if (!mailbox) throw new Error('Mailbox tidak ditemukan.');
  const shareEnabled = Boolean(enabled);
  const shareToken = shareEnabled ? (mailbox.share_token || makeShareToken()) : null;
  const passwordHash = shareEnabled ? (password ? hashSharePassword(password) : null) : null;
  await db.query(
    `UPDATE user_mailboxes
        SET share_enabled = ?,
            share_token = ?,
            share_password_hash = ?,
            updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ?`,
    [shareEnabled ? 1 : 0, shareToken, passwordHash, mailboxId, userId]
  );
  const updated = await getMailboxForUser(mailboxId, userId);
  return {
    mailbox: updated,
    share_url: shareEnabled ? `/shared-mailbox/${shareToken}` : null,
    password_required: shareEnabled ? Boolean(passwordHash) : false
  };
}

async function getSharedMailboxByToken(token) {
  return db.queryOne(
    `SELECT um.id, um.email_address, um.status, um.share_enabled, um.share_token, um.share_password_hash,
            ud.domain, ud.status AS domain_status
       FROM user_mailboxes um
       JOIN user_domains ud ON ud.id = um.user_domain_id
      WHERE um.share_token = ?
        AND um.share_enabled = 1
        AND um.status = 'active'
      LIMIT 1`,
    [String(token || '')]
  );
}

async function listSharedMailboxMessages(token, password) {
  const mailbox = await getSharedMailboxByToken(token);
  if (!mailbox) throw new Error('Shared mailbox tidak ditemukan.');
  if (!verifySharePassword(password, mailbox.share_password_hash)) {
    throw new Error('PIN/password inbox salah.');
  }
  const messages = await db.query(
    `SELECT id, sender, subject, snippet, has_html, has_attachments, received_at
       FROM user_mailbox_messages
      WHERE user_mailbox_id = ?
      ORDER BY received_at DESC, id DESC`,
    [mailbox.id]
  );
  return { mailbox, messages, password_required: Boolean(mailbox.share_password_hash) };
}

async function getSharedMailboxMessage(token, messageId, password) {
  const mailbox = await getSharedMailboxByToken(token);
  if (!mailbox) throw new Error('Shared mailbox tidak ditemukan.');
  if (!verifySharePassword(password, mailbox.share_password_hash)) {
    throw new Error('PIN/password inbox salah.');
  }
  const message = await db.queryOne(
    `SELECT id, sender, subject, snippet, text_body, html_body, attachments_json, has_html, has_attachments, received_at
       FROM user_mailbox_messages
      WHERE user_mailbox_id = ? AND id = ?
      LIMIT 1`,
    [mailbox.id, messageId]
  );
  if (!message) throw new Error('Pesan tidak ditemukan.');
  return { mailbox, message: sanitizeMessageRow(message), password_required: Boolean(mailbox.share_password_hash) };
}


async function indexIncomingEmail(recipient, email) {
  const parts = splitEmailAddress(recipient);
  if (!parts) return { indexed: false, reason: 'invalid_recipient' };

  const domainRow = await getActiveUserDomainByName(parts.domain);
  if (!domainRow) return { indexed: false, reason: 'domain_not_active_user_domain' };

  let mailbox = await findMailboxByDomainAndLocalPart(domainRow.id, parts.localPart);
  if (!mailbox) {
    const mailboxExpiresAt = addHours(new Date(), 72);
    const resultMailbox = await db.query(
      `INSERT INTO user_mailboxes (user_id, user_domain_id, local_part, email_address, status, expires_at, last_opened_at)
       VALUES (?, ?, ?, ?, 'active', ?, CURRENT_TIMESTAMP)`,
      [domainRow.user_id, domainRow.id, parts.localPart, `${parts.localPart}@${parts.domain}`, mailboxExpiresAt]
    );
    mailbox = await db.queryOne(`SELECT um.*, ud.domain, ud.status AS domain_status
      FROM user_mailboxes um JOIN user_domains ud ON ud.id = um.user_domain_id WHERE um.id=? LIMIT 1`, [resultMailbox.insertId]);
  } else if (mailbox.status !== 'active') {
    await db.query(`UPDATE user_mailboxes SET status='active', expires_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`, [addHours(new Date(),72), mailbox.id]);
  }

  const messageHash = buildMessageHash(recipient, email);
  const messageKey = `${mailbox.id}:${messageHash}`;
  const existing = await db.queryOne('SELECT id FROM user_mailbox_messages WHERE message_key = ? LIMIT 1', [messageKey]);
  if (existing) {
    const purgeStatus = await purgeMailboxMessagesIfLimitReached(mailbox.id);
    return { indexed: true, duplicated: true, mailboxId: mailbox.id, messageId: existing.id, ...purgeStatus };
  }

  if (!isValidLocalPart(parts.localPart)) return { indexed: false, reason: 'invalid_local_part' };

  const snippet = String(email.text || email.subject || '').trim().slice(0, 400);
  const result = await db.query(
    `INSERT INTO user_mailbox_messages
      (user_mailbox_id, message_key, sender, subject, snippet, text_body, html_body, attachments_json, raw_recipient, message_hash, has_html, has_attachments, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      mailbox.id,
      messageKey,
      email.from || null,
      email.subject || null,
      snippet || null,
      email.text || null,
      email.html || null,
      JSON.stringify(Array.isArray(email.attachments) ? email.attachments : []),
      normalizeEmail(recipient),
      messageHash,
      email.html ? 1 : 0,
      Array.isArray(email.attachments) && email.attachments.length ? 1 : 0,
      formatMysqlDate(email.time || new Date())
    ]
  );
  await db.query(`UPDATE user_mailboxes SET expires_at=?, last_opened_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=?`, [addHours(new Date(),72), mailbox.id]);
  const purgeStatus = await purgeMailboxMessagesIfLimitReached(mailbox.id);
  return { indexed: true, mailboxId: mailbox.id, messageId: result.insertId, mailbox, ...purgeStatus };
}

function init(app, { requireAuth }) {
  ensureMailboxSchema().then(() => cleanupEphemeralData()).catch((error) => console.error('User mailbox schema ensure failed:', error.message));
  setInterval(cleanupEphemeralData, 15 * 60 * 1000);
  const portalApiLimit = createRateLimiter({ windowMs: 60 * 1000, max: 120 });
  const portalOpenLimit = createRateLimiter({ windowMs: 60 * 1000, max: 30, message: 'Terlalu banyak membuat email. Coba lagi sebentar.' });

  app.get('/api/app/mailboxes', requireAuth, async (req, res) => {
    try {
      const data = await listUserMailboxes(req.user.id);
      return res.json({
        ok: true,
        user: {
          id: req.user.id,
          email: req.user.email,
          plan_code: req.user.plan_code,
          plan_name: req.user.plan_name,
          domain_usage: data.usage
        },
        active_domains: data.activeDomains,
        mailboxes: data.mailboxes
      });
    } catch (error) {
      console.error('List user mailboxes failed:', error);
      return res.status(500).json({ ok: false, message: 'Gagal memuat mailbox user.' });
    }
  });

  app.post('/api/app/mailboxes', requireAuth, async (req, res) => {
    try {
      const mailbox = await createMailboxForUser(req.user.id, Number(req.body.user_domain_id), req.body.local_part);
      return res.json({ ok: true, message: 'Mailbox berhasil dibuat.', mailbox });
    } catch (error) {
      return res.status(400).json({ ok: false, message: error.message || 'Gagal membuat mailbox.' });
    }
  });

  app.post('/api/app/mailboxes/:id/share', requireAuth, async (req, res) => {
    try {
      const data = await setMailboxShare(Number(req.params.id), req.user.id, {
        enabled: req.body.enabled,
        password: req.body.password || ''
      });
      return res.json({ ok: true, message: data.mailbox.share_enabled ? 'Share mailbox diperbarui.' : 'Share mailbox dimatikan.', ...data });
    } catch (error) {
      return res.status(400).json({ ok: false, message: error.message || 'Gagal mengatur share mailbox.' });
    }
  });

  app.get('/api/app/mailboxes/:id/messages', requireAuth, async (req, res) => {
    try {
      const data = await listMailboxMessages(Number(req.params.id), req.user.id);
      if (!data) return res.status(404).json({ ok: false, message: 'Mailbox tidak ditemukan.' });
      return res.json({ ok: true, mailbox: data.mailbox, messages: data.messages });
    } catch (error) {
      console.error('List mailbox messages failed:', error);
      return res.status(500).json({ ok: false, message: 'Gagal memuat pesan mailbox.' });
    }
  });

  app.get('/api/app/mailboxes/:id/messages/:messageId', requireAuth, async (req, res) => {
    try {
      const data = await getMailboxMessage(Number(req.params.id), Number(req.params.messageId), req.user.id);
      if (!data || !data.message) return res.status(404).json({ ok: false, message: 'Pesan tidak ditemukan.' });
      return res.json({ ok: true, mailbox: data.mailbox, message: data.message });
    } catch (error) {
      console.error('Get mailbox message failed:', error);
      return res.status(500).json({ ok: false, message: 'Gagal memuat detail pesan.' });
    }
  });



app.get('/api/u/:username/meta', portalApiLimit, async (req, res) => {
  try {
    const data = await getPortalContextByUsername(req.params.username);
    if (!data) return res.status(404).json({ ok:false, message:'Portal user tidak ditemukan.' });
    return res.json({ ok:true, user:data.user, domains:data.domains });
  } catch (error) {
    return res.status(500).json({ ok:false, message:'Gagal memuat portal user.' });
  }
});

app.post('/api/u/:username/open', portalOpenLimit, async (req, res) => {
  try {
    const portal = await getPortalContextByUsername(req.params.username);
    if (!portal) return res.status(404).json({ ok:false, message:'Portal user tidak ditemukan.' });
    const mailbox = await findOrCreateEphemeralMailboxForPortal(portal.user, req.body && req.body.email_address);
    return res.json({ ok:true, mailbox, redirect:`/u/${portal.user.portal_slug}/${encodeURIComponent(mailbox.email_address)}` });
  } catch (error) {
    return res.status(400).json({ ok:false, message:error.message || 'Gagal membuka inbox.' });
  }
});

app.get('/api/u/:username/:emailAddress/meta', portalApiLimit, async (req, res) => {
  try {
    const data = await getPortalMailboxMessages(req.params.username, decodeURIComponent(req.params.emailAddress));
    return res.json({ ok:true, user:data.portal, mailbox:data.mailbox, messages:data.messages });
  } catch (error) {
    return res.status(400).json({ ok:false, message:error.message || 'Gagal memuat inbox.' });
  }
});

app.get('/api/u/:username/:emailAddress/messages', portalApiLimit, async (req, res) => {
  try {
    const data = await getPortalMailboxMessages(req.params.username, decodeURIComponent(req.params.emailAddress));
    return res.json({ ok:true, user:data.portal, mailbox:data.mailbox, messages:data.messages });
  } catch (error) {
    return res.status(400).json({ ok:false, message:error.message || 'Gagal memuat inbox.' });
  }
});

app.get('/api/u/:username/:emailAddress/messages/:messageId', portalApiLimit, async (req, res) => {
  try {
    const data = await getPortalMailboxMessage(req.params.username, decodeURIComponent(req.params.emailAddress), Number(req.params.messageId));
    return res.json({ ok:true, user:data.portal, mailbox:data.mailbox, message:data.message });
  } catch (error) {
    return res.status(400).json({ ok:false, message:error.message || 'Gagal memuat detail pesan.' });
  }
});

  app.get('/api/shared-mailbox/:token/meta', async (req, res) => {
    try {
      const mailbox = await getSharedMailboxByToken(req.params.token);
      if (!mailbox) return res.status(404).json({ ok: false, message: 'Shared mailbox tidak ditemukan.' });
      return res.json({ ok: true, mailbox: { id: mailbox.id, email_address: mailbox.email_address, domain: mailbox.domain }, password_required: Boolean(mailbox.share_password_hash) });
    } catch (error) {
      return res.status(500).json({ ok: false, message: 'Gagal memuat shared mailbox.' });
    }
  });

  app.post('/api/shared-mailbox/:token/messages', portalApiLimit, async (req, res) => {
    try {
      const data = await listSharedMailboxMessages(req.params.token, req.body && req.body.password);
      return res.json({ ok: true, mailbox: data.mailbox, messages: data.messages, password_required: data.password_required });
    } catch (error) {
      const code = String(error.message || '').includes('salah') ? 403 : 400;
      return res.status(code).json({ ok: false, message: error.message || 'Gagal memuat inbox shared.' });
    }
  });

  app.post('/api/shared-mailbox/:token/messages/:messageId', portalApiLimit, async (req, res) => {
    try {
      const data = await getSharedMailboxMessage(req.params.token, Number(req.params.messageId), req.body && req.body.password);
      return res.json({ ok: true, mailbox: data.mailbox, message: data.message, password_required: data.password_required });
    } catch (error) {
      const code = String(error.message || '').includes('salah') ? 403 : 400;
      return res.status(code).json({ ok: false, message: error.message || 'Gagal memuat pesan shared.' });
    }
  });
}

module.exports = {
  init,
  ensureMailboxSchema,
  indexIncomingEmail,
  listUserMailboxes,
  listMailboxMessages,
  getMailboxMessage,
  getPortalContextByUsername,
  getPortalMailboxMessages,
  getPortalMailboxMessage,
  cleanupExpiredMailboxMessages,
  cleanupExpiredMailboxShells,
  isValidLocalPart
};
