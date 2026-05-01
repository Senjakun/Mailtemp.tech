const dns = require('dns').promises;
const db = require('./databaseService');
const authService = require('./authService');
let renderUserPortalPage = null;
try { ({ renderUserPortalPage } = require('../views/accountPages')); } catch (error) { renderUserPortalPage = null; }

const MAIL_MX_HOST = process.env.MAILTEMP_MX_HOST || 'mx.mailtemp.tech';
const VERIFICATION_LABEL = process.env.MAILTEMP_VERIFY_LABEL || '_mailtemp-verify';
const DEFAULT_SPF = process.env.MAILTEMP_DEFAULT_SPF || 'v=spf1 mx a:mx.mailtemp.tech ~all';
const PORTAL_CNAME_TARGET = process.env.MAILTEMP_PORTAL_CNAME_TARGET || process.env.MAILTEMP_APP_HOST || 'mailtemp.tech';
const PORTAL_VERIFY_LABEL = process.env.MAILTEMP_PORTAL_VERIFY_LABEL || '_mailtemp-portal';


function normalizeDomain(input) {
  let value = String(input || '').trim().toLowerCase();
  value = value.replace(/^https?:\/\//, '');
  value = value.replace(/^www\./, '');
  value = value.replace(/\/$/, '');
  value = value.split('/')[0];
  if (value.endsWith('.')) value = value.slice(0, -1);
  return value;
}

function isValidDomain(domain) {
  if (!domain || domain.length > 190) return false;
  const domainRegex = /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/i;
  return domainRegex.test(domain);
}

function createVerificationToken() {
  return `mtv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeDomainRow(row) {
  return {
    id: row.id,
    domain: row.domain,
    status: row.status,
    verification_token: row.verification_token,
    dns_provider: row.dns_provider,
    connected_at: row.connected_at,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function planDomainLimitLabel(max) {
  const n = Number(max || 0);
  return n >= 999999 ? 'unlimited fair usage' : `${n} domain`;
}


async function ensurePlanLimitsForDomains() {
  try {
    try { await db.query('ALTER TABLE users ADD COLUMN domain_limit_bonus INT NOT NULL DEFAULT 0'); } catch (error) { if (error && error.code !== 'ER_DUP_FIELDNAME') throw error; }
    await db.query("UPDATE plans SET name = 'Free', max_custom_domains = 3, status = 'active' WHERE code = 'free' AND (max_custom_domains IS NULL OR max_custom_domains < 3)");
    await db.query("UPDATE plans SET name = 'Premium', max_custom_domains = 100, status = 'active' WHERE code = 'premium' AND (max_custom_domains IS NULL OR max_custom_domains < 100)");
    await db.query("INSERT INTO plans (code, name, max_custom_domains, status) SELECT 'vip', 'VIP / Business', 999999, 'active' WHERE NOT EXISTS (SELECT 1 FROM plans WHERE code = 'vip')");
    await db.query("UPDATE plans SET name = 'VIP / Business', max_custom_domains = 999999, status = 'active' WHERE code = 'vip' AND (max_custom_domains IS NULL OR max_custom_domains < 999999)");
  } catch (error) {
    console.warn('Domain plan limit setup skipped:', error.message);
  }
}

async function getUserPlanUsage(userId) {
  const row = await db.queryOne(
    `SELECT u.id AS user_id, p.id AS plan_id, p.code AS plan_code, p.name AS plan_name,
            p.max_custom_domains AS plan_max_custom_domains,
            COALESCE(u.domain_limit_bonus, 0) AS domain_limit_bonus,
            CASE WHEN p.code = 'vip' OR p.max_custom_domains >= 999999 THEN p.max_custom_domains ELSE p.max_custom_domains + COALESCE(u.domain_limit_bonus, 0) END AS max_custom_domains,
            COUNT(ud.id) AS current_domains
       FROM users u
       JOIN plans p ON p.id = u.plan_id
       LEFT JOIN user_domains ud
         ON ud.user_id = u.id
        AND ud.status IN ('pending_dns', 'verifying', 'active')
      WHERE u.id = ?
      GROUP BY u.id, p.id, p.code, p.name, p.max_custom_domains, u.domain_limit_bonus`,
    [userId]
  );
  return row || null;
}

async function getDomainByIdForUser(domainId, userId) {
  return db.queryOne(
    'SELECT * FROM user_domains WHERE id = ? AND user_id = ? LIMIT 1',
    [domainId, userId]
  );
}

async function getDomainRecords(userDomainId) {
  return db.query(
    'SELECT id, record_type, host, record_value, priority, ttl, is_required, created_at, updated_at FROM domain_dns_records WHERE user_domain_id = ? ORDER BY id ASC',
    [userDomainId]
  );
}

async function buildDomainPayload(domainRow) {
  const records = await getDomainRecords(domainRow.id);
  return {
    ...sanitizeDomainRow(domainRow),
    dns_records: records
  };
}

async function createDefaultDnsRecords(userDomainId, domain, verificationToken) {
  const rows = [
    [userDomainId, 'MX', '@', MAIL_MX_HOST, 10, 300, 1],
    [userDomainId, 'TXT', VERIFICATION_LABEL, verificationToken, null, 300, 1],
    [userDomainId, 'TXT', '@', DEFAULT_SPF, null, 300, 0]
  ];

  for (const row of rows) {
    await db.query(
      `INSERT INTO domain_dns_records
       (user_domain_id, record_type, host, record_value, priority, ttl, is_required)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      row
    );
  }
}

async function verifyDomain(domainRow) {
  const verificationHost = `${VERIFICATION_LABEL}.${domainRow.domain}`;
  const expectedMx = MAIL_MX_HOST.toLowerCase().replace(/\.$/, '');
  const checks = {
    mx: { ok: false, found: [] },
    verification_txt: { ok: false, found: [] }
  };

  try {
    const mxRecords = await dns.resolveMx(domainRow.domain);
    checks.mx.found = mxRecords.map((r) => ({ exchange: r.exchange, priority: r.priority }));
    checks.mx.ok = mxRecords.some((r) => String(r.exchange || '').toLowerCase().replace(/\.$/, '') === expectedMx);
  } catch (error) {
    checks.mx.error = error.code || error.message;
  }

  try {
    const txtRecords = await dns.resolveTxt(verificationHost);
    checks.verification_txt.found = txtRecords.map((parts) => parts.join(''));
    checks.verification_txt.ok = checks.verification_txt.found.includes(domainRow.verification_token);
  } catch (error) {
    checks.verification_txt.error = error.code || error.message;
  }

  const allOk = checks.mx.ok && checks.verification_txt.ok;
  await db.query(
    'UPDATE user_domains SET status = ?, connected_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE connected_at END, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [allOk ? 'active' : 'verifying', allOk ? 1 : 0, domainRow.id]
  );

  const fresh = await db.queryOne('SELECT * FROM user_domains WHERE id = ? LIMIT 1', [domainRow.id]);
  return {
    ok: allOk,
    domain: sanitizeDomainRow(fresh),
    checks,
    message: allOk
      ? 'Domain berhasil diverifikasi dan aktif.'
      : 'DNS belum lengkap. Pastikan MX dan TXT verifikasi sudah sesuai.'
  };
}

async function ensurePortalDomainSchema() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS user_portal_domains (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        domain VARCHAR(190) NOT NULL,
        status ENUM('pending_dns','verifying','active','failed') NOT NULL DEFAULT 'pending_dns',
        verification_token VARCHAR(190) NOT NULL,
        dns_provider VARCHAR(60) NULL DEFAULT 'cloudflare',
        connected_at TIMESTAMP NULL DEFAULT NULL,
        last_check_json MEDIUMTEXT NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_user_portal_domain_domain (domain),
        INDEX idx_user_portal_domain_user (user_id),
        INDEX idx_user_portal_domain_status (status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  } catch (error) {
    console.warn('Portal domain schema setup skipped:', error.message);
  }
}

function createPortalVerificationToken() {
  return `mtp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function isVipActive(user) {
  const plan = String((user && user.plan_code) || '').toLowerCase();
  if (plan !== 'vip') return false;
  const exp = user && user.premium_expires_at;
  if (!exp) return true;
  return new Date(exp) > new Date();
}

function portalSlugFromUser(user) {
  let base = String((user && (user.username || user.email || user.full_name)) || 'user').toLowerCase();
  if (base.includes('@')) base = base.split('@')[0];
  base = base.replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return base || 'user';
}

async function getVipUser(userId) {
  return db.queryOne(`
    SELECT u.id, u.email, u.username, u.full_name, u.premium_expires_at,
           p.code AS plan_code, p.name AS plan_name
    FROM users u
    JOIN plans p ON p.id = u.plan_id
    WHERE u.id = ?
    LIMIT 1
  `, [userId]);
}

async function requireVipPortalUser(req, res) {
  const user = await getVipUser(req.authUser.id);
  if (!user) {
    res.status(404).json({ ok: false, message: 'User tidak ditemukan' });
    return null;
  }
  if (!isVipActive(user)) {
    res.status(403).json({
      ok: false,
      message: 'Custom domain portal hanya untuk user VIP aktif. Upgrade VIP dulu untuk memakai domain pribadi sebagai alamat portal.'
    });
    return null;
  }
  return user;
}

function buildPortalDnsRecords(domain, token) {
  return [
    {
      record_type: 'TXT',
      host: `${PORTAL_VERIFY_LABEL}.${domain}`,
      record_value: token,
      priority: null,
      ttl: 300,
      is_required: true,
      purpose: 'Verifikasi kepemilikan domain portal'
    },
    {
      record_type: 'CNAME',
      host: domain,
      record_value: PORTAL_CNAME_TARGET,
      priority: null,
      ttl: 300,
      is_required: false,
      purpose: 'Arahkan domain/subdomain portal ke Mailtemp. Di Cloudflare boleh Proxied/orange cloud.'
    }
  ];
}

function sanitizePortalDomainRow(row) {
  const domain = row && row.domain;
  const token = row && row.verification_token;
  return {
    id: row.id,
    domain,
    status: row.status,
    verification_token: token,
    dns_provider: row.dns_provider,
    connected_at: row.connected_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    portal_url: domain ? `https://${domain}/` : '',
    dns_records: buildPortalDnsRecords(domain, token)
  };
}

async function getPortalDomainByIdForUser(domainId, userId) {
  return db.queryOne('SELECT * FROM user_portal_domains WHERE id = ? AND user_id = ? LIMIT 1', [domainId, userId]);
}

async function getActivePortalDomainByHost(host) {
  const domain = normalizeHost(host);
  if (!domain || isCoreAppHost(domain)) return null;
  const row = await db.queryOne(`
    SELECT pd.*, u.username, u.email, u.full_name, u.premium_expires_at, p.code AS plan_code
    FROM user_portal_domains pd
    JOIN users u ON u.id = pd.user_id
    JOIN plans p ON p.id = u.plan_id
    WHERE pd.domain = ? AND pd.status = 'active'
    LIMIT 1
  `, [domain]);
  if (!row || !isVipActive(row)) return null;
  return row;
}

async function verifyPortalDomain(domainRow) {
  const verificationHost = `${PORTAL_VERIFY_LABEL}.${domainRow.domain}`;
  const checks = {
    verification_txt: { ok: false, found: [] },
    cname: { ok: false, found: [], advisory: true }
  };

  try {
    const txtRecords = await dns.resolveTxt(verificationHost);
    checks.verification_txt.found = txtRecords.map((parts) => parts.join(''));
    checks.verification_txt.ok = checks.verification_txt.found.includes(domainRow.verification_token);
  } catch (error) {
    checks.verification_txt.error = error.code || error.message;
  }

  try {
    const cnameRecords = await dns.resolveCname(domainRow.domain);
    checks.cname.found = cnameRecords.map((item) => String(item || '').toLowerCase().replace(/\.$/, ''));
    const expected = String(PORTAL_CNAME_TARGET || '').toLowerCase().replace(/\.$/, '');
    checks.cname.ok = checks.cname.found.some((item) => item === expected || item.endsWith('.' + expected));
  } catch (error) {
    checks.cname.error = error.code || error.message;
  }

  const allOk = checks.verification_txt.ok;
  await db.query(
    'UPDATE user_portal_domains SET status = ?, connected_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE connected_at END, last_check_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [allOk ? 'active' : 'verifying', allOk ? 1 : 0, JSON.stringify(checks), domainRow.id]
  );
  const fresh = await db.queryOne('SELECT * FROM user_portal_domains WHERE id = ? LIMIT 1', [domainRow.id]);
  return {
    ok: allOk,
    domain: sanitizePortalDomainRow(fresh),
    checks,
    message: allOk
      ? 'Domain portal berhasil diverifikasi. Pastikan CNAME/Cloudflare sudah mengarah ke Mailtemp, lalu buka portal lewat domain itu.'
      : 'TXT verifikasi portal belum terbaca. Pastikan record TXT sudah sesuai lalu coba verifikasi lagi.'
  };
}

function init(app) {
  ensurePlanLimitsForDomains().catch((error) => console.warn('Domain plan limit setup failed:', error.message));
  ensurePortalDomainSchema().catch((error) => console.warn('Portal domain schema setup failed:', error.message));
  const requireAuth = authService.requireAuth;

  app.use(async (req, res, next) => {
    try {
      if (!['GET', 'HEAD'].includes(String(req.method || '').toUpperCase())) return next();
      const requestPath = req.path || '/';
      if (requestPath.startsWith('/api') || requestPath.startsWith('/asset') || requestPath.startsWith('/admin') || requestPath.startsWith('/login') || requestPath.startsWith('/register') || requestPath.startsWith('/health') || requestPath.includes('.')) return next();
      const host = normalizeHost(req.headers['x-forwarded-host'] || req.headers.host);
      const portalDomain = await getActivePortalDomainByHost(host);
      if (!portalDomain) return next();
      if (requestPath === '/' || requestPath === '/id' || requestPath === '/en') {
        const slug = portalSlugFromUser(portalDomain);
        if (typeof renderUserPortalPage === 'function') {
          global.__MAILTEMP_PORTAL_USERNAME = slug;
          try {
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            return res.send(renderUserPortalPage());
          } finally {
            delete global.__MAILTEMP_PORTAL_USERNAME;
          }
        }
        return res.redirect(302, '/u/' + encodeURIComponent(slug));
      }
      return next();
    } catch (error) {
      console.error('Portal domain host middleware error:', error.message);
      return next();
    }
  });

  app.get('/api/vip/portal-domains', requireAuth, async (req, res) => {
    try {
      const user = await requireVipPortalUser(req, res);
      if (!user) return;
      const domains = await db.query('SELECT * FROM user_portal_domains WHERE user_id = ? ORDER BY id DESC', [req.authUser.id]);
      return res.json({ ok: true, user: { id: user.id, plan_code: user.plan_code, premium_expires_at: user.premium_expires_at }, cname_target: PORTAL_CNAME_TARGET, verify_label: PORTAL_VERIFY_LABEL, domains: domains.map(sanitizePortalDomainRow) });
    } catch (error) {
      console.error('List portal domains error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil domain portal VIP' });
    }
  });

  app.post('/api/vip/portal-domains', requireAuth, async (req, res) => {
    try {
      const user = await requireVipPortalUser(req, res);
      if (!user) return;
      const domain = normalizeDomain(req.body.domain);
      const dnsProvider = String(req.body.dns_provider || req.body.dnsProvider || 'cloudflare').trim().toLowerCase();
      if (!isValidDomain(domain)) return res.status(400).json({ ok: false, message: 'Format domain portal tidak valid' });
      if (isCoreAppHost(domain)) return res.status(400).json({ ok: false, message: 'Domain utama Mailtemp tidak boleh dipakai sebagai portal user.' });
      const existing = await db.queryOne('SELECT id, user_id FROM user_portal_domains WHERE domain = ? LIMIT 1', [domain]);
      if (existing) {
        if (Number(existing.user_id) === Number(req.authUser.id)) return res.status(409).json({ ok: false, message: 'Domain portal ini sudah ada di akunmu.' });
        return res.status(409).json({ ok: false, message: 'Domain portal ini sudah dipakai user lain.' });
      }
      const token = createPortalVerificationToken();
      const result = await db.query(
        `INSERT INTO user_portal_domains (user_id, domain, status, verification_token, dns_provider)
          VALUES (?, ?, 'pending_dns', ?, ?)`,
        [req.authUser.id, domain, token, dnsProvider || 'cloudflare']
      );
      const created = await db.queryOne('SELECT * FROM user_portal_domains WHERE id = ? LIMIT 1', [result.insertId]);
      return res.status(201).json({ ok: true, message: 'Domain portal VIP ditambahkan. Pasang TXT verifikasi dan CNAME ke Mailtemp, lalu klik Verifikasi.', cname_target: PORTAL_CNAME_TARGET, domain: sanitizePortalDomainRow(created) });
    } catch (error) {
      console.error('Create portal domain error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal menambahkan domain portal VIP' });
    }
  });

  app.post('/api/vip/portal-domains/:id/verify', requireAuth, async (req, res) => {
    try {
      const user = await requireVipPortalUser(req, res);
      if (!user) return;
      const domainRow = await getPortalDomainByIdForUser(req.params.id, req.authUser.id);
      if (!domainRow) return res.status(404).json({ ok: false, message: 'Domain portal tidak ditemukan' });
      const result = await verifyPortalDomain(domainRow);
      return res.status(result.ok ? 200 : 202).json(result);
    } catch (error) {
      console.error('Verify portal domain error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal memverifikasi domain portal VIP' });
    }
  });

  app.delete('/api/vip/portal-domains/:id', requireAuth, async (req, res) => {
    try {
      const user = await requireVipPortalUser(req, res);
      if (!user) return;
      const domainRow = await getPortalDomainByIdForUser(req.params.id, req.authUser.id);
      if (!domainRow) return res.status(404).json({ ok: false, message: 'Domain portal tidak ditemukan' });
      await db.query('DELETE FROM user_portal_domains WHERE id = ? AND user_id = ?', [domainRow.id, req.authUser.id]);
      return res.json({ ok: true, message: 'Domain portal VIP dihapus' });
    } catch (error) {
      console.error('Delete portal domain error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal menghapus domain portal VIP' });
    }
  });

  app.get('/api/domains', requireAuth, async (req, res) => {
    try {
      const usage = await getUserPlanUsage(req.authUser.id);
      const domains = await db.query(
        'SELECT * FROM user_domains WHERE user_id = ? ORDER BY id DESC',
        [req.authUser.id]
      );
      const enriched = [];
      for (const row of domains) {
        enriched.push(await buildDomainPayload(row));
      }
      return res.json({ ok: true, usage, domains: enriched, mx_host: MAIL_MX_HOST });
    } catch (error) {
      console.error('List domains error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil daftar domain' });
    }
  });

  app.post('/api/domains', requireAuth, async (req, res) => {
    try {
      const rawDomain = req.body.domain;
      const dnsProvider = String(req.body.dns_provider || req.body.dnsProvider || 'cloudflare').trim().toLowerCase();
      const domain = normalizeDomain(rawDomain);

      if (!isValidDomain(domain)) {
        return res.status(400).json({ ok: false, message: 'Format domain tidak valid' });
      }

      const usage = await getUserPlanUsage(req.authUser.id);
      if (!usage) {
        return res.status(400).json({ ok: false, message: 'User atau plan tidak ditemukan' });
      }
      if (Number(usage.current_domains) >= Number(usage.max_custom_domains)) {
        return res.status(403).json({
          ok: false,
          message: `Plan ${usage.plan_name} hanya bisa menampung ${planDomainLimitLabel(usage.max_custom_domains)} aktif/pending.`,
          usage
        });
      }

      const existing = await db.queryOne('SELECT id, user_id, domain, status FROM user_domains WHERE domain = ? LIMIT 1', [domain]);
      if (existing) {
        if (existing.user_id === req.authUser.id) {
          return res.status(409).json({ ok: false, message: 'Domain ini sudah ada di akunmu.' });
        }
        return res.status(409).json({ ok: false, message: 'Domain ini sudah dipakai user lain.' });
      }

      const verificationToken = createVerificationToken();
      const result = await db.query(
        `INSERT INTO user_domains (user_id, domain, status, verification_token, dns_provider)
         VALUES (?, ?, 'pending_dns', ?, ?)`,
        [req.authUser.id, domain, verificationToken, dnsProvider || null]
      );

      await createDefaultDnsRecords(result.insertId, domain, verificationToken);
      const created = await db.queryOne('SELECT * FROM user_domains WHERE id = ? LIMIT 1', [result.insertId]);
      const payload = await buildDomainPayload(created);
      const freshUsage = await getUserPlanUsage(req.authUser.id);

      return res.status(201).json({
        ok: true,
        message: 'Domain ditambahkan. Lanjutkan setup DNS lalu verifikasi.',
        usage: freshUsage,
        mx_host: MAIL_MX_HOST,
        verification_host: `${VERIFICATION_LABEL}.${domain}`,
        domain: payload
      });
    } catch (error) {
      console.error('Create domain error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal menambahkan domain' });
    }
  });

  app.get('/api/domains/:id', requireAuth, async (req, res) => {
    try {
      const domainRow = await getDomainByIdForUser(req.params.id, req.authUser.id);
      if (!domainRow) {
        return res.status(404).json({ ok: false, message: 'Domain tidak ditemukan' });
      }
      return res.json({ ok: true, domain: await buildDomainPayload(domainRow), mx_host: MAIL_MX_HOST });
    } catch (error) {
      console.error('Get domain error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil domain' });
    }
  });

  app.post('/api/domains/:id/verify', requireAuth, async (req, res) => {
    try {
      const domainRow = await getDomainByIdForUser(req.params.id, req.authUser.id);
      if (!domainRow) {
        return res.status(404).json({ ok: false, message: 'Domain tidak ditemukan' });
      }
      const result = await verifyDomain(domainRow);
      return res.status(result.ok ? 200 : 202).json(result);
    } catch (error) {
      console.error('Verify domain error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal memverifikasi domain' });
    }
  });

  app.delete('/api/domains/:id', requireAuth, async (req, res) => {
    try {
      const domainRow = await getDomainByIdForUser(req.params.id, req.authUser.id);
      if (!domainRow) {
        return res.status(404).json({ ok: false, message: 'Domain tidak ditemukan' });
      }
      await db.query('DELETE FROM user_domains WHERE id = ? AND user_id = ?', [domainRow.id, req.authUser.id]);
      const usage = await getUserPlanUsage(req.authUser.id);
      return res.json({ ok: true, message: 'Domain berhasil dihapus', usage });
    } catch (error) {
      console.error('Delete domain error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal menghapus domain' });
    }
  });
}

module.exports = {
  init
};
