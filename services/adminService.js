const crypto = require('crypto');
const config = require('../config');
const db = require('./databaseService');

const ADMIN_COOKIE = (config.admin && config.admin.cookieName) || 'mailtemp_admin';
const ADMIN_SECRET = (config.admin && config.admin.secret) || 'mailtemp-admin-secret-2026';
const ADMIN_EMAIL = (config.admin && config.admin.email) || 'admin@mailtemp.tech';
const ADMIN_PASSWORD = (config.admin && config.admin.password) || 'ChangeAdmin123!';
const ADMIN_SESSION_MAX_AGE = ((config.admin && config.admin.sessionMaxAgeMs) || (7 * 24 * 60 * 60 * 1000));
const PENDING_DEPOSIT_TTL_HOURS = 24;
const PENDING_DEPOSIT_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
let pendingDepositCleanupTimer = null;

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
    'Custom domain unlimited fair usage',
    'Dokumentasi API / integrasi dasar',
    'White-label ringan',
    'No ads',
    'Retensi email lebih lama',
    'Priority support'
  ],
  plan_faq: [
    { q: 'Apa kelebihan VIP untuk custom domain?', a: 'VIP fokus ke custom domain lebih banyak, no ads di portal, bantuan DNS prioritas, dan request bonus limit domain sesuai fair usage.' },
    { q: 'Apakah unlimited VIP benar-benar tanpa batas?', a: 'VIP memakai fair usage. Selama penggunaan wajar dan tidak mengganggu layanan, domain tidak dibatasi angka tetap.' },
    { q: 'Apakah deposit dan plan terpisah?', a: 'Ya. Deposit adalah top up saldo. Premium/VIP dibeli dari saldo atau manual payment.' },
    { q: 'Apakah PayPal membeli paket langsung?', a: 'Tidak. PayPal dipakai untuk deposit saldo global dalam USD lalu dikonversi ke Rupiah.' }
  ]
};

const DEFAULT_CAPTCHA_CONFIG = {
  captcha_config_version: 1,
  turnstile_enabled: false,
  turnstile_site_key: '',
  turnstile_secret_key: '',
  turnstile_login_enabled: true,
  turnstile_register_enabled: true
};

const DEFAULT_SUPPORT_CONFIG = {
  support_config_version: 1,
  support_email: process.env.SUPPORT_EMAIL || 'support@mailtemp.tech',
  whatsapp_number: process.env.SUPPORT_WHATSAPP_NUMBER || '',
  whatsapp_message: process.env.SUPPORT_WHATSAPP_MESSAGE || 'Halo Mailtemp, saya ingin konfirmasi deposit / butuh bantuan.',
  show_floating_whatsapp: true,
  deposit_whatsapp_enabled: true
};

const DEFAULT_ADS_CONFIG = {
  ads_config_version: 4,
  ads_enabled: false,
  homepage_ads_enabled: true,
  portal_free_ads_enabled: true,
  hide_ads_for_premium: true,
  hide_ads_for_vip: true,
  ad_rotate_enabled: false,
  ad_rotate_interval_seconds: 45,
  homepage_ad_code: '',
  portal_ad_code: '',
  homepage_slots: { top: true, inbox: false, bottom: false },
  portal_slots: { top: true, inbox: false, reader: false },
  homepage_slot_codes: { top: '', inbox: '', bottom: '' },
  portal_slot_codes: { top: '', inbox: '', reader: '' },
  popunder_homepage_enabled: false,
  popunder_portal_free_enabled: false,
  popunder_delay_seconds: 600,
  popunder_use_threshold: 10,
  popunder_frequency_hours: 24,
  popunder_homepage_code: '',
  popunder_portal_code: ''
};

const DEFAULT_BRAND_CONFIG = {
  brand_config_version: 1,
  site_name: 'mailtemp.tech',
  site_tagline: 'Temporary Email Platform',
  logo_icon_url: '/asset/brand/logo-icon.svg',
  logo_wordmark_url: '/asset/brand/logo-wordmark.svg',
  favicon_url: '/asset/brand/logo-icon.svg'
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
  return crypto.createHmac('sha256', ADMIN_SECRET).update(value).digest('hex');
}

function base64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function unbase64url(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(normalized + padding, 'base64').toString('utf8');
}

function createAdminCookie() {
  const payload = {
    role: 'admin',
    email: ADMIN_EMAIL,
    exp: Date.now() + ADMIN_SESSION_MAX_AGE
  };
  const encoded = base64url(JSON.stringify(payload));
  const signature = sign(encoded);
  return `${encoded}.${signature}`;
}

function verifyAdminCookie(token) {
  if (!token || !token.includes('.')) return null;
  const [encoded, signature] = token.split('.');
  const expected = sign(encoded);
  const a = Buffer.from(signature || '', 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(unbase64url(encoded));
    if (!payload || payload.role !== 'admin' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function setAdminCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.setHeader('Set-Cookie', `${ADMIN_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(ADMIN_SESSION_MAX_AGE / 1000)}${isProd ? '; Secure' : ''}`);
}

function clearAdminCookie(res) {
  res.setHeader('Set-Cookie', `${ADMIN_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function requireAdmin(req, res, next) {
  const cookies = parseCookies(req);
  const payload = verifyAdminCookie(cookies[ADMIN_COOKIE]);
  if (!payload) {
    return res.status(401).json({ ok: false, message: 'Admin authentication required' });
  }
  req.adminUser = { role: 'admin', email: ADMIN_EMAIL };
  next();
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

function normalizeBoolean(value, fallback) {
  if (value === true || value === 1 || value === '1' || value === 'true' || value === 'active' || value === 'on') return true;
  if (value === false || value === 0 || value === '0' || value === 'false' || value === 'disabled' || value === 'off') return false;
  return !!fallback;
}

function cleanAdCode(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return raw.slice(0, 60000);
}

function normalizeSlotFlags(value, fallback) {
  const source = value && typeof value === 'object' ? value : {};
  const base = fallback && typeof fallback === 'object' ? fallback : {};
  return Object.keys(base).reduce((acc, key) => {
    acc[key] = normalizeBoolean(source[key], base[key]);
    return acc;
  }, {});
}

function normalizeSlotCodes(value, fallback) {
  const source = value && typeof value === 'object' ? value : {};
  const base = fallback && typeof fallback === 'object' ? fallback : {};
  return Object.keys(base).reduce((acc, key) => {
    acc[key] = cleanAdCode(source[key] || '');
    return acc;
  }, {});
}

function normalizeNumber(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeAdsConfig(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const rotateSeconds = Number(source.ad_rotate_interval_seconds || source.adRotateIntervalSeconds || DEFAULT_ADS_CONFIG.ad_rotate_interval_seconds);
  const homepageDefault = cleanAdCode(source.homepage_ad_code || source.homepageAdCode || DEFAULT_ADS_CONFIG.homepage_ad_code);
  const portalDefault = cleanAdCode(source.portal_ad_code || source.portalAdCode || DEFAULT_ADS_CONFIG.portal_ad_code);
  const homepageSlotCodes = normalizeSlotCodes(source.homepage_slot_codes || source.homepageSlotCodes, DEFAULT_ADS_CONFIG.homepage_slot_codes);
  const portalSlotCodes = normalizeSlotCodes(source.portal_slot_codes || source.portalSlotCodes, DEFAULT_ADS_CONFIG.portal_slot_codes);
  const popDelay = normalizeNumber(source.popunder_delay_seconds ?? source.popunderDelaySeconds, DEFAULT_ADS_CONFIG.popunder_delay_seconds, 60, 3600);
  const popUses = normalizeNumber(source.popunder_use_threshold ?? source.popunderUseThreshold, DEFAULT_ADS_CONFIG.popunder_use_threshold, 1, 100);
  const popCap = normalizeNumber(source.popunder_frequency_hours ?? source.popunderFrequencyHours, DEFAULT_ADS_CONFIG.popunder_frequency_hours, 1, 168);
  return {
    ads_config_version: 4,
    ads_enabled: normalizeBoolean(source.ads_enabled ?? source.adsEnabled, DEFAULT_ADS_CONFIG.ads_enabled),
    homepage_ads_enabled: normalizeBoolean(source.homepage_ads_enabled ?? source.homepageAdsEnabled, DEFAULT_ADS_CONFIG.homepage_ads_enabled),
    portal_free_ads_enabled: normalizeBoolean(source.portal_free_ads_enabled ?? source.portalFreeAdsEnabled, DEFAULT_ADS_CONFIG.portal_free_ads_enabled),
    hide_ads_for_premium: normalizeBoolean(source.hide_ads_for_premium ?? source.hideAdsForPremium, DEFAULT_ADS_CONFIG.hide_ads_for_premium),
    hide_ads_for_vip: normalizeBoolean(source.hide_ads_for_vip ?? source.hideAdsForVip, DEFAULT_ADS_CONFIG.hide_ads_for_vip),
    ad_rotate_enabled: normalizeBoolean(source.ad_rotate_enabled ?? source.adRotateEnabled, DEFAULT_ADS_CONFIG.ad_rotate_enabled),
    ad_rotate_interval_seconds: Number.isFinite(rotateSeconds) ? Math.max(30, Math.min(300, Math.round(rotateSeconds))) : DEFAULT_ADS_CONFIG.ad_rotate_interval_seconds,
    homepage_ad_code: homepageDefault,
    portal_ad_code: portalDefault,
    homepage_slots: normalizeSlotFlags(source.homepage_slots || source.homepageSlots, DEFAULT_ADS_CONFIG.homepage_slots),
    portal_slots: normalizeSlotFlags(source.portal_slots || source.portalSlots, DEFAULT_ADS_CONFIG.portal_slots),
    homepage_slot_codes: {
      top: homepageSlotCodes.top,
      inbox: homepageSlotCodes.inbox,
      bottom: homepageSlotCodes.bottom
    },
    portal_slot_codes: {
      top: portalSlotCodes.top,
      inbox: portalSlotCodes.inbox,
      reader: portalSlotCodes.reader
    },
    popunder_homepage_enabled: normalizeBoolean(source.popunder_homepage_enabled ?? source.popunderHomepageEnabled, DEFAULT_ADS_CONFIG.popunder_homepage_enabled),
    popunder_portal_free_enabled: normalizeBoolean(source.popunder_portal_free_enabled ?? source.popunderPortalFreeEnabled, DEFAULT_ADS_CONFIG.popunder_portal_free_enabled),
    popunder_delay_seconds: popDelay,
    popunder_use_threshold: popUses,
    popunder_frequency_hours: popCap,
    popunder_homepage_code: cleanAdCode(source.popunder_homepage_code || source.popunderHomepageCode || DEFAULT_ADS_CONFIG.popunder_homepage_code),
    popunder_portal_code: cleanAdCode(source.popunder_portal_code || source.popunderPortalCode || DEFAULT_ADS_CONFIG.popunder_portal_code)
  };
}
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
  return {
    captcha_config_version: 1,
    turnstile_enabled: normalizeCaptchaBoolean(source.turnstile_enabled ?? source.turnstileEnabled, DEFAULT_CAPTCHA_CONFIG.turnstile_enabled),
    turnstile_site_key: normalizeTurnstileKey(source.turnstile_site_key || source.turnstileSiteKey || DEFAULT_CAPTCHA_CONFIG.turnstile_site_key),
    turnstile_secret_key: normalizeTurnstileKey(source.turnstile_secret_key || source.turnstileSecretKey || DEFAULT_CAPTCHA_CONFIG.turnstile_secret_key),
    turnstile_login_enabled: normalizeCaptchaBoolean(source.turnstile_login_enabled ?? source.turnstileLoginEnabled, DEFAULT_CAPTCHA_CONFIG.turnstile_login_enabled),
    turnstile_register_enabled: normalizeCaptchaBoolean(source.turnstile_register_enabled ?? source.turnstileRegisterEnabled, DEFAULT_CAPTCHA_CONFIG.turnstile_register_enabled)
  };
}

function normalizeWhatsappTarget(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      const host = String(url.hostname || '').toLowerCase();
      if (host === 'wa.me' || host.endsWith('.whatsapp.com')) return raw.slice(0, 300);
    } catch (error) {}
  }
  if (/^wa\.me\//i.test(raw)) return raw.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_./?=&%-]/g, '').slice(0, 220);
  const digits = raw.replace(/^\+/, '').replace(/[^0-9]/g, '');
  if (digits) return digits.slice(0, 24);
  return raw.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 80);
}

function normalizeSupportEmail(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return DEFAULT_SUPPORT_CONFIG.support_email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return DEFAULT_SUPPORT_CONFIG.support_email;
  return raw.slice(0, 190);
}

function normalizeSupportConfig(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  return {
    support_config_version: 1,
    support_email: normalizeSupportEmail(source.support_email || source.supportEmail || DEFAULT_SUPPORT_CONFIG.support_email),
    whatsapp_number: normalizeWhatsappTarget(source.whatsapp_number || source.whatsappNumber || DEFAULT_SUPPORT_CONFIG.whatsapp_number),
    whatsapp_message: String(source.whatsapp_message || source.whatsappMessage || DEFAULT_SUPPORT_CONFIG.whatsapp_message).trim().slice(0, 500),
    show_floating_whatsapp: normalizeBoolean(source.show_floating_whatsapp ?? source.showFloatingWhatsapp, DEFAULT_SUPPORT_CONFIG.show_floating_whatsapp),
    deposit_whatsapp_enabled: normalizeBoolean(source.deposit_whatsapp_enabled ?? source.depositWhatsappEnabled, DEFAULT_SUPPORT_CONFIG.deposit_whatsapp_enabled)
  };
}

function cleanBrandUrl(value, fallback) {
  const raw = String(value || '').trim();
  if (!raw) return fallback || '';
  if (raw.startsWith('/asset/') || raw.startsWith('/favicon') || raw.startsWith('/uploads/')) return raw.slice(0, 2000);
  if (/^https?:\/\//i.test(raw)) return raw.slice(0, 2000);
  if (/^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/i.test(raw)) return raw.slice(0, 1600000);
  return fallback || '';
}

function normalizeBrandConfig(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  return {
    brand_config_version: 1,
    site_name: String(source.site_name || source.siteName || DEFAULT_BRAND_CONFIG.site_name).trim().slice(0, 80) || DEFAULT_BRAND_CONFIG.site_name,
    site_tagline: String(source.site_tagline || source.siteTagline || DEFAULT_BRAND_CONFIG.site_tagline).trim().slice(0, 140) || DEFAULT_BRAND_CONFIG.site_tagline,
    logo_icon_url: cleanBrandUrl(source.logo_icon_url || source.logoIconUrl, DEFAULT_BRAND_CONFIG.logo_icon_url),
    logo_wordmark_url: cleanBrandUrl(source.logo_wordmark_url || source.logoWordmarkUrl, DEFAULT_BRAND_CONFIG.logo_wordmark_url),
    favicon_url: cleanBrandUrl(source.favicon_url || source.faviconUrl, DEFAULT_BRAND_CONFIG.favicon_url)
  };
}

function publicBrandConfig(brandConfig) {
  return normalizeBrandConfig(brandConfig);
}

function publicAdsConfig(adsConfig) {
  return normalizeAdsConfig(adsConfig);
}

function publicSupportConfig(supportConfig) {
  return normalizeSupportConfig(supportConfig);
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

async function ensurePanelConfigSchema() {
  await db.query(`CREATE TABLE IF NOT EXISTS panel_config (
    config_key VARCHAR(80) NOT NULL PRIMARY KEY,
    config_value MEDIUMTEXT NULL,
    updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
  await db.query('INSERT IGNORE INTO panel_config (config_key, config_value) VALUES (?, ?)', ['plan_config', JSON.stringify(DEFAULT_PLAN_CONFIG)]);
  await db.query('INSERT IGNORE INTO panel_config (config_key, config_value) VALUES (?, ?)', ['ads_config', JSON.stringify(DEFAULT_ADS_CONFIG)]);
  await db.query('INSERT IGNORE INTO panel_config (config_key, config_value) VALUES (?, ?)', ['support_config', JSON.stringify(DEFAULT_SUPPORT_CONFIG)]);
  await db.query('INSERT IGNORE INTO panel_config (config_key, config_value) VALUES (?, ?)', ['brand_config', JSON.stringify(DEFAULT_BRAND_CONFIG)]);
  await db.query('INSERT IGNORE INTO panel_config (config_key, config_value) VALUES (?, ?)', ['captcha_config', JSON.stringify(DEFAULT_CAPTCHA_CONFIG)]);
  try {
    const row = await db.queryOne('SELECT config_value FROM panel_config WHERE config_key = ? LIMIT 1', ['plan_config']);
    let stored = {};
    try { stored = row && row.config_value ? JSON.parse(row.config_value) : {}; } catch (error) { stored = {}; }
    if (Number(stored.plan_config_version || 0) < 2) {
      await db.query('UPDATE panel_config SET config_value = ?, updated_at = CURRENT_TIMESTAMP WHERE config_key = ?', [JSON.stringify(DEFAULT_PLAN_CONFIG), 'plan_config']);
    }
  } catch (error) {
    console.warn('Plan config migration skipped:', error.message);
  }
  await ensureDefaultPlans();
}

async function readConfigJson(key, fallback) {
  const row = await db.queryOne('SELECT config_value FROM panel_config WHERE config_key = ? LIMIT 1', [key]);
  try { return row && row.config_value ? JSON.parse(row.config_value) : fallback; } catch (error) { return fallback; }
}

async function readPanelConfig() {
  await ensurePanelConfigSchema();
  const storedPlan = await readConfigJson('plan_config', DEFAULT_PLAN_CONFIG);
  const storedAds = await readConfigJson('ads_config', DEFAULT_ADS_CONFIG);
  const storedSupport = await readConfigJson('support_config', DEFAULT_SUPPORT_CONFIG);
  const storedBrand = await readConfigJson('brand_config', DEFAULT_BRAND_CONFIG);
  const storedCaptcha = await readConfigJson('captcha_config', DEFAULT_CAPTCHA_CONFIG);
  return { plan_config: normalizePlanConfig(storedPlan), ads_config: normalizeAdsConfig(storedAds), support_config: normalizeSupportConfig(storedSupport), brand_config: normalizeBrandConfig(storedBrand), captcha_config: normalizeCaptchaConfig(storedCaptcha) };
}

async function applyPlanLimitsFromConfig(planConfig) {
  try {
    await ensureDefaultPlans();
    await db.query("UPDATE plans SET max_custom_domains = ? WHERE code = 'free'", [Number(planConfig.free_domain_limit || 3)]);
    await db.query("UPDATE plans SET max_custom_domains = ? WHERE code = 'premium'", [Number(planConfig.premium_domain_limit || 100)]);
    await db.query("UPDATE plans SET max_custom_domains = ? WHERE code = 'vip'", [Number(planConfig.vip_domain_limit || 999999)]);
  } catch (error) {
    console.warn('Apply plan limits skipped:', error.message);
  }
}

async function writePanelConfig(config) {
  await ensurePanelConfigSchema();
  const current = await readPanelConfig();
  const planConfig = normalizePlanConfig(config && config.plan_config ? config.plan_config : current.plan_config);
  const adsConfig = normalizeAdsConfig(config && config.ads_config ? config.ads_config : current.ads_config);
  const supportConfig = normalizeSupportConfig(config && config.support_config ? config.support_config : current.support_config);
  const brandConfig = normalizeBrandConfig(config && config.brand_config ? config.brand_config : current.brand_config);
  const captchaConfig = normalizeCaptchaConfig(config && config.captcha_config ? config.captcha_config : current.captcha_config);
  await db.query(`INSERT INTO panel_config (config_key, config_value)
    VALUES ('plan_config', ?)
    ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), updated_at = CURRENT_TIMESTAMP`, [JSON.stringify(planConfig)]);
  await db.query(`INSERT INTO panel_config (config_key, config_value)
    VALUES ('ads_config', ?)
    ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), updated_at = CURRENT_TIMESTAMP`, [JSON.stringify(adsConfig)]);
  await db.query(`INSERT INTO panel_config (config_key, config_value)
    VALUES ('support_config', ?)
    ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), updated_at = CURRENT_TIMESTAMP`, [JSON.stringify(supportConfig)]);
  await db.query(`INSERT INTO panel_config (config_key, config_value)
    VALUES ('brand_config', ?)
    ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), updated_at = CURRENT_TIMESTAMP`, [JSON.stringify(brandConfig)]);
  await db.query(`INSERT INTO panel_config (config_key, config_value)
    VALUES ('captcha_config', ?)
    ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), updated_at = CURRENT_TIMESTAMP`, [JSON.stringify(captchaConfig)]);
  await applyPlanLimitsFromConfig(planConfig);
  return { plan_config: planConfig, ads_config: adsConfig, support_config: supportConfig, brand_config: brandConfig, captcha_config: captchaConfig };
}

async function ensureManualPaymentAdminSchema() {
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS manual_payment_requests (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'IDR',
      method VARCHAR(60) NOT NULL DEFAULT 'manual',
      reference VARCHAR(190) NULL,
      note TEXT NULL,
      status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
      admin_note TEXT NULL,
      approved_at TIMESTAMP NULL,
      approved_by VARCHAR(190) NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_manual_payment_user (user_id),
      INDEX idx_manual_payment_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
  } catch (error) {
    console.error('Manual payment admin table setup failed:', error.message);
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
    await db.query(`CREATE TABLE IF NOT EXISTS public_mail_domains (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      domain VARCHAR(190) NOT NULL,
      status ENUM('active','disabled') NOT NULL DEFAULT 'active',
      is_primary TINYINT(1) NOT NULL DEFAULT 0,
      sort_order INT NOT NULL DEFAULT 100,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_public_mail_domain (domain),
      INDEX idx_public_mail_domain_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
    const existingPublic = await db.queryOne('SELECT COUNT(*) AS total FROM public_mail_domains');
    if (!Number(existingPublic && existingPublic.total)) {
      const seedDomains = Array.from(new Set([
        ...(String(process.env.PUBLIC_MAIL_DOMAINS || '').split(',').map((item) => item.trim().toLowerCase()).filter(Boolean)),
        ...((config.email && Array.isArray(config.email.publicDomains)) ? config.email.publicDomains.map((item) => String(item).trim().toLowerCase()).filter(Boolean) : []),
        'mailtemp.tech'
      ].filter((domain) => domain && domain.includes('.'))));
      for (let index = 0; index < seedDomains.length; index += 1) {
        await db.query('INSERT IGNORE INTO public_mail_domains (domain, status, is_primary, sort_order) VALUES (?, \'active\', ?, ?)', [seedDomains[index], index === 0 ? 1 : 0, (index + 1) * 10]);
      }
    }
  } catch (error) {
    console.warn('Public mail domains schema setup skipped:', error.message);
  }

  try { await db.query('ALTER TABLE users ADD COLUMN balance_amount DECIMAL(12,2) NOT NULL DEFAULT 0'); }
  catch (error) { if (error && error.code !== 'ER_DUP_FIELDNAME') console.warn('Balance column setup skipped:', error.message); }
  try { await db.query('ALTER TABLE users ADD COLUMN premium_expires_at DATETIME NULL'); }
  catch (error) { if (error && error.code !== 'ER_DUP_FIELDNAME') console.warn('Premium expiry column setup skipped:', error.message); }
  try { await db.query('ALTER TABLE users ADD COLUMN domain_limit_bonus INT NOT NULL DEFAULT 0'); }
  catch (error) { if (error && error.code !== 'ER_DUP_FIELDNAME') console.warn('Domain limit bonus column setup skipped:', error.message); }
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
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS user_balance_logs (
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
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
  } catch (error) { console.error('Balance log setup failed:', error.message); }
  try { await ensurePanelConfigSchema(); } catch (error) { console.warn('Panel config schema setup skipped:', error.message); }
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
  if (note) await db.query('INSERT INTO user_balance_logs (user_id, amount, currency, type, source, note) VALUES (?, ?, ?, ?, ?, ?)', [userId, 0, 'IDR', 'plan_activation', 'admin', note]);
  return { expiresAt, plan };
}

async function premiumPackagesFromConfig() {
  const config = (await readPanelConfig()).plan_config || DEFAULT_PLAN_CONFIG;
  const monthly = Number(config.premium_monthly_price || 20000);
  const vipMonthly = Number(config.vip_monthly_price || 70000);
  return {
    local_1m: { ...PREMIUM_PACKAGES.local_1m, amount: monthly },
    local_3m: { ...PREMIUM_PACKAGES.local_3m, amount: monthly * 3 },
    local_6m: { ...PREMIUM_PACKAGES.local_6m, amount: monthly * 6 },
    local_12m: { ...PREMIUM_PACKAGES.local_12m, amount: monthly * 10 },
    vip_1m: { ...PREMIUM_PACKAGES.vip_1m, amount: vipMonthly }
  };
}

async function activatePremiumForUser(userId, months, note = null) {
  const result = await activatePlanForUser(userId, 'premium', months, note);
  return result.expiresAt;
}

async function cleanupExpiredPendingDeposits() {
  try {
    const result = await db.query(`DELETE FROM manual_payment_requests WHERE status = 'pending' AND created_at IS NOT NULL AND created_at < DATE_SUB(NOW(), INTERVAL ${PENDING_DEPOSIT_TTL_HOURS} HOUR)`);
    const deleted = Number(result && result.affectedRows || 0);
    if (deleted) console.log(`🧹 Expired pending deposits cleaned: ${deleted}`);
    return deleted;
  } catch (error) {
    console.warn('Pending deposit cleanup skipped:', error.message);
    return 0;
  }
}

function startPendingDepositCleanup() {
  if (pendingDepositCleanupTimer) return;
  pendingDepositCleanupTimer = setInterval(() => {
    cleanupExpiredPendingDeposits().catch(() => {});
  }, PENDING_DEPOSIT_CLEANUP_INTERVAL_MS);
  if (typeof pendingDepositCleanupTimer.unref === 'function') pendingDepositCleanupTimer.unref();
}

async function listManualPaymentRequests() {
  await cleanupExpiredPendingDeposits();
  return db.query(`SELECT r.*, COALESCE(r.credit_amount, r.amount) AS credit_amount,
            u.email AS user_email, u.full_name AS user_name,
            m.name AS method_name, m.category AS method_category, m.account_number AS method_account_number, m.account_name AS method_account_name, m.rate AS method_rate, m.logo_data_url AS method_logo_data_url, m.payment_image_data_url AS method_payment_image_data_url
     FROM manual_payment_requests r
     JOIN users u ON u.id = r.user_id
     LEFT JOIN manual_payment_methods m ON m.id = r.method_id
     ORDER BY FIELD(r.status, 'pending', 'approved', 'rejected'), r.id DESC
     LIMIT 200`);
}

async function listManualPaymentMethods() {
  return db.query(`SELECT id, code, name, category, account_number, account_name, min_amount, rate, instructions, logo_data_url, payment_image_data_url, status, sort_order, created_at, updated_at
     FROM manual_payment_methods
     ORDER BY sort_order ASC, id ASC`);
}


function cleanPaymentImageData(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const lower = raw.slice(0, 40).toLowerCase();
  const okPrefix = lower.startsWith('data:image/png;base64,') || lower.startsWith('data:image/jpeg;base64,') || lower.startsWith('data:image/jpg;base64,') || lower.startsWith('data:image/webp;base64,') || lower.startsWith('data:image/gif;base64,');
  if (!okPrefix) {
    throw new Error('Format gambar harus PNG, JPG, WEBP, atau GIF.');
  }
  if (raw.length > 2500000) {
    throw new Error('Ukuran gambar terlalu besar. Maksimal sekitar 1.8MB per gambar.');
  }
  return raw.split('\r').join('').split('\n').join('');
}
function cleanPaymentMethodBody(body) {
  return {
    code: String(body.code || body.name || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80),
    name: String(body.name || '').trim().slice(0, 120),
    category: String(body.category || 'manual').trim().toLowerCase().slice(0, 40) || 'manual',
    account_number: String(body.account_number || body.accountNumber || '').trim().slice(0, 190) || null,
    account_name: String(body.account_name || body.accountName || '').trim().slice(0, 190) || null,
    min_amount: Number(body.min_amount || body.minAmount || 10000),
    rate: Number(body.rate || 1),
    instructions: String(body.instructions || '').trim().slice(0, 4000) || null,
    status: String(body.status || 'active').trim().toLowerCase() === 'disabled' ? 'disabled' : 'active',
    sort_order: parseInt(body.sort_order || body.sortOrder || 100, 10) || 100,
    logo_data_url: cleanPaymentImageData(body.logo_data_url || body.logoDataUrl || ''),
    payment_image_data_url: cleanPaymentImageData(body.payment_image_data_url || body.paymentImageDataUrl || '')
  };
}


function normalizePublicDomain(value) {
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

function cleanPublicDomainBody(body) {
  const domain = normalizePublicDomain(body.domain);
  const status = String(body.status || 'active').trim().toLowerCase() === 'disabled' ? 'disabled' : 'active';
  const isPrimary = body.is_primary === 1 || body.is_primary === '1' || body.isPrimary === true || body.is_primary === true ? 1 : 0;
  const sortOrder = Number(body.sort_order || body.sortOrder || 100);
  return { domain, status, is_primary: isPrimary, sort_order: Number.isFinite(sortOrder) ? Math.round(sortOrder) : 100 };
}

async function listPublicDomains() {
  const rows = await db.query('SELECT id, domain, status, is_primary, sort_order, created_at, updated_at FROM public_mail_domains ORDER BY is_primary DESC, sort_order ASC, domain ASC');
  for (const row of rows || []) {
    const clean = normalizePublicDomain(row.domain);
    if (clean && clean !== String(row.domain || '').trim().toLowerCase()) {
      db.query('UPDATE public_mail_domains SET domain = ? WHERE id = ?', [clean, row.id]).catch(() => {});
      row.domain = clean;
    } else {
      row.domain = clean || row.domain;
    }
  }
  return rows;
}

async function getStats() {
  const [userRow, suspendedRow, domainRow, planRows, domainStatusRows, pendingDepositRow] = await Promise.all([
    db.queryOne('SELECT COUNT(*) AS total_users FROM users'),
    db.queryOne("SELECT COUNT(*) AS suspended_users FROM users WHERE status = 'suspended'"),
    db.queryOne('SELECT COUNT(*) AS total_domains FROM user_domains'),
    db.query(`SELECT p.code, COUNT(u.id) AS total FROM plans p LEFT JOIN users u ON u.plan_id = p.id GROUP BY p.id ORDER BY p.id ASC`),
    db.query(`SELECT status, COUNT(*) AS total FROM user_domains GROUP BY status ORDER BY status ASC`),
    db.queryOne("SELECT COUNT(*) AS pending_deposits FROM manual_payment_requests WHERE status = 'pending'").catch(() => ({ pending_deposits: 0 }))
  ]);

  const plans = {};
  for (const row of (planRows || [])) plans[row.code] = Number(row.total || 0);
  const domainStatuses = {};
  for (const row of (domainStatusRows || [])) domainStatuses[row.status] = Number(row.total || 0);

  return {
    total_users: Number((userRow && userRow.total_users) || 0),
    total_domains: Number((domainRow && domainRow.total_domains) || 0),
    total_free_users: plans.free || 0,
    total_premium_users: plans.premium || 0,
    total_vip_users: plans.vip || 0,
    premium_users: plans.premium || 0,
    vip_users: plans.vip || 0,
    suspended_users: Number((suspendedRow && suspendedRow.suspended_users) || 0),
    pending_deposits: Number((pendingDepositRow && pendingDepositRow.pending_deposits) || 0),
    domain_statuses: domainStatuses
  };
}

async function listUsers() {
  return db.query(
    `SELECT u.id, u.email, u.username, u.full_name, u.status, u.plan_id,
            p.code AS plan_code, p.name AS plan_name, p.max_custom_domains AS plan_max_custom_domains,
            COALESCE(u.domain_limit_bonus, 0) AS domain_limit_bonus,
            CASE WHEN p.code = 'vip' OR p.max_custom_domains >= 999999 THEN p.max_custom_domains ELSE p.max_custom_domains + COALESCE(u.domain_limit_bonus, 0) END AS max_custom_domains,
            u.last_login_at, u.created_at, u.balance_amount, u.premium_expires_at,
            COUNT(ud.id) AS domain_count
     FROM users u
     JOIN plans p ON p.id = u.plan_id
     LEFT JOIN user_domains ud ON ud.user_id = u.id
     GROUP BY u.id, p.id, p.code, p.name, p.max_custom_domains, u.domain_limit_bonus
     ORDER BY u.id DESC`
  );
}

async function listDomains() {
  return db.query(
    `SELECT ud.id, ud.domain, ud.status, ud.dns_provider, ud.connected_at, ud.created_at,
            u.id AS user_id, u.email AS user_email, u.full_name AS user_name,
            p.code AS plan_code, p.name AS plan_name
     FROM user_domains ud
     JOIN users u ON u.id = ud.user_id
     JOIN plans p ON p.id = u.plan_id
     ORDER BY ud.id DESC`
  );
}

function init(app) {
  ensureManualPaymentAdminSchema()
    .then(() => cleanupExpiredPendingDeposits())
    .catch((error) => console.error('Manual payment schema setup failed:', error.message));
  startPendingDepositCleanup();
  app.post('/api/admin/login', async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (email !== String(ADMIN_EMAIL).trim().toLowerCase() || password !== ADMIN_PASSWORD) {
      return res.status(401).json({ ok: false, message: 'Email atau password admin salah' });
    }
    const token = createAdminCookie();
    setAdminCookie(res, token);
    return res.json({ ok: true, admin: { email: ADMIN_EMAIL, role: 'admin' } });
  });

  app.post('/api/admin/logout', (req, res) => {
    clearAdminCookie(res);
    return res.json({ ok: true });
  });

  app.get('/api/admin/me', (req, res) => {
    const cookies = parseCookies(req);
    const payload = verifyAdminCookie(cookies[ADMIN_COOKIE]);
    if (!payload) {
      return res.status(401).json({ ok: false, message: 'Not authenticated' });
    }
    return res.json({ ok: true, admin: { email: ADMIN_EMAIL, role: 'admin' } });
  });

  app.get('/api/public/ads-config', async (_req, res) => {
    try {
      const configData = await readPanelConfig();
      return res.json({ ok: true, ads_config: publicAdsConfig(configData.ads_config) });
    } catch (error) {
      console.error('Public ads config error:', error);
      return res.json({ ok: true, ads_config: publicAdsConfig(DEFAULT_ADS_CONFIG) });
    }
  });

  app.get('/api/public/contact-config', async (_req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    try {
      const configData = await readPanelConfig();
      const supportConfig = publicSupportConfig(configData.support_config);
      return res.json({ ok: true, contact_config: supportConfig, updated_at: Date.now() });
    } catch (error) {
      console.error('Public contact config error:', error);
      return res.json({ ok: true, contact_config: publicSupportConfig(DEFAULT_SUPPORT_CONFIG), updated_at: Date.now() });
    }
  });

  app.get('/api/public/brand-config', async (_req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    try {
      const configData = await readPanelConfig();
      return res.json({ ok: true, brand_config: publicBrandConfig(configData.brand_config), updated_at: Date.now() });
    } catch (error) {
      console.error('Public brand config error:', error);
      return res.json({ ok: true, brand_config: publicBrandConfig(DEFAULT_BRAND_CONFIG), updated_at: Date.now() });
    }
  });

  app.get('/api/admin/stats', requireAdmin, async (_req, res) => {
    try {
      const stats = await getStats();
      return res.json({ ok: true, stats });
    } catch (error) {
      console.error('Admin stats error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil statistik admin' });
    }
  });


  app.get('/api/admin/config', requireAdmin, async (_req, res) => {
    try {
      const configData = await readPanelConfig();
      return res.json({ ok: true, config: configData });
    } catch (error) {
      console.error('Admin config read error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal membaca config panel' });
    }
  });

  app.post('/api/admin/config', requireAdmin, async (req, res) => {
    try {
      const configData = await writePanelConfig(req.body || {});
      return res.json({ ok: true, message: 'Config panel berhasil disimpan.', config: configData });
    } catch (error) {
      console.error('Admin config write error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal menyimpan config panel' });
    }
  });

  app.get('/api/admin/users', requireAdmin, async (_req, res) => {
    try {
      const users = await listUsers();
      return res.json({ ok: true, users });
    } catch (error) {
      console.error('Admin users error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil daftar user' });
    }
  });

  app.get('/api/admin/domains', requireAdmin, async (_req, res) => {
    try {
      const domains = await listDomains();
      return res.json({ ok: true, domains });
    } catch (error) {
      console.error('Admin domains error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil daftar domain' });
    }
  });




  app.get('/api/admin/public-domains', requireAdmin, async (_req, res) => {
    try {
      const domains = await listPublicDomains();
      return res.json({ ok: true, domains });
    } catch (error) {
      console.error('Admin public domains error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil domain publik' });
    }
  });

  app.post('/api/admin/public-domains', requireAdmin, async (req, res) => {
    try {
      const body = cleanPublicDomainBody(req.body || {});
      if (!body.domain || !body.domain.includes('.')) return res.status(400).json({ ok: false, message: 'Domain publik tidak valid.' });
      if (body.is_primary) await db.query('UPDATE public_mail_domains SET is_primary = 0');
      await db.query(`INSERT INTO public_mail_domains (domain, status, is_primary, sort_order)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE status = VALUES(status), is_primary = VALUES(is_primary), sort_order = VALUES(sort_order), updated_at = CURRENT_TIMESTAMP`,
        [body.domain, body.status, body.is_primary, body.sort_order]);
      return res.json({ ok: true, message: 'Domain publik berhasil disimpan.' });
    } catch (error) {
      console.error('Admin create public domain error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal menyimpan domain publik' });
    }
  });

  app.post('/api/admin/public-domains/:id/status', requireAdmin, async (req, res) => {
    try {
      const domainId = parseInt(req.params.id, 10);
      const status = String(req.body.status || '').trim().toLowerCase();
      const setPrimary = req.body.is_primary === 1 || req.body.is_primary === '1' || req.body.isPrimary === true || req.body.is_primary === true;
      if (!domainId) return res.status(400).json({ ok: false, message: 'Domain publik tidak valid.' });
      if (setPrimary) await db.query('UPDATE public_mail_domains SET is_primary = 0');
      const fields = [];
      const values = [];
      if (status === 'active' || status === 'disabled') { fields.push('status = ?'); values.push(status); }
      if (setPrimary) { fields.push('is_primary = 1'); }
      if (!fields.length) return res.status(400).json({ ok: false, message: 'Tidak ada perubahan.' });
      fields.push('updated_at = CURRENT_TIMESTAMP');
      values.push(domainId);
      const result = await db.query('UPDATE public_mail_domains SET ' + fields.join(', ') + ' WHERE id = ?', values);
      if (!result.affectedRows) return res.status(404).json({ ok: false, message: 'Domain publik tidak ditemukan.' });
      return res.json({ ok: true, message: 'Domain publik berhasil diperbarui.' });
    } catch (error) {
      console.error('Admin update public domain error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal memperbarui domain publik' });
    }
  });

  app.delete('/api/admin/public-domains/:id', requireAdmin, async (req, res) => {
    try {
      const domainId = parseInt(req.params.id, 10);
      if (!domainId) return res.status(400).json({ ok: false, message: 'Domain publik tidak valid.' });
      const result = await db.query('DELETE FROM public_mail_domains WHERE id = ?', [domainId]);
      if (!result.affectedRows) return res.status(404).json({ ok: false, message: 'Domain publik tidak ditemukan.' });
      return res.json({ ok: true, message: 'Domain publik berhasil dihapus.' });
    } catch (error) {
      console.error('Admin delete public domain error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal menghapus domain publik' });
    }
  });

  app.get('/api/admin/deposits', requireAdmin, async (_req, res) => {
    try {
      const requests = await listManualPaymentRequests();
      return res.json({ ok: true, requests });
    } catch (error) {
      console.error('Admin deposits error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil deposit manual' });
    }
  });

  app.get('/api/admin/payment-methods', requireAdmin, async (_req, res) => {
    try {
      const methods = await listManualPaymentMethods();
      return res.json({ ok: true, methods });
    } catch (error) {
      console.error('Admin payment methods error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil metode pembayaran' });
    }
  });

  app.post('/api/admin/payment-methods', requireAdmin, async (req, res) => {
    try {
      const body = cleanPaymentMethodBody(req.body || {});
      if (!body.name || !body.code) return res.status(400).json({ ok: false, message: 'Nama metode wajib diisi.' });
      if (!Number.isFinite(body.min_amount) || body.min_amount < 0) return res.status(400).json({ ok: false, message: 'Minimal deposit tidak valid.' });
      if (!Number.isFinite(body.rate) || body.rate <= 0) body.rate = 1;
      await db.query(`INSERT INTO manual_payment_methods
        (code, name, category, account_number, account_name, min_amount, rate, instructions, logo_data_url, payment_image_data_url, status, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE name = VALUES(name), category = VALUES(category), account_number = VALUES(account_number), account_name = VALUES(account_name), min_amount = VALUES(min_amount), rate = VALUES(rate), instructions = VALUES(instructions), logo_data_url = VALUES(logo_data_url), payment_image_data_url = VALUES(payment_image_data_url), status = VALUES(status), sort_order = VALUES(sort_order), updated_at = CURRENT_TIMESTAMP`,
        [body.code, body.name, body.category, body.account_number, body.account_name, body.min_amount, body.rate, body.instructions, body.logo_data_url, body.payment_image_data_url, body.status, body.sort_order]);
      return res.status(201).json({ ok: true, message: 'Metode pembayaran berhasil disimpan.' });
    } catch (error) {
      console.error('Admin create payment method error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal menyimpan metode pembayaran' });
    }
  });

  app.post('/api/admin/payment-methods/:id', requireAdmin, async (req, res) => {
    try {
      const methodId = parseInt(req.params.id, 10);
      const body = cleanPaymentMethodBody(req.body || {});
      if (!methodId) return res.status(400).json({ ok: false, message: 'Metode tidak valid.' });
      if (!body.name || !body.code) return res.status(400).json({ ok: false, message: 'Nama metode wajib diisi.' });
      if (!Number.isFinite(body.min_amount) || body.min_amount < 0) return res.status(400).json({ ok: false, message: 'Minimal deposit tidak valid.' });
      if (!Number.isFinite(body.rate) || body.rate <= 0) body.rate = 1;
      const result = await db.query(`UPDATE manual_payment_methods
        SET code = ?, name = ?, category = ?, account_number = ?, account_name = ?, min_amount = ?, rate = ?, instructions = ?, logo_data_url = ?, payment_image_data_url = ?, status = ?, sort_order = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`, [body.code, body.name, body.category, body.account_number, body.account_name, body.min_amount, body.rate, body.instructions, body.logo_data_url, body.payment_image_data_url, body.status, body.sort_order, methodId]);
      if (!result.affectedRows) return res.status(404).json({ ok: false, message: 'Metode tidak ditemukan.' });
      return res.json({ ok: true, message: 'Metode pembayaran berhasil diperbarui.' });
    } catch (error) {
      console.error('Admin update payment method error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal memperbarui metode pembayaran' });
    }
  });


  app.post('/api/admin/payment-methods/:id/delete', requireAdmin, async (req, res) => {
    try {
      const methodId = parseInt(req.params.id, 10);
      if (!methodId) return res.status(400).json({ ok: false, message: 'Metode tidak valid.' });
      const hardDelete = req.body && (req.body.hard === true || req.body.hard === '1');
      const result = hardDelete
        ? await db.query('DELETE FROM manual_payment_methods WHERE id = ?', [methodId])
        : await db.query("UPDATE manual_payment_methods SET status = 'disabled', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [methodId]);
      if (!result.affectedRows) return res.status(404).json({ ok: false, message: 'Metode tidak ditemukan.' });
      return res.json({ ok: true, message: hardDelete ? 'Metode pembayaran berhasil dihapus.' : 'Metode pembayaran dinonaktifkan.' });
    } catch (error) {
      console.error('Admin delete payment method error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal menghapus metode pembayaran' });
    }
  });

  app.post('/api/admin/deposits/:id/status', requireAdmin, async (req, res) => {
    try {
      const requestId = parseInt(req.params.id, 10);
      const status = String(req.body.status || '').trim().toLowerCase();
      const adminNote = String(req.body.admin_note || req.body.adminNote || '').trim().slice(0, 1000) || null;
      if (!requestId || !new Set(['approved', 'rejected']).has(status)) return res.status(400).json({ ok: false, message: 'Status deposit tidak valid' });
      const request = await db.queryOne('SELECT * FROM manual_payment_requests WHERE id = ? LIMIT 1', [requestId]);
      if (!request) return res.status(404).json({ ok: false, message: 'Deposit tidak ditemukan' });
      if (request.status !== 'pending') return res.status(409).json({ ok: false, message: 'Deposit ini sudah diproses.' });
      await db.query(`UPDATE manual_payment_requests
         SET status = ?, admin_note = ?, approved_at = CASE WHEN ? = 'approved' THEN CURRENT_TIMESTAMP ELSE approved_at END,
             approved_by = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`, [status, adminNote, status, ADMIN_EMAIL, requestId]);
      if (status === 'approved') {
        if (request.purpose === 'premium') {
          const packages = await premiumPackagesFromConfig();
          const pack = packages[request.package_code] || null;
          const months = Number(request.duration_months || (pack && pack.months) || 1);
          const activated = await activatePlanForUser(request.user_id, (pack && pack.plan_code) || 'premium', months, `Manual payment #${requestId} approved: ${request.package_code || 'premium'}`);
          return res.json({ ok: true, message: `Deposit manual disetujui. ${activated.plan.name} aktif sampai ${activated.expiresAt}.` });
        }
        const creditAmount = Number(request.credit_amount || request.amount || 0);
        const sourceType = request.method === 'paypal_deposit' ? 'paypal_deposit' : 'manual_deposit';
        const note = [request.note || null, request.reference ? `Reference: ${request.reference}` : null, request.currency === 'USD' ? `Original PayPal amount: $${Number(request.amount || 0).toLocaleString('en-US')}` : null].filter(Boolean).join('\n') || null;
        await db.query('UPDATE users SET balance_amount = COALESCE(balance_amount, 0) + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [creditAmount, request.user_id]);
        await db.query('INSERT INTO user_balance_logs (user_id, amount, currency, type, source, reference_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)', [request.user_id, creditAmount, 'IDR', sourceType, 'admin_approval', requestId, note]);
      }
      return res.json({ ok: true, message: status === 'approved' ? 'Deposit manual disetujui dan saldo user ditambahkan.' : 'Deposit manual ditolak.' });
    } catch (error) {
      console.error('Admin update deposit error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal memproses deposit manual' });
    }
  });

  app.post('/api/admin/users/:id/balance', requireAdmin, async (req, res) => {
    try {
      const userId = parseInt(req.params.id, 10);
      const amount = Number(req.body.amount || 0);
      const currency = String(req.body.currency || 'IDR').trim().toUpperCase().slice(0, 10) || 'IDR';
      const note = String(req.body.note || '').trim().slice(0, 1000) || 'Admin manual balance adjustment';
      if (!userId || !Number.isFinite(amount) || amount === 0) return res.status(400).json({ ok: false, message: 'User dan nominal wajib valid.' });
      const user = await db.queryOne('SELECT id FROM users WHERE id = ? LIMIT 1', [userId]);
      if (!user) return res.status(404).json({ ok: false, message: 'User tidak ditemukan' });
      await db.query('UPDATE users SET balance_amount = COALESCE(balance_amount, 0) + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [amount, userId]);
      await db.query('INSERT INTO user_balance_logs (user_id, amount, currency, type, source, note) VALUES (?, ?, ?, ?, ?, ?)', [userId, amount, currency, 'admin_balance', 'admin', note]);
      return res.json({ ok: true, message: 'Saldo user berhasil diperbarui.' });
    } catch (error) {
      console.error('Admin balance update error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengubah saldo user' });
    }
  });

  app.post('/api/admin/users/:id/domain-bonus', requireAdmin, async (req, res) => {
    try {
      const userId = parseInt(req.params.id, 10);
      const rawBonus = Number(req.body.domain_limit_bonus ?? req.body.domainLimitBonus ?? req.body.bonus ?? 0);
      const bonus = Math.max(0, Math.min(999999, Math.round(rawBonus)));
      if (!userId || !Number.isFinite(rawBonus)) return res.status(400).json({ ok: false, message: 'User dan bonus domain wajib valid.' });
      const result = await db.query('UPDATE users SET domain_limit_bonus = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [bonus, userId]);
      if (!result.affectedRows) return res.status(404).json({ ok: false, message: 'User tidak ditemukan' });
      return res.json({ ok: true, message: 'Bonus domain permanen user berhasil disimpan.', domain_limit_bonus: bonus });
    } catch (error) {
      console.error('Admin domain bonus update error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengubah bonus domain user' });
    }
  });

  app.post('/api/admin/users/:id/plan', requireAdmin, async (req, res) => {
    try {
      const userId = parseInt(req.params.id, 10);
      const planCode = String(req.body.plan || '').trim().toLowerCase();
      if (!userId || !planCode) {
        return res.status(400).json({ ok: false, message: 'User dan plan wajib diisi' });
      }
      const plan = await db.queryOne('SELECT id, code, name, max_custom_domains FROM plans WHERE code = ? AND status = ? LIMIT 1', [planCode, 'active']);
      if (!plan) {
        return res.status(404).json({ ok: false, message: 'Plan tidak ditemukan' });
      }
      const user = await db.queryOne('SELECT id FROM users WHERE id = ? LIMIT 1', [userId]);
      if (!user) {
        return res.status(404).json({ ok: false, message: 'User tidak ditemukan' });
      }
      await db.query('UPDATE users SET plan_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [plan.id, userId]);
      return res.json({ ok: true, message: 'Plan user berhasil diubah' });
    } catch (error) {
      console.error('Admin update plan error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengubah plan user' });
    }
  });

  app.post('/api/admin/users/:id/status', requireAdmin, async (req, res) => {
    try {
      const userId = parseInt(req.params.id, 10);
      const status = String(req.body.status || '').trim();
      const allowed = new Set(['active', 'pending', 'suspended']);
      if (!userId || !allowed.has(status)) {
        return res.status(400).json({ ok: false, message: 'Status user tidak valid' });
      }
      const result = await db.query('UPDATE users SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, userId]);
      if (!result.affectedRows) {
        return res.status(404).json({ ok: false, message: 'User tidak ditemukan' });
      }
      return res.json({ ok: true, message: 'Status user berhasil diubah' });
    } catch (error) {
      console.error('Admin update user status error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengubah status user' });
    }
  });

  app.post('/api/admin/domains/:id/status', requireAdmin, async (req, res) => {
    try {
      const domainId = parseInt(req.params.id, 10);
      const status = String(req.body.status || '').trim();
      const allowed = new Set(['pending_dns', 'verifying', 'active', 'failed', 'disabled']);
      if (!domainId || !allowed.has(status)) {
        return res.status(400).json({ ok: false, message: 'Status domain tidak valid' });
      }
      const result = await db.query(
        'UPDATE user_domains SET status = ?, connected_at = CASE WHEN ? = \'active\' THEN CURRENT_TIMESTAMP ELSE connected_at END, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [status, status, domainId]
      );
      if (!result.affectedRows) {
        return res.status(404).json({ ok: false, message: 'Domain tidak ditemukan' });
      }
      return res.json({ ok: true, message: 'Status domain berhasil diubah' });
    } catch (error) {
      console.error('Admin update domain status error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengubah status domain' });
    }
  });
}

module.exports = {
  init,
  requireAdmin,
  verifyAdminCookie,
  parseCookies
};
