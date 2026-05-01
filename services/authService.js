const crypto = require('crypto');
const https = require('https');
const config = require('../config');
const db = require('./databaseService');
let paypalService = null;
try { paypalService = require('./paypalService'); } catch (error) { paypalService = null; }

const COOKIE_NAME = (config.auth && config.auth.cookieName) || 'mailtemp_session';
const COOKIE_MAX_AGE = ((config.auth && config.auth.sessionMaxAgeMs) || (7 * 24 * 60 * 60 * 1000));
const AUTH_SECRET = (config.auth && config.auth.secret) || 'change-this-mailtemp-auth-secret';
const PAYPAL_DEPOSIT_URL = process.env.PAYPAL_DEPOSIT_URL || process.env.PAYPAL_PAYMENT_URL || process.env.PAYPAL_BUY_URL || '';
const PAYPAL_DEPOSIT_MIN_USD = Number(process.env.PAYPAL_DEPOSIT_MIN_USD || process.env.PAYPAL_MIN_USD || 5);
const PAYPAL_USD_TO_IDR_RATE = Number(process.env.PAYPAL_USD_TO_IDR_RATE || 16000);
const ENV_TURNSTILE_SITE_KEY = process.env.TURNSTILE_SITE_KEY || process.env.CF_TURNSTILE_SITE_KEY || process.env.CLOUDFLARE_TURNSTILE_SITE_KEY || '';
const ENV_TURNSTILE_SECRET_KEY = process.env.TURNSTILE_SECRET_KEY || process.env.CF_TURNSTILE_SECRET_KEY || process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY || '';


const PREMIUM_PACKAGES = {
  local_1m: { code: 'local_1m', plan_code: 'premium', label: 'Premium 1 bulan', currency: 'IDR', amount: 20000, months: 1 },
  local_3m: { code: 'local_3m', plan_code: 'premium', label: 'Premium 3 bulan', currency: 'IDR', amount: 60000, months: 3 },
  local_6m: { code: 'local_6m', plan_code: 'premium', label: 'Premium 6 bulan', currency: 'IDR', amount: 120000, months: 6 },
  local_12m: { code: 'local_12m', plan_code: 'premium', label: 'Premium 12 bulan promo', currency: 'IDR', amount: 200000, months: 12 },
  vip_1m: { code: 'vip_1m', plan_code: 'vip', label: 'VIP / Business 1 bulan', currency: 'IDR', amount: 70000, months: 1 }
};

const DEFAULT_PLAN_CONFIG = {
  plan_config_version: 2,
  free_domain_limit: 3,
  premium_domain_limit: 100,
  vip_domain_limit: 999999,
  vip_domain_limit_label: 'Unlimited fair usage',
  premium_monthly_price: 20000,
  vip_monthly_price: 70000,
  free_benefits: [
    '3 domain milik user',
    'Portal temp mail di /u/username',
    'Retensi email standar',
    'Inbox standar untuk penggunaan ringan',
    'Iklan/branding Mailtemp aktif',
    'Support normal'
  ],
  premium_benefits: [
    'Sampai 100 domain milik user',
    'Portal temp mail di /u/username',
    'Inbox lebih lega',
    'Retensi email lebih lama',
    'Iklan dikurangi / hilang di portal',
    'Support prioritas'
  ],
  vip_benefits: [
    'Unlimited domain dengan fair usage',
    'Portal domain pribadi / child temp mail by request',
    'White-label ringan',
    'No ads',
    'Retensi email lebih lama',
    'Priority support'
  ],
  plan_faq: [
    { q: 'Apa bedanya domain email dan portal domain pribadi?', a: 'Free dan Premium bisa memakai domain sendiri untuk alamat email. VIP menambahkan opsi portal domain pribadi seperti temp.domainanda.com secara manual/by request.' },
    { q: 'Apakah unlimited VIP benar-benar tanpa batas?', a: 'VIP memakai fair usage. Selama penggunaan wajar dan tidak mengganggu layanan, domain tidak dibatasi angka tetap.' },
    { q: 'Apakah deposit dan plan terpisah?', a: 'Ya. Deposit adalah top up saldo. Premium/VIP dibeli dari saldo atau manual payment.' },
    { q: 'Apakah PayPal membeli paket langsung?', a: 'Tidak. PayPal dipakai untuk deposit saldo global dalam USD lalu dikonversi ke Rupiah.' }
  ]
};

const DEFAULT_CAPTCHA_CONFIG = {
  captcha_config_version: 1,
  turnstile_enabled: Boolean(ENV_TURNSTILE_SITE_KEY && ENV_TURNSTILE_SECRET_KEY),
  turnstile_site_key: ENV_TURNSTILE_SITE_KEY,
  turnstile_secret_key: ENV_TURNSTILE_SECRET_KEY,
  turnstile_login_enabled: true,
  turnstile_register_enabled: true
};

const DEFAULT_MANUAL_PAYMENT_METHODS = [
  {
    code: 'qris_manual',
    name: 'QRIS Manual',
    category: 'qris',
    account_number: process.env.MANUAL_QRIS_NUMBER || process.env.MANUAL_QRIS_ID || '',
    account_name: process.env.MANUAL_QRIS_NAME || process.env.MANUAL_PAYMENT_NAME || '',
    min_amount: 10000,
    rate: 1,
    instructions: 'Transfer sesuai nominal yang kamu ajukan, lalu kirim referensi pembayaran. Admin akan memeriksa dan menyetujui secara manual.',
    sort_order: 10
  },
  {
    code: 'gopay_manual',
    name: 'GoPay Manual',
    category: 'ewallet',
    account_number: process.env.MANUAL_GOPAY_NUMBER || '',
    account_name: process.env.MANUAL_GOPAY_NAME || process.env.MANUAL_PAYMENT_NAME || '',
    min_amount: 10000,
    rate: 1,
    instructions: 'Transfer ke nomor GoPay yang tersedia, lalu isi nama pengirim atau referensi transaksi.',
    sort_order: 20
  },
  {
    code: 'bank_manual',
    name: 'Transfer Bank Manual',
    category: 'bank',
    account_number: process.env.MANUAL_BANK_ACCOUNT || '',
    account_name: process.env.MANUAL_BANK_NAME || process.env.MANUAL_PAYMENT_NAME || '',
    min_amount: 10000,
    rate: 1,
    instructions: 'Transfer bank sesuai nominal. Cantumkan nama pengirim agar admin lebih mudah memverifikasi.',
    sort_order: 30
  }
];

function normalizeCaptchaBoolean(value, fallback) {
  if (value === true || value === 1 || value === '1' || value === 'true' || value === 'active' || value === 'on') return true;
  if (value === false || value === 0 || value === '0' || value === 'false' || value === 'disabled' || value === 'off') return false;
  return !!fallback;
}

function normalizeTurnstileKey(value) {
  return String(value || '').trim().slice(0, 500);
}

function normalizeCaptchaConfig(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const siteKey = normalizeTurnstileKey(source.turnstile_site_key || source.turnstileSiteKey || DEFAULT_CAPTCHA_CONFIG.turnstile_site_key);
  const secretKey = normalizeTurnstileKey(source.turnstile_secret_key || source.turnstileSecretKey || DEFAULT_CAPTCHA_CONFIG.turnstile_secret_key);
  return {
    captcha_config_version: 1,
    turnstile_enabled: normalizeCaptchaBoolean(source.turnstile_enabled ?? source.turnstileEnabled, DEFAULT_CAPTCHA_CONFIG.turnstile_enabled),
    turnstile_site_key: siteKey,
    turnstile_secret_key: secretKey,
    turnstile_login_enabled: normalizeCaptchaBoolean(source.turnstile_login_enabled ?? source.turnstileLoginEnabled, DEFAULT_CAPTCHA_CONFIG.turnstile_login_enabled),
    turnstile_register_enabled: normalizeCaptchaBoolean(source.turnstile_register_enabled ?? source.turnstileRegisterEnabled, DEFAULT_CAPTCHA_CONFIG.turnstile_register_enabled)
  };
}

async function ensureCaptchaConfigSchema() {
  await db.query(`CREATE TABLE IF NOT EXISTS panel_config (
    config_key VARCHAR(80) NOT NULL PRIMARY KEY,
    config_value MEDIUMTEXT NULL,
    updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
  await db.query('INSERT IGNORE INTO panel_config (config_key, config_value) VALUES (?, ?)', ['captcha_config', JSON.stringify(DEFAULT_CAPTCHA_CONFIG)]);
}

async function readCaptchaConfig() {
  try {
    await ensureCaptchaConfigSchema();
    const row = await db.queryOne('SELECT config_value FROM panel_config WHERE config_key = ? LIMIT 1', ['captcha_config']);
    let stored = {};
    try { stored = row && row.config_value ? JSON.parse(row.config_value) : {}; } catch (error) { stored = {}; }
    return normalizeCaptchaConfig(stored);
  } catch (error) {
    return normalizeCaptchaConfig(DEFAULT_CAPTCHA_CONFIG);
  }
}

function publicCaptchaConfig(captchaConfig, purpose) {
  const cfg = normalizeCaptchaConfig(captchaConfig);
  const hasKeys = Boolean(cfg.turnstile_site_key && cfg.turnstile_secret_key);
  const purposeEnabled = purpose === 'register' ? cfg.turnstile_register_enabled : (purpose === 'login' ? cfg.turnstile_login_enabled : (cfg.turnstile_login_enabled || cfg.turnstile_register_enabled));
  const enabled = Boolean(cfg.turnstile_enabled && purposeEnabled && hasKeys);
  return { ok: true, enabled, site_key: enabled ? cfg.turnstile_site_key : '' };
}

function readClientIp(req) {
  const forwarded = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || (req.socket && req.socket.remoteAddress) || '';
}

function turnstileTokenFromBody(body = {}) {
  return String(body['cf-turnstile-response'] || body.turnstile_token || body.turnstileToken || body.captcha_token || body.captchaToken || '').trim();
}

function verifyTurnstileWithCloudflare(token, remoteIp, secretKey) {
  const body = new URLSearchParams({ secret: secretKey, response: token });
  if (remoteIp) body.append('remoteip', remoteIp);
  const payload = body.toString();
  return new Promise((resolve, reject) => {
    const req = https.request({
      method: 'POST',
      hostname: 'challenges.cloudflare.com',
      path: '/turnstile/v0/siteverify',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: 8000
    }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(raw || '{}'));
        } catch (error) {
          reject(new Error('Captcha verification response tidak valid'));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Captcha verification timeout')));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function requireTurnstile(req, purpose = 'login') {
  const cfg = await readCaptchaConfig();
  const publicCfg = publicCaptchaConfig(cfg, purpose);
  if (!publicCfg.enabled) return { ok: true, skipped: true };
  const token = turnstileTokenFromBody(req.body || {});
  if (!token) {
    const error = new Error('Captcha wajib diselesaikan. Coba centang verifikasi Cloudflare dulu.');
    error.statusCode = 400;
    throw error;
  }
  const result = await verifyTurnstileWithCloudflare(token, readClientIp(req), cfg.turnstile_secret_key);
  if (!result || result.success !== true) {
    const errorCodes = Array.isArray(result && result['error-codes']) ? result['error-codes'].join(', ') : '';
    const error = new Error(errorCodes ? 'Captcha Cloudflare gagal: ' + errorCodes : 'Captcha Cloudflare gagal. Coba ulangi verifikasi.');
    error.statusCode = 400;
    throw error;
  }
  return { ok: true };
}
function parseCookies(req) {
  const header = req.headers.cookie || '';
  return header.split(';').reduce((acc, part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return acc;
    const key = part.slice(0, idx).trim();
    const value = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) acc[key] = value;
    return acc;
  }, {});
}

function sign(value) {
  return crypto.createHmac('sha256', AUTH_SECRET).update(value).digest('hex');
}

function base64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function unbase64url(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(normalized + padding, 'base64').toString('utf8');
}

function createSessionCookie(user) {
  const payload = {
    userId: user.id,
    email: user.email,
    exp: Date.now() + COOKIE_MAX_AGE
  };
  const encoded = base64url(JSON.stringify(payload));
  const signature = sign(encoded);
  return `${encoded}.${signature}`;
}

function verifySessionCookie(token) {
  if (!token || !token.includes('.')) return null;
  const [encoded, signature] = token.split('.');
  const expected = sign(encoded);
  const sigA = Buffer.from(signature || '', 'utf8');
  const sigB = Buffer.from(expected, 'utf8');
  if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) return null;
  try {
    const payload = JSON.parse(unbase64url(encoded));
    if (!payload || !payload.userId || !payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(COOKIE_MAX_AGE / 1000)}${isProd ? '; Secure' : ''}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const iterations = 100000;
  const keylen = 64;
  const digest = 'sha512';
  const hash = crypto.pbkdf2Sync(password, salt, iterations, keylen, digest).toString('hex');
  return `pbkdf2$${iterations}$${salt}$${hash}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.startsWith('pbkdf2$')) return false;
  const [, iterationsStr, salt, expectedHash] = storedHash.split('$');
  const iterations = parseInt(iterationsStr, 10);
  const derived = crypto.pbkdf2Sync(password, salt, iterations, 64, 'sha512').toString('hex');
  const a = Buffer.from(derived, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    full_name: user.full_name,
    status: user.status,
    plan_id: user.plan_id,
    plan_code: user.plan_code,
    plan_name: user.plan_name,
    max_custom_domains: user.max_custom_domains,
    plan_max_custom_domains: user.plan_max_custom_domains || user.max_custom_domains,
    domain_limit_bonus: Number(user.domain_limit_bonus || 0),
    email_verified_at: user.email_verified_at,
    last_login_at: user.last_login_at,
    created_at: user.created_at,
    updated_at: user.updated_at,
    balance_amount: Number(user.balance_amount || 0),
    premium_expires_at: user.premium_expires_at || null
  };
}


async function ensureDefaultPlans() {
  try {
    await db.query("UPDATE plans SET name = 'Free', max_custom_domains = CASE WHEN max_custom_domains IS NULL OR max_custom_domains IN (0, 1) THEN 3 ELSE max_custom_domains END, status = 'active' WHERE code = 'free'");
    await db.query("UPDATE plans SET name = 'Premium', max_custom_domains = CASE WHEN max_custom_domains IS NULL OR max_custom_domains IN (0, 1, 30) THEN 100 ELSE max_custom_domains END, status = 'active' WHERE code = 'premium'");
    await db.query("INSERT INTO plans (code, name, max_custom_domains, status) SELECT 'vip', 'VIP / Business', 999999, 'active' WHERE NOT EXISTS (SELECT 1 FROM plans WHERE code = 'vip')");
    await db.query("UPDATE plans SET name = 'VIP / Business', max_custom_domains = CASE WHEN max_custom_domains IS NULL OR max_custom_domains < 1 THEN 999999 ELSE max_custom_domains END, status = 'active' WHERE code = 'vip'");
  } catch (error) {
    console.warn('Plan default setup skipped:', error.message);
  }
}

async function ensureAccountAndManualPaymentSchema() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS manual_payment_requests (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        amount DECIMAL(12,2) NOT NULL,
        currency VARCHAR(10) NOT NULL DEFAULT 'IDR',
        method VARCHAR(60) NOT NULL DEFAULT 'manual',
        reference VARCHAR(190) NULL,
        note TEXT NULL,
        status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
        purpose VARCHAR(40) NOT NULL DEFAULT 'balance',
        package_code VARCHAR(60) NULL,
        duration_months INT NULL,
        admin_note TEXT NULL,
        approved_at TIMESTAMP NULL,
        approved_by VARCHAR(190) NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_manual_payment_user (user_id),
        INDEX idx_manual_payment_status (status),
        CONSTRAINT fk_manual_payment_user
          FOREIGN KEY (user_id) REFERENCES users(id)
          ON DELETE CASCADE ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  } catch (error) {
    console.error('Manual payment table setup failed:', error.message);
  }

  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS manual_payment_methods (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(80) NOT NULL,
        name VARCHAR(120) NOT NULL,
        category VARCHAR(40) NOT NULL DEFAULT 'manual',
        account_number VARCHAR(190) NULL,
        account_name VARCHAR(190) NULL,
        min_amount DECIMAL(12,2) NOT NULL DEFAULT 10000,
        rate DECIMAL(10,4) NOT NULL DEFAULT 1,
        instructions TEXT NULL,
        logo_data_url MEDIUMTEXT NULL,
        payment_image_data_url MEDIUMTEXT NULL,
        status ENUM('active','disabled') NOT NULL DEFAULT 'active',
        sort_order INT NOT NULL DEFAULT 100,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_manual_payment_method_code (code),
        INDEX idx_manual_payment_method_status (status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    const row = await db.queryOne('SELECT COUNT(*) AS total FROM manual_payment_methods');
    if (!Number(row && row.total)) {
      for (const method of DEFAULT_MANUAL_PAYMENT_METHODS) {
        await db.query(`INSERT INTO manual_payment_methods
          (code, name, category, account_number, account_name, min_amount, rate, instructions, status, sort_order)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
          [method.code, method.name, method.category, method.account_number, method.account_name, method.min_amount, method.rate, method.instructions, method.sort_order]);
      }
    }
  } catch (error) {
    console.error('Manual payment methods setup failed:', error.message);
  }

  try {
    await db.query('ALTER TABLE users ADD COLUMN balance_amount DECIMAL(12,2) NOT NULL DEFAULT 0');
  } catch (error) {
    if (error && error.code !== 'ER_DUP_FIELDNAME') {
      console.warn('Balance column setup skipped:', error.message);
    }
  }
  try {
    await db.query('ALTER TABLE users ADD COLUMN premium_expires_at DATETIME NULL');
  } catch (error) {
    if (error && error.code !== 'ER_DUP_FIELDNAME') {
      console.warn('Premium expiry column setup skipped:', error.message);
    }
  }
  try {
    await db.query('ALTER TABLE users ADD COLUMN domain_limit_bonus INT NOT NULL DEFAULT 0');
  } catch (error) {
    if (error && error.code !== 'ER_DUP_FIELDNAME') {
      console.warn('Domain limit bonus column setup skipped:', error.message);
    }
  }
  for (const sql of [
    "ALTER TABLE manual_payment_requests ADD COLUMN purpose VARCHAR(40) NOT NULL DEFAULT 'balance'",
    "ALTER TABLE manual_payment_requests ADD COLUMN package_code VARCHAR(60) NULL",
    "ALTER TABLE manual_payment_requests ADD COLUMN duration_months INT NULL",
    "ALTER TABLE manual_payment_requests ADD COLUMN method_id BIGINT UNSIGNED NULL",
    "ALTER TABLE manual_payment_requests ADD COLUMN credit_amount DECIMAL(12,2) NULL"
  ]) {
    try { await db.query(sql); } catch (error) { if (error && error.code !== 'ER_DUP_FIELDNAME') console.warn('Manual payment alter skipped:', error.message); }
  }
  for (const sql of [
    "ALTER TABLE manual_payment_methods ADD COLUMN logo_data_url MEDIUMTEXT NULL",
    "ALTER TABLE manual_payment_methods ADD COLUMN payment_image_data_url MEDIUMTEXT NULL"
  ]) {
    try { await db.query(sql); } catch (error) { if (error && error.code !== 'ER_DUP_FIELDNAME') console.warn('Manual payment method image alter skipped:', error.message); }
  }
  await ensureDefaultPlans();

  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS user_balance_logs (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        amount DECIMAL(12,2) NOT NULL,
        currency VARCHAR(10) NOT NULL DEFAULT 'IDR',
        type VARCHAR(40) NOT NULL,
        source VARCHAR(80) NULL,
        reference_id BIGINT UNSIGNED NULL,
        note TEXT NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_balance_log_user (user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  } catch (error) {
    console.error('Balance log setup failed:', error.message);
  }
}

function normalizeUsername(value) {
  const username = String(value || '').trim().toLowerCase();
  if (!username) return null;
  const cleaned = username.replace(/[^a-z0-9._-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return cleaned || null;
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim().toLowerCase());
}

async function getFullUserById(id) {
  return db.queryOne('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
}

async function findUserByEmail(email) {
  return db.queryOne(
    `SELECT u.*, p.code AS plan_code, p.name AS plan_name, p.max_custom_domains
     FROM users u
     JOIN plans p ON p.id = u.plan_id
     WHERE u.email = ?
     LIMIT 1`,
    [email]
  );
}

async function findUserById(id) {
  return db.queryOne(
    `SELECT u.*, p.code AS plan_code, p.name AS plan_name, p.max_custom_domains AS plan_max_custom_domains,
            CASE WHEN p.code = 'vip' OR p.max_custom_domains >= 999999 THEN p.max_custom_domains ELSE p.max_custom_domains + COALESCE(u.domain_limit_bonus, 0) END AS max_custom_domains
     FROM users u
     JOIN plans p ON p.id = u.plan_id
     WHERE u.id = ?
     LIMIT 1`,
    [id]
  );
}


function mysqlDate(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function addMonths(date, months) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + Number(months || 0));
  return d;
}

function isPremiumActive(user) {
  const plan = String((user && user.plan_code) || '').toLowerCase();
  if (plan !== 'premium') return false;
  const exp = user && user.premium_expires_at;
  return Boolean(exp && new Date(exp) > new Date());
}

function isVipPackage(pack) {
  return String((pack && (pack.plan_code || pack.planCode)) || '').toLowerCase() === 'vip' || String((pack && pack.code) || '').toLowerCase().startsWith('vip_');
}

function hasVipUpgradeConfirmation(body = {}) {
  return ['confirm_vip_upgrade_policy', 'confirmVipUpgradePolicy', 'confirm_vip_upgrade', 'confirmVipUpgrade']
    .some((key) => ['1', 'true', 'yes', 'on'].includes(String(body[key] || '').toLowerCase()));
}

function buildVipUpgradeWarning(user) {
  const until = user && user.premium_expires_at ? mysqlDate(user.premium_expires_at) : '-';
  return 'Akun kamu masih Premium aktif sampai ' + until + '. Jika lanjut naik ke VIP, paket Premium akan dibatalkan/diganti dan VIP aktif dihitung dari waktu pembelian VIP sekarang, bukan melanjutkan sisa Premium. Disarankan upgrade mendekati akhir masa Premium agar tidak merasa rugi.';
}

async function getPlanByCode(code) {
  const planCode = String(code || 'premium').trim().toLowerCase();
  return db.queryOne('SELECT id, code, name FROM plans WHERE code = ? AND status = ? LIMIT 1', [planCode, 'active']);
}

async function activatePlanForUser(userId, planCode, months, note = null) {
  const plan = await getPlanByCode(planCode || 'premium');
  if (!plan) throw new Error('Plan belum tersedia di database');
  const user = await db.queryOne('SELECT id, premium_expires_at FROM users WHERE id = ? LIMIT 1', [userId]);
  if (!user) throw new Error('User tidak ditemukan');
  const planCodeNormalized = String(plan.code || planCode || 'premium').toLowerCase();
  const base = planCodeNormalized === 'vip'
    ? new Date()
    : (user.premium_expires_at && new Date(user.premium_expires_at) > new Date() ? new Date(user.premium_expires_at) : new Date());
  const expiresAt = mysqlDate(addMonths(base, months));
  await db.query('UPDATE users SET plan_id = ?, premium_expires_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [plan.id, expiresAt, userId]);
  if (note) {
    await db.query('INSERT INTO user_balance_logs (user_id, amount, currency, type, source, note) VALUES (?, ?, ?, ?, ?, ?)', [userId, 0, 'IDR', 'plan_activation', 'billing', note]);
  }
  return { expiresAt, plan };
}

async function activatePremiumForUser(userId, months, note = null) {
  const result = await activatePlanForUser(userId, 'premium', months, note);
  return result.expiresAt;
}

function normalizeTextList(value, fallback) {
  if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  return Array.isArray(fallback) ? fallback.slice() : [];
}

function normalizeFaqList(value, fallback) {
  const source = Array.isArray(value) ? value : [];
  const list = source.map((item) => ({
    q: String((item && (item.q || item.question)) || '').trim(),
    a: String((item && (item.a || item.answer)) || '').trim()
  })).filter((item) => item.q);
  return list.length ? list : (Array.isArray(fallback) ? fallback.slice() : []);
}

function normalizePositiveInt(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

function normalizePlanConfig(input = {}) {
  const hasNewVersion = Number(input.plan_config_version || input.planConfigVersion || 0) >= 2;
  const source = hasNewVersion ? input : {};
  const premiumPrice = Number(source.premium_monthly_price || source.premiumMonthlyPrice || DEFAULT_PLAN_CONFIG.premium_monthly_price);
  const vipPrice = Number(source.vip_monthly_price || source.vipMonthlyPrice || DEFAULT_PLAN_CONFIG.vip_monthly_price);
  return {
    plan_config_version: 2,
    free_domain_limit: normalizePositiveInt(source.free_domain_limit || source.freeDomainLimit, DEFAULT_PLAN_CONFIG.free_domain_limit),
    premium_domain_limit: normalizePositiveInt(source.premium_domain_limit || source.premiumDomainLimit, DEFAULT_PLAN_CONFIG.premium_domain_limit),
    vip_domain_limit: normalizePositiveInt(source.vip_domain_limit || source.vipDomainLimit, DEFAULT_PLAN_CONFIG.vip_domain_limit),
    vip_domain_limit_label: String(source.vip_domain_limit_label || source.vipDomainLimitLabel || DEFAULT_PLAN_CONFIG.vip_domain_limit_label).trim(),
    premium_monthly_price: Number.isFinite(premiumPrice) && premiumPrice >= 0 ? Math.round(premiumPrice) : DEFAULT_PLAN_CONFIG.premium_monthly_price,
    vip_monthly_price: Number.isFinite(vipPrice) && vipPrice >= 0 ? Math.round(vipPrice) : DEFAULT_PLAN_CONFIG.vip_monthly_price,
    free_benefits: normalizeTextList(source.free_benefits || source.freeBenefits, DEFAULT_PLAN_CONFIG.free_benefits),
    premium_benefits: normalizeTextList(source.premium_benefits || source.premiumBenefits, DEFAULT_PLAN_CONFIG.premium_benefits),
    vip_benefits: normalizeTextList(source.vip_benefits || source.vipBenefits, DEFAULT_PLAN_CONFIG.vip_benefits),
    plan_faq: normalizeFaqList(source.plan_faq || source.planFaq, DEFAULT_PLAN_CONFIG.plan_faq)
  };
}

async function readPlanConfig() {
  try {
    const row = await db.queryOne('SELECT config_value FROM panel_config WHERE config_key = ? LIMIT 1', ['plan_config']);
    let stored = {};
    try { stored = row && row.config_value ? JSON.parse(row.config_value) : {}; } catch (error) { stored = {}; }
    return normalizePlanConfig(stored);
  } catch (error) {
    return normalizePlanConfig(DEFAULT_PLAN_CONFIG);
  }
}

async function premiumPackagesFromConfig() {
  const planConfig = await readPlanConfig();
  const monthly = Number(planConfig.premium_monthly_price || 20000);
  const vipMonthly = Number(planConfig.vip_monthly_price || 70000);
  return {
    local_1m: { ...PREMIUM_PACKAGES.local_1m, amount: monthly },
    local_3m: { ...PREMIUM_PACKAGES.local_3m, amount: monthly * 3 },
    local_6m: { ...PREMIUM_PACKAGES.local_6m, amount: monthly * 6 },
    local_12m: { ...PREMIUM_PACKAGES.local_12m, amount: monthly * 10 },
    vip_1m: { ...PREMIUM_PACKAGES.vip_1m, amount: vipMonthly }
  };
}

async function publicPremiumPackages() {
  return Object.values(await premiumPackagesFromConfig());
}

async function requireAuth(req, res, next) {
  const cookies = parseCookies(req);
  const payload = verifySessionCookie(cookies[COOKIE_NAME]);
  if (!payload) {
    return res.status(401).json({ ok: false, message: 'Not authenticated' });
  }
  const user = await findUserById(payload.userId);
  if (!user) {
    clearSessionCookie(res);
    return res.status(401).json({ ok: false, message: 'Session invalid' });
  }
  req.authUser = sanitizeUser(user);
  req.user = req.authUser; // Backward compatibility for older services that still read req.user
  next();
}

function init(app) {
  ensureAccountAndManualPaymentSchema().catch((error) => console.error('Account/payment schema setup failed:', error.message));
  ensureCaptchaConfigSchema().catch((error) => console.error('Captcha config schema setup failed:', error.message));

  app.get('/api/auth/captcha-config', async (req, res) => {
    try {
      const purpose = String(req.query && req.query.purpose || '').toLowerCase();
      const cfg = await readCaptchaConfig();
      return res.json(publicCaptchaConfig(cfg, purpose));
    } catch (error) {
      return res.json({ ok: true, enabled: false, site_key: '' });
    }
  });
  app.post('/api/auth/register', async (req, res) => {
    try {
      await requireTurnstile(req, 'register');
      const email = String(req.body.email || '').trim().toLowerCase();
      const username = normalizeUsername(req.body.username);
      const fullName = String(req.body.full_name || req.body.fullName || '').trim() || null;
      const password = String(req.body.password || '');
      const planCode = String(req.body.plan || 'free').trim().toLowerCase();

      if (!email || !password) {
        return res.status(400).json({ ok: false, message: 'Email dan password wajib diisi' });
      }
      if (password.length < 8) {
        return res.status(400).json({ ok: false, message: 'Password minimal 8 karakter' });
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return res.status(400).json({ ok: false, message: 'Format email tidak valid' });
      }

      const existing = await db.queryOne('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
      if (existing) {
        return res.status(409).json({ ok: false, message: 'Email sudah terdaftar' });
      }
      if (username) {
        const existingUsername = await db.queryOne('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
        if (existingUsername) return res.status(409).json({ ok: false, message: 'Username portal sudah digunakan user lain.' });
      }

      const plan = await db.queryOne('SELECT id, code, name, max_custom_domains FROM plans WHERE code = ? AND status = ? LIMIT 1', [planCode, 'active']);
      if (!plan) {
        return res.status(400).json({ ok: false, message: 'Plan tidak tersedia' });
      }

      const passwordHash = hashPassword(password);
      const result = await db.query(
        'INSERT INTO users (email, username, full_name, password_hash, status, plan_id) VALUES (?, ?, ?, ?, ?, ?)',
        [email, username, fullName, passwordHash, 'active', plan.id]
      );

      const user = await findUserById(result.insertId);
      const token = createSessionCookie(user);
      setSessionCookie(res, token);
      return res.status(201).json({ ok: true, user: sanitizeUser(user) });
    } catch (error) {
      if (error && error.statusCode) return res.status(error.statusCode).json({ ok: false, message: error.message });
      console.error('Register error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal register user' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      await requireTurnstile(req, 'login');
      const email = String(req.body.email || '').trim().toLowerCase();
      const password = String(req.body.password || '');

      if (!email || !password) {
        return res.status(400).json({ ok: false, message: 'Email dan password wajib diisi' });
      }

      const user = await findUserByEmail(email);
      if (!user || !verifyPassword(password, user.password_hash)) {
        return res.status(401).json({ ok: false, message: 'Email atau password salah' });
      }

      await db.query('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);
      const freshUser = await findUserById(user.id);
      const token = createSessionCookie(freshUser);
      setSessionCookie(res, token);
      return res.json({ ok: true, user: sanitizeUser(freshUser) });
    } catch (error) {
      if (error && error.statusCode) return res.status(error.statusCode).json({ ok: false, message: error.message });
      console.error('Login error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal login user' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req, res) => {
    try {
      const cookies = parseCookies(req);
      const payload = verifySessionCookie(cookies[COOKIE_NAME]);
      if (!payload) {
        return res.status(401).json({ ok: false, message: 'Not authenticated' });
      }
      const user = await findUserById(payload.userId);
      if (!user) {
        clearSessionCookie(res);
        return res.status(401).json({ ok: false, message: 'Session invalid' });
      }
      return res.json({ ok: true, user: sanitizeUser(user) });
    } catch (error) {
      console.error('Me error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil user' });
    }
  });



  app.patch('/api/account/profile', requireAuth, async (req, res) => {
    try {
      const current = await getFullUserById(req.authUser.id);
      if (!current) return res.status(404).json({ ok: false, message: 'User tidak ditemukan' });
      const fullName = String(req.body.full_name || req.body.fullName || '').trim().slice(0, 190) || null;
      const username = normalizeUsername(req.body.username);
      const email = String(req.body.email || '').trim().toLowerCase();
      const currentPassword = String(req.body.current_password || req.body.currentPassword || '');
      if (!email || !isValidEmail(email)) return res.status(400).json({ ok: false, message: 'Format email tidak valid' });
      if (email !== current.email && !verifyPassword(currentPassword, current.password_hash)) return res.status(400).json({ ok: false, message: 'Password saat ini wajib diisi untuk mengganti email.' });
      const emailOwner = await db.queryOne('SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1', [email, current.id]);
      if (emailOwner) return res.status(409).json({ ok: false, message: 'Email sudah digunakan user lain.' });
      if (username) {
        const usernameOwner = await db.queryOne('SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1', [username, current.id]);
        if (usernameOwner) return res.status(409).json({ ok: false, message: 'Username portal sudah digunakan user lain.' });
      }
      await db.query('UPDATE users SET email = ?, username = ?, full_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [email, username, fullName, current.id]);
      const fresh = await findUserById(current.id);
      setSessionCookie(res, createSessionCookie(fresh));
      return res.json({ ok: true, message: 'Pengaturan akun berhasil diperbarui.', user: sanitizeUser(fresh) });
    } catch (error) {
      console.error('Update profile error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal memperbarui pengaturan akun' });
    }
  });

  app.post('/api/account/password', requireAuth, async (req, res) => {
    try {
      const current = await getFullUserById(req.authUser.id);
      if (!current) return res.status(404).json({ ok: false, message: 'User tidak ditemukan' });
      const currentPassword = String(req.body.current_password || req.body.currentPassword || '');
      const newPassword = String(req.body.new_password || req.body.newPassword || '');
      const confirmPassword = String(req.body.confirm_password || req.body.confirmPassword || '');
      if (!verifyPassword(currentPassword, current.password_hash)) return res.status(400).json({ ok: false, message: 'Password saat ini salah.' });
      if (newPassword.length < 8) return res.status(400).json({ ok: false, message: 'Password baru minimal 8 karakter.' });
      if (newPassword !== confirmPassword) return res.status(400).json({ ok: false, message: 'Konfirmasi password tidak sama.' });
      await db.query('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [hashPassword(newPassword), current.id]);
      return res.json({ ok: true, message: 'Password berhasil diperbarui.' });
    } catch (error) {
      console.error('Change password error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengganti password' });
    }
  });

  app.get('/api/billing/packages', requireAuth, async (_req, res) => {
    return res.json({ ok: true, packages: await publicPremiumPackages() });
  });

  app.get('/api/billing/plan-config', requireAuth, async (_req, res) => {
    return res.json({ ok: true, plan_config: await readPlanConfig() });
  });

  app.post('/api/billing/purchase-premium-from-balance', requireAuth, async (req, res) => {
    try {
      const packageCode = String(req.body.package_code || req.body.packageCode || '').trim();
      const packages = await premiumPackagesFromConfig();
      const pack = packages[packageCode];
      if (!pack || pack.currency !== 'IDR') return res.status(400).json({ ok: false, message: 'Paket saldo tidak valid.' });
      const user = await findUserById(req.authUser.id);
      if (!user) return res.status(404).json({ ok: false, message: 'User tidak ditemukan.' });
      if (isVipPackage(pack) && isPremiumActive(user) && !hasVipUpgradeConfirmation(req.body || {})) {
        return res.status(409).json({ ok: false, requires_confirmation: true, code: 'VIP_UPGRADE_REPLACES_PREMIUM', message: buildVipUpgradeWarning(user) });
      }
      const balance = Number(user.balance_amount || 0);
      if (balance < pack.amount) return res.status(400).json({ ok: false, message: 'Saldo belum cukup untuk membeli paket ini.' });
      await db.query('UPDATE users SET balance_amount = balance_amount - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [pack.amount, req.authUser.id]);
      await db.query('INSERT INTO user_balance_logs (user_id, amount, currency, type, source, note) VALUES (?, ?, ?, ?, ?, ?)', [req.authUser.id, -pack.amount, 'IDR', 'premium_purchase', 'balance', pack.label]);
      const activated = await activatePlanForUser(req.authUser.id, pack.plan_code || 'premium', pack.months, `Plan activated from balance: ${pack.code}`);
      const fresh = await findUserById(req.authUser.id);
      return res.json({ ok: true, message: `${activated.plan.name} aktif sampai ${activated.expiresAt}.`, user: sanitizeUser(fresh), premium_expires_at: activated.expiresAt, plan: activated.plan });
    } catch (error) {
      console.error('Purchase premium from balance error:', error);
      return res.status(500).json({ ok: false, message: error.message || 'Gagal membeli Premium dari saldo' });
    }
  });

  app.get('/api/billing/manual-methods', requireAuth, async (_req, res) => {
    try {
      const methods = await db.query(`SELECT id, code, name, category, account_number, account_name, min_amount, rate, instructions, logo_data_url, payment_image_data_url
         FROM manual_payment_methods
         WHERE status = 'active'
         ORDER BY sort_order ASC, id ASC`);
      return res.json({ ok: true, methods });
    } catch (error) {
      console.error('List manual payment methods error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil metode pembayaran manual' });
    }
  });

  app.get('/api/billing/manual-requests', requireAuth, async (req, res) => {
    try {
      const requests = await db.query(`SELECT r.id, r.amount, COALESCE(r.credit_amount, r.amount) AS credit_amount, r.currency, r.method, r.method_id,
                r.reference, r.note, r.status, r.purpose, r.package_code, r.duration_months, r.admin_note, r.approved_at, r.created_at, r.updated_at,
                m.name AS method_name, m.category AS method_category, m.account_number AS method_account_number, m.account_name AS method_account_name, m.logo_data_url AS method_logo_data_url, m.payment_image_data_url AS method_payment_image_data_url
         FROM manual_payment_requests r
         LEFT JOIN manual_payment_methods m ON m.id = r.method_id
         WHERE r.user_id = ? ORDER BY r.id DESC LIMIT 50`, [req.authUser.id]);
      return res.json({ ok: true, requests });
    } catch (error) {
      console.error('List manual payment requests error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil riwayat pembayaran manual' });
    }
  });

function buildPaypalDepositUrl(amountUsd) {
  if (!PAYPAL_DEPOSIT_URL) return '';
  const amount = Number(amountUsd || 0).toFixed(2).replace(/\.00$/, '');
  return PAYPAL_DEPOSIT_URL
    .replace(/\{amount\}/gi, amount)
    .replace(/\{currency\}/gi, 'USD');
}

  app.post('/api/billing/paypal-deposit', requireAuth, async (req, res) => {
    if (paypalService && typeof paypalService.createDepositOrder === 'function') {
      return paypalService.createDepositOrder(req, res);
    }
    try {
      const minUsd = Number.isFinite(PAYPAL_DEPOSIT_MIN_USD) && PAYPAL_DEPOSIT_MIN_USD > 0 ? PAYPAL_DEPOSIT_MIN_USD : 5;
      const usdRate = Number.isFinite(PAYPAL_USD_TO_IDR_RATE) && PAYPAL_USD_TO_IDR_RATE > 0 ? PAYPAL_USD_TO_IDR_RATE : 16000;
      const amountUsd = Math.round(Number(req.body.amount || 0) * 100) / 100;
      if (!Number.isFinite(amountUsd) || amountUsd < minUsd) return res.status(400).json({ ok: false, message: `Minimal deposit PayPal adalah $${minUsd}.` });
      const reference = String(req.body.reference || '').trim().slice(0, 190) || null;
      const noteRaw = String(req.body.note || '').trim().slice(0, 1000);
      const creditAmount = Math.round(amountUsd * usdRate);
      const redirectUrl = buildPaypalDepositUrl(amountUsd);
      const note = [noteRaw, `PayPal USD rate: ${usdRate}`].filter(Boolean).join('\n');
      await db.query(`INSERT INTO manual_payment_requests (user_id, amount, credit_amount, currency, method, method_id, reference, note, status, purpose, package_code, duration_months)
         VALUES (?, ?, ?, 'USD', 'paypal_deposit', NULL, ?, ?, 'pending', 'balance', NULL, NULL)`, [req.authUser.id, amountUsd, creditAmount, reference, note]);
      return res.status(201).json({ ok: true, message: `Deposit PayPal $${amountUsd.toLocaleString('en-US')} dibuat. Saldo akan masuk setelah admin mengonfirmasi pembayaran.`, redirect_url: redirectUrl, credit_amount: creditAmount, currency: 'USD' });
    } catch (error) {
      console.error('Create PayPal deposit error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal membuat deposit PayPal' });
    }
  });

  app.post('/api/billing/manual-requests', requireAuth, async (req, res) => {
    try {
      let amount = Number(req.body.amount || 0);
      let currency = String(req.body.currency || 'IDR').trim().toUpperCase().slice(0, 10) || 'IDR';
      const methodId = parseInt(req.body.method_id || req.body.methodId || 0, 10) || null;
      const methodCode = String(req.body.method || '').trim().slice(0, 80);
      let method = null;
      if (methodId) {
        method = await db.queryOne("SELECT * FROM manual_payment_methods WHERE id = ? AND status = 'active' LIMIT 1", [methodId]);
      } else if (methodCode) {
        method = await db.queryOne("SELECT * FROM manual_payment_methods WHERE code = ? AND status = 'active' LIMIT 1", [methodCode]);
      }
      if (!method) return res.status(400).json({ ok: false, message: 'Pilih metode pembayaran manual yang tersedia.' });
      const reference = String(req.body.reference || '').trim().slice(0, 190) || null;
      const note = String(req.body.note || '').trim().slice(0, 1000) || null;
      const purpose = String(req.body.purpose || 'balance').trim().toLowerCase() === 'premium' ? 'premium' : 'balance';
      const packageCode = String(req.body.package_code || req.body.packageCode || '').trim();
      let durationMonths = Number(req.body.duration_months || req.body.durationMonths || 0) || null;
      if (purpose === 'premium') {
        const packages = await premiumPackagesFromConfig();
        const pack = packages[packageCode];
        if (!pack || pack.currency !== 'IDR') return res.status(400).json({ ok: false, message: 'Paket premium manual tidak valid.' });
        if (isVipPackage(pack)) {
          const user = await findUserById(req.authUser.id);
          if (isPremiumActive(user) && !hasVipUpgradeConfirmation(req.body || {})) {
            return res.status(409).json({ ok: false, requires_confirmation: true, code: 'VIP_UPGRADE_REPLACES_PREMIUM', message: buildVipUpgradeWarning(user) });
          }
        }
        amount = pack.amount;
        currency = pack.currency;
        durationMonths = pack.months;
      }
      if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ ok: false, message: 'Nominal tidak valid.' });
      if (currency !== 'IDR') return res.status(400).json({ ok: false, message: 'Manual payment hanya menerima IDR. Gunakan PayPal untuk pembayaran global.' });
      const minAmount = Number(method.min_amount || 1000);
      if (amount < minAmount) return res.status(400).json({ ok: false, message: `Nominal minimal untuk ${method.name} adalah Rp${minAmount.toLocaleString('id-ID')}.` });
      const rate = Number(method.rate || 1);
      const creditAmount = purpose === 'balance' ? Math.round(amount * rate) : 0;
      await db.query(`INSERT INTO manual_payment_requests (user_id, amount, credit_amount, currency, method, method_id, reference, note, status, purpose, package_code, duration_months)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`, [req.authUser.id, amount, creditAmount, currency, method.code || method.name || 'manual', method.id, reference, note, purpose, packageCode || null, durationMonths]);
      return res.status(201).json({ ok: true, message: purpose === 'premium' ? 'Pengajuan Premium dikirim. Admin akan memeriksa pembayaran lalu mengaktifkan paket.' : 'Pengajuan deposit dikirim. Saldo akan masuk setelah admin menyetujui pembayaran.' });
    } catch (error) {
      console.error('Create manual payment request error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengirim pembayaran manual' });
    }
  });

  app.get('/api/system/db-health', async (req, res) => {
    try {
      await db.init();
      return res.json({ status: 'connected', ok: true });
    } catch (error) {
      return res.status(500).json({ status: 'error', ok: false, message: error.message });
    }
  });

  app.get('/api/system/plans', async (req, res) => {
    try {
      const plans = await db.query('SELECT * FROM plans WHERE status = ? ORDER BY id ASC', ['active']);
      return res.json({ ok: true, plans });
    } catch (error) {
      return res.status(500).json({ ok: false, message: error.message });
    }
  });
}

module.exports = {
  init,
  requireAuth
};
