const express = require('express');
const path = require('path');
const config = require('./config');
const renderHomepage = require('./views/homepage');
const { renderLegalPage } = require('./views/legalPages');
const {
  renderLoginPage,
  renderRegisterPage,
  renderDomainGuidePage,
  renderDomainsPage,
  renderDepositPage,
  renderPremiumPage,
  renderSettingsPage,
  renderMailboxesPage,
  renderMailboxMessagesPage,
  renderSharedMailboxPage,
  renderUserPortalPage,
  renderUserInboxPage,
  renderAdminLoginPage,
  renderAdminPage,
  renderAdminUsersPage,
  renderAdminDomainsPage,
  renderAdminDepositsPage,
  renderAdminPaymentMethodsPage,
  renderAdminConfigPage,
  renderAdminAdsPage,
  renderTicketsPage,
  renderAdminTicketsPage
} = require('./views/accountPages');

const app = express();
const port = config.ports.main;

app.use('/asset', express.static(path.join(__dirname, 'asset')));
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  const parts = raw.split(';').map((item) => item.trim()).filter(Boolean);
  for (const part of parts) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = decodeURIComponent(part.slice(0, index));
    if (key === name) return decodeURIComponent(part.slice(index + 1));
  }
  return '';
}

function detectLocale(req) {
  const forcedLang = String(req.__mailtempLocaleOverride || '').toLowerCase();
  if (forcedLang === 'en' || forcedLang === 'id') return forcedLang;

  // Priority: manual browser choice, then /en or /id URL/query, then Cloudflare country.
  const cookieLang = String(readCookie(req, 'mailtemp_lang') || '').toLowerCase();
  if (cookieLang === 'en' || cookieLang === 'id') return cookieLang;

  const queryLang = String(req.query.lang || '').toLowerCase();
  if (queryLang === 'en' || queryLang === 'id') return queryLang;

  const country = String(req.headers['cf-ipcountry'] || '').toUpperCase();
  if (country === 'ID') return 'id';

  return 'en';
}

function renderWithLocale(req, renderer) {
  global.__MAILTEMP_RENDER_LANG = detectLocale(req);
  try {
    return renderer();
  } finally {
    delete global.__MAILTEMP_RENDER_LANG;
  }
}


let emailService = null;
let addressService = null;
let totpService = null;
let passwordGeneratorService = null;
let databaseService = null;
let authService = null;
let domainService = null;
let adminService = null;
let supportService = null;
let userMailboxService = null;
let paypalService = null;
let blogService = null;
let vipService = null;

try {
  databaseService = require('./services/databaseService');
  authService = require('./services/authService');
  databaseService.init().then(() => {
    console.log('✓ Database service enabled');
  }).catch((error) => {
    console.error('✗ Failed to initialize database service:', error.message);
  });
  authService.init(app);
  console.log('✓ Auth service enabled');

  try {
    domainService = require('./services/domainService');
    domainService.init(app);
    console.log('✓ Domain service enabled');
  } catch (domainError) {
    console.error('✗ Failed to load domain service:', domainError.message);
  }

  try {
    adminService = require('./services/adminService');
    adminService.init(app);
    console.log('✓ Admin service enabled');
  } catch (adminError) {
    console.error('✗ Failed to load admin service:', adminError.message);
  }


  try {
    paypalService = require('./services/paypalService');
    paypalService.init(app, { requireAuth: authService.requireAuth });
    console.log('✓ PayPal deposit service enabled');
  } catch (paypalError) {
    console.error('✗ Failed to load PayPal deposit service:', paypalError.message);
  }

  try {
    supportService = require('./services/supportService');
    supportService.init(app, { requireAuth: authService.requireAuth, requireAdmin: adminService.requireAdmin });
  } catch (supportError) {
    console.error('✗ Failed to load support service:', supportError.message);
  }

  try {
    vipService = require('./services/vipService');
    vipService.init(app, { requireAuth: authService.requireAuth });
    console.log('✓ VIP service enabled');
  } catch (vipError) {
    console.error('✗ Failed to load VIP service:', vipError.message);
  }

  try {
    blogService = require('./services/blogService');
    blogService.init(app, { requireAdmin: adminService.requireAdmin });
    console.log('✓ Blog service enabled');
  } catch (blogError) {
    console.error('✗ Failed to load blog service:', blogError.message);
  }

  try {
    userMailboxService = require('./services/userMailboxService');
    userMailboxService.init(app, { requireAuth: authService.requireAuth });
    console.log('✓ User mailbox service enabled');
  } catch (mailboxError) {
    console.error('✗ Failed to load user mailbox service:', mailboxError.message);
  }
} catch (error) {
  console.error('✗ Failed to load auth/database services:', error.message);
}

if (config.features.email) {
  try {
    emailService = require('./services/emailService');
    emailService.init(app);
    console.log('✓ Email service enabled');
  } catch (error) {
    console.error('✗ Failed to load email service:', error.message);
  }
}

if (config.features.addressGenerator) {
  try {
    addressService = require('./services/addressService');
    addressService.init(app);
    console.log('✓ Address Generator service enabled');
  } catch (error) {
    console.error('✗ Failed to load address service:', error.message);
  }
}

if (config.features.totp) {
  try {
    totpService = require('./services/totpService');
    totpService.init(app);
    console.log('✓ TOTP service enabled');
  } catch (error) {
    console.error('✗ Failed to load totp service:', error.message);
  }
}

if (config.features.passwordGenerator) {
  try {
    passwordGeneratorService = require('./services/passwordGeneratorService');
    passwordGeneratorService.init(app);
    console.log('✓ Password Generator service enabled');
  } catch (error) {
    console.error('✗ Failed to load password generator service:', error.message);
  }
}

function renderHome(req, res) {
  const publicButtons = [];

  if (config.features.email) {
    publicButtons.push({
      text: 'Temporary Mail',
      url: '#temp-mail',
      desc: 'Buat inbox sementara langsung dari homepage dan baca emailnya di situ juga.'
    });
  }

  if (config.features.addressGenerator) {
    publicButtons.push({
      text: 'Address Generator (UK)',
      url: '/address-generator',
      desc: 'Generate alamat UK untuk kebutuhan form dan simulasi data.'
    });
  }

  if (config.features.totp) {
    publicButtons.push({
      text: '2FA Generator',
      url: '/totp',
      desc: 'Kelola kode autentikasi dua langkah dalam satu tempat.'
    });
  }

  if (config.features.passwordGenerator) {
    publicButtons.push({
      text: 'Password Generator',
      url: '/passwordGenerator',
      desc: 'Buat password acak yang kuat untuk akun dan workflow.'
    });
  }

  const allExternalButtons = {
    alibabaSignUp: {
      text: 'Alibaba Cloud Sign Up',
      url: 'https://account.alibabacloud.com/register/intl_register.htm',
      desc: 'Buka pendaftaran akun cloud resmi.'
    },
    outlookLogin: {
      text: 'Outlook Login',
      url: 'https://login.live.com/login.srf?wa=wsignin1.0&rpsnv=153&ct=1718163578&rver=7.0.6738.0&wp=MBI_SSL&wreply=https%3a%2f%2foutlook.live.com',
      desc: 'Akses email Outlook secara langsung.'
    },
    orderList: {
      text: 'Order List',
      url: 'https://usercenter2-intl.aliyun.com/order/list',
      desc: 'Cek daftar order dan status pembelian.'
    },
    totpExternal: {
      text: 'Bind TOTP',
      url: 'https://account-intl.console.aliyun.com/mfa/url/redirectToMfa.do?actionType=bind&locale=en_US',
      desc: 'Buka halaman pengaitan MFA/TOTP eksternal.'
    },
    ecs: {
      text: 'ECS Console',
      url: 'https://ecs.console.aliyun.com',
      desc: 'Masuk ke console manajemen server ECS.'
    }
  };

  if (config.customLinks) {
    Object.keys(config.customLinks).forEach((key) => {
      allExternalButtons[key] = config.customLinks[key];
    });
  }

  const privateButtons = [];
  const additionalPublicButtons = [];

  Object.keys(allExternalButtons).forEach((key) => {
    const button = allExternalButtons[key];
    const isPrivate = config.private && config.private.privateButtons && config.private.privateButtons[key];
    const isCustomPrivate = button.isPrivate === true;
    if (isPrivate || isCustomPrivate) {
      privateButtons.push(button);
    } else {
      additionalPublicButtons.push(button);
    }
  });

  const totalPublic = publicButtons.length + additionalPublicButtons.length;
  const totalPrivate = privateButtons.length;
  const statusItems = [
    config.features.email ? 'Email aktif' : 'Email nonaktif',
    config.features.addressGenerator ? 'Address generator aktif' : 'Address generator nonaktif',
    config.features.totp ? '2FA aktif' : '2FA nonaktif',
    config.features.passwordGenerator ? 'Password generator aktif' : 'Password generator nonaktif',
    authService ? 'Auth aktif' : 'Auth nonaktif',
    domainService ? 'Domain system aktif' : 'Domain system nonaktif'
  ];

  return res.send(renderHomepage({
    config,
    publicButtons,
    privateButtons,
    additionalPublicButtons,
    totalPublic,
    totalPrivate,
    statusItems,
    lang: detectLocale(req),
    country: String(req.headers['cf-ipcountry'] || '').toUpperCase()
  }));
}

app.post('/api/lang', (req, res) => {
  const lang = String((req.body && req.body.lang) || '').toLowerCase();
  if (lang !== 'en' && lang !== 'id') {
    return res.status(400).json({ ok: false, message: 'Unsupported language' });
  }
  res.setHeader('Set-Cookie', 'mailtemp_lang=' + lang + '; Path=/; Max-Age=31536000; SameSite=Lax');
  return res.json({ ok: true, lang });
});

app.get('/en', (req, res) => {
  req.__mailtempLocaleOverride = 'en';
  req.query.lang = 'en';
  res.setHeader('Set-Cookie', 'mailtemp_lang=en; Path=/; Max-Age=31536000; SameSite=Lax');
  return renderHome(req, res);
});

app.get('/id', (req, res) => {
  req.__mailtempLocaleOverride = 'id';
  req.query.lang = 'id';
  res.setHeader('Set-Cookie', 'mailtemp_lang=id; Path=/; Max-Age=31536000; SameSite=Lax');
  return renderHome(req, res);
});

app.get('/', renderHome);

app.get('/privacy-policy', (req, res) => res.send(renderWithLocale(req, () => renderLegalPage('privacy'))));
app.get('/terms', (req, res) => res.send(renderWithLocale(req, () => renderLegalPage('terms'))));
app.get('/terms-of-service', (req, res) => res.redirect(301, '/terms'));
app.get('/contact', (req, res) => res.send(renderWithLocale(req, () => renderLegalPage('contact'))));
app.get('/about', (req, res) => res.send(renderWithLocale(req, () => renderLegalPage('about'))));

app.get('/register', (req, res) => res.send(renderWithLocale(req, renderRegisterPage)));
app.get('/login', (req, res) => res.send(renderWithLocale(req, renderLoginPage)));
app.get('/app', (_req, res) => res.redirect('/app/domains'));
app.get('/app/domains', (req, res) => res.send(renderWithLocale(req, renderDomainsPage)));
app.get('/app/domain-guide', (req, res) => res.send(renderWithLocale(req, renderDomainGuidePage)));
app.get('/app/deposit', (req, res) => res.send(renderWithLocale(req, renderDepositPage)));
app.get('/app/premium', (req, res) => res.send(renderWithLocale(req, renderPremiumPage)));
app.get('/app/settings', (req, res) => res.send(renderWithLocale(req, renderSettingsPage)));
app.get('/app/mailboxes', (req, res) => res.send(renderWithLocale(req, renderMailboxesPage)));
app.get('/app/mailboxes/:id', (req, res) => res.send(renderWithLocale(req, renderMailboxMessagesPage)));
app.get('/shared-mailbox/:token', (req, res) => res.send(renderWithLocale(req, renderSharedMailboxPage)));

app.get('/u/:username', (req, res) => res.send(renderWithLocale(req, renderUserPortalPage)));
app.get('/u/:username/:emailAddress', (req, res) => res.send(renderWithLocale(req, renderUserInboxPage)));
app.get('/admin/login', (req, res) => res.send(renderWithLocale(req, renderAdminLoginPage)));
app.get('/admin', (req, res) => res.send(renderWithLocale(req, renderAdminPage)));
app.get('/admin/users', (req, res) => res.send(renderWithLocale(req, renderAdminUsersPage)));
app.get('/admin/domains', (req, res) => res.send(renderWithLocale(req, renderAdminDomainsPage)));
app.get('/admin/deposits', (req, res) => res.send(renderWithLocale(req, renderAdminDepositsPage)));
app.get('/admin/payment-methods', (req, res) => res.send(renderWithLocale(req, renderAdminPaymentMethodsPage)));
app.get('/admin/config', (req, res) => res.send(renderWithLocale(req, renderAdminConfigPage)));
app.get('/admin/ads', (req, res) => res.send(renderWithLocale(req, renderAdminAdsPage)));
app.get('/app/tickets', (req, res) => res.send(renderWithLocale(req, renderTicketsPage)));
app.get('/admin/tickets', (req, res) => res.send(renderWithLocale(req, renderAdminTicketsPage)));

app.post('/check-password', (req, res) => {
  const { password } = req.body;
  if (!config.private || !config.private.enablePrivateFeatures) {
    return res.json({ success: false, message: 'Private features disabled' });
  }
  if (password === config.private.password) {
    return res.json({ success: true });
  }
  return res.json({ success: false, message: 'Incorrect password' });
});

app.get('/api/status', (_req, res) => res.redirect('/health'));

app.get('/health', (_req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    services: {
      email: config.features.email ? 'enabled' : 'disabled',
      addressGenerator: config.features.addressGenerator ? 'enabled' : 'disabled',
      totp: config.features.totp ? 'enabled' : 'disabled',
      passwordGenerator: config.features.passwordGenerator ? 'enabled' : 'disabled',
      auth: authService ? 'enabled' : 'disabled',
      domains: domainService ? 'enabled' : 'disabled',
      admin: adminService ? 'enabled' : 'disabled',
      paypalDeposit: paypalService ? 'enabled' : 'disabled',
      support: supportService ? 'enabled' : 'disabled',
      vip: vipService ? 'enabled' : 'disabled',
      blog: blogService ? 'enabled' : 'disabled'
    },
    private: {
      enabled: (config.private && config.private.enablePrivateFeatures) ? 'enabled' : 'disabled'
    },
    memory: {
      used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + ' MB',
      total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024) + ' MB'
    }
  });
});

app.get('/gc', (_req, res) => {
  if (global.gc) {
    global.gc();
    return res.json({ message: 'Garbage collection triggered' });
  }
  return res.json({ message: 'Garbage collection not available. Run Node with manual GC flag.' });
});

process.on('uncaughtException', function(err) {
  if (err && err.code === 'ERR_SSL_NO_SUITABLE_SIGNATURE_ALGORITHM') {
    console.log('Ignored SMTP TLS handshake from incompatible client:', err.remote || 'unknown');
    return;
  }
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

setInterval(() => {
  const memUsage = process.memoryUsage();
  const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
  const heapTotalMB = Math.round(memUsage.heapTotal / 1024 / 1024);
  console.log(`Memory Usage: ${heapUsedMB}MB / ${heapTotalMB}MB`);
  if (heapUsedMB > 800 && global.gc) {
    console.log('High memory usage detected, triggering garbage collection...');
    global.gc();
  }
}, 10 * 60 * 1000);

app.listen(port, () => {
  console.log(`🚀 Zync Hub berjalan di http://localhost:${port}`);
  console.log(`📊 Health check: http://localhost:${port}/health`);
  console.log('💾 Memory monitoring aktif');
  if (config.private && config.private.enablePrivateFeatures) {
    console.log('🔒 Private features enabled');
  }
});

process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully...');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully...');
  process.exit(0);
});
