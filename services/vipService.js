const db = require('./databaseService');

function isVipActive(user) {
  const plan = String((user && user.plan_code) || '').toLowerCase();
  if (plan !== 'vip') return false;
  const exp = user && user.premium_expires_at;
  if (!exp) return true;
  return new Date(exp) > new Date();
}

function mysqlDate(date = new Date()) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function domainLimitLabel(user) {
  if (String((user && user.plan_code) || '').toLowerCase() === 'vip') return 'Unlimited';
  const base = Number((user && user.max_custom_domains) || 0);
  const bonus = Number((user && user.domain_limit_bonus) || 0);
  return String(base + bonus);
}

async function getUser(userId) {
  return db.queryOne(`
    SELECT u.id, u.email, u.username, u.full_name, u.balance_amount, u.premium_expires_at,
           COALESCE(u.domain_limit_bonus, 0) AS domain_limit_bonus,
           p.code AS plan_code, p.name AS plan_name, p.max_custom_domains
    FROM users u
    JOIN plans p ON p.id = u.plan_id
    WHERE u.id = ?
    LIMIT 1
  `, [userId]);
}

async function getStats(userId) {
  const domains = await db.queryOne(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('active','verified') THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN status IN ('pending','pending_dns') THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status IN ('failed','rejected') THEN 1 ELSE 0 END) AS failed
    FROM user_domains
    WHERE user_id = ?
  `, [userId]);
  const mailboxes = await db.queryOne('SELECT COUNT(*) AS total FROM user_mailboxes WHERE user_id = ?', [userId]);
  const activeDomains = await db.query(`
    SELECT id, domain, status, created_at
    FROM user_domains
    WHERE user_id = ? AND status IN ('active','verified')
    ORDER BY id DESC
    LIMIT 20
  `, [userId]).catch(() => []);
  return {
    total_domains: Number((domains && domains.total) || 0),
    active_domains: Number((domains && domains.active) || 0),
    pending_domains: Number((domains && domains.pending) || 0),
    failed_domains: Number((domains && domains.failed) || 0),
    total_mailboxes: Number((mailboxes && mailboxes.total) || 0),
    domains: activeDomains || []
  };
}

async function ensureSupportTables() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS support_tickets (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      subject VARCHAR(190) NOT NULL,
      status ENUM('open','pending','closed') NOT NULL DEFAULT 'open',
      priority ENUM('low','normal','high') NOT NULL DEFAULT 'normal',
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_support_tickets_user_vip (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `).catch(async () => null);

  await db.query(`
    CREATE TABLE IF NOT EXISTS support_ticket_messages (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      ticket_id BIGINT UNSIGNED NOT NULL,
      sender_type ENUM('user','admin') NOT NULL,
      sender_user_id BIGINT UNSIGNED NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_support_ticket_messages_ticket_vip (ticket_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `).catch(async () => null);
}

async function createVipTicket(user, type, message) {
  const labels = {
    add_domain_help: 'VIP Domain: Bantuan tambah/verifikasi domain',
    dns_check: 'VIP Domain: Cek DNS domain custom',
    domain_limit: 'VIP Domain: Request bonus limit domain',
    bulk_domains: 'VIP Domain: Bantuan banyak domain',
    priority_support: 'VIP Priority Support'
  };
  const safeType = labels[type] ? type : 'priority_support';
  const subject = labels[safeType];
  const fullMessage = [
    `Tipe request: ${subject}`,
    `User: ${user.email || user.username || user.id}`,
    `Plan: ${user.plan_name || user.plan_code || '-'}`,
    `Domain limit: ${domainLimitLabel(user)}`,
    '',
    String(message || '').trim()
  ].join('\n').trim();

  const result = await db.query(
    'INSERT INTO support_tickets (user_id, subject, priority, status) VALUES (?, ?, ?, ?)',
    [user.id, subject, 'high', 'open']
  );
  await db.query(
    'INSERT INTO support_ticket_messages (ticket_id, sender_type, sender_user_id, message) VALUES (?, ?, ?, ?)',
    [result.insertId, 'user', user.id, fullMessage]
  );
  return result.insertId;
}

function renderVipLockedPage() {
  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VIP Only - Mailtemp</title><style>
  *{box-sizing:border-box}body{margin:0;font-family:Inter,Public Sans,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:radial-gradient(circle at 20% 10%,rgba(59,130,246,.20),transparent 32%),radial-gradient(circle at 90% 20%,rgba(34,211,238,.22),transparent 28%),#eef6ff;color:#102033}.wrap{min-height:100vh;display:grid;place-items:center;padding:24px}.card{width:min(620px,100%);background:#fff;border:1px solid #dbe7f6;border-radius:30px;padding:34px;box-shadow:0 24px 70px rgba(31,59,96,.12);text-align:center}.badge{display:inline-flex;gap:8px;align-items:center;border-radius:999px;background:#fff7ed;color:#c2410c;padding:8px 14px;font-weight:900}.card h1{font-size:clamp(30px,6vw,52px);line-height:1.05;margin:18px 0 12px}.muted{color:#64748b;line-height:1.7}.actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:22px}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 18px;border-radius:14px;background:linear-gradient(135deg,#3d74ff,#22c7e8);color:#fff;text-decoration:none;font-weight:900;box-shadow:0 14px 30px rgba(61,116,255,.22)}.btn.soft{background:#fff;color:#233044;border:1px solid #dbe7f6;box-shadow:none}</style></head><body><main class="wrap"><section class="card"><span class="badge">👑 VIP Only</span><h1>Fitur ini khusus akun VIP aktif.</h1><p class="muted">VIP Center berisi bantuan custom domain prioritas, request bulk domain, dan workflow domain serius. Upgrade ke VIP dulu untuk membuka halaman ini.</p><div class="actions"><a class="btn" href="/app/premium">Upgrade ke VIP</a><a class="btn soft" href="/app/domains">Kembali ke Dashboard</a></div></section></main></body></html>`;
}

function renderVipPage() {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>VIP Portal Domain - Mailtemp</title>
  <style>
    :root{--bg:#f3f8ff;--card:#fff;--text:#102033;--muted:#667085;--line:#dbe7f6;--blue:#3d74ff;--cyan:#22c7e8;--green:#16a34a;--red:#ef4444;--shadow:0 18px 45px rgba(31,59,96,.08)}
    *{box-sizing:border-box}body{margin:0;font-family:Inter,Public Sans,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:radial-gradient(circle at top right,rgba(34,199,232,.22),transparent 32%),linear-gradient(180deg,#f9fcff,#edf5ff);color:var(--text)}a{text-decoration:none;color:inherit}.wrap{width:min(1160px,calc(100% - 28px));margin:0 auto;padding:22px 0 70px}.top{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:22px}.brand{font-weight:1000;color:#2563eb;font-size:22px;letter-spacing:.02em}.nav{display:flex;gap:10px;flex-wrap:wrap}.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:44px;border:0;border-radius:14px;padding:0 16px;background:linear-gradient(135deg,var(--blue),var(--cyan));color:#fff;font-weight:900;box-shadow:0 12px 28px rgba(61,116,255,.23);cursor:pointer}.btn.soft{background:#fff;color:#233044;border:1px solid var(--line);box-shadow:none}.btn.danger{background:#ef4444;color:#fff}.hero{background:linear-gradient(135deg,#0f172a,#1d4ed8 56%,#06b6d4);color:white;border-radius:28px;padding:min(46px,6vw);box-shadow:0 24px 70px rgba(30,58,138,.22);position:relative;overflow:hidden}.hero:after{content:"PORTAL";position:absolute;right:-28px;bottom:-48px;font-size:116px;font-weight:1000;opacity:.085;letter-spacing:-.06em}.hero h1{font-size:clamp(34px,5vw,62px);line-height:1.04;margin:10px 0}.hero p{font-size:18px;max-width:820px;opacity:.9;line-height:1.68}.pill{display:inline-flex;align-items:center;gap:8px;border-radius:999px;padding:8px 12px;background:rgba(255,255,255,.14);font-weight:900}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:18px}.card{background:#fff;border:1px solid var(--line);border-radius:24px;padding:22px;box-shadow:var(--shadow)}.card h3{margin:0 0 8px;font-size:22px}.muted{color:var(--muted);line-height:1.65}.stat{font-size:34px;font-weight:1000;letter-spacing:-.03em}.notice{margin:16px 0;font-weight:800}.ok{color:var(--green)}.bad{color:var(--red)}label{display:block;font-weight:900;margin:12px 0 7px}input,select,textarea{width:100%;border:1px solid var(--line);border-radius:16px;padding:13px;background:#fbfdff;color:var(--text);font:inherit}textarea{min-height:150px;resize:vertical}.features{display:grid;gap:10px;margin:0;padding:0;list-style:none}.features li{display:flex;gap:10px;align-items:flex-start}.features li:before{content:"✓";display:inline-grid;place-items:center;width:22px;height:22px;border-radius:999px;background:#dcfce7;color:#15803d;font-weight:900;flex:0 0 22px}.steps{counter-reset:s;display:grid;gap:12px;margin-top:12px}.step{display:flex;gap:12px;align-items:flex-start;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fbfdff}.step:before{counter-increment:s;content:counter(s);display:grid;place-items:center;width:30px;height:30px;border-radius:10px;background:#eaf1ff;color:#2563eb;font-weight:1000;flex:0 0 30px}.wide{grid-column:span 2}.domain-list{display:grid;gap:12px;margin-top:12px}.domain-row{border:1px solid var(--line);background:#fbfdff;border-radius:18px;padding:14px}.domain-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.status{font-size:11px;font-weight:1000;border-radius:999px;padding:6px 9px;background:#dcfce7;color:#15803d;text-transform:uppercase}.status.pending_dns,.status.verifying{background:#ffedd5;color:#9a3412}.dns{display:grid;gap:8px;margin-top:10px}.dns-row{display:grid;grid-template-columns:90px minmax(0,1fr);gap:10px;padding:10px;border-radius:12px;background:#fff;border:1px solid var(--line)}.dns-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all;color:#334155}.cta-card{background:linear-gradient(135deg,#eff6ff,#ecfeff);border-color:#bfdbfe}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}@media(max-width:880px){.grid{grid-template-columns:1fr}.wide{grid-column:auto}.top{align-items:flex-start;flex-direction:column}.hero{border-radius:22px}.nav a{flex:1}.hero:after{font-size:74px}.dns-row{grid-template-columns:1fr}}
  </style>
</head>
<body>
  <main class="wrap">
    <header class="top"><a class="brand" href="/app/domains">MAILTEMP</a><nav class="nav"><a class="btn soft" href="/app/domains">Dashboard</a><a class="btn soft" href="/app/premium">Plan</a><a class="btn soft" href="/app/tickets">Ticket</a></nav></header>
    <section class="hero">
      <span class="pill">👑 VIP Portal Domain</span>
      <h1>Custom domain VIP untuk akses portal.</h1>
      <p>Fitur ini bukan domain email. Ini membuat portal temp mail user bisa dibuka lewat domain pribadi, misalnya temp.domainmu.com, bukan hanya /u/username di mailtemp.tech.</p>
    </section>
    <div id="notice" class="notice"></div>
    <section class="grid" id="statusGrid">
      <div class="card"><h3>Status Plan</h3><div class="stat" id="planStat">...</div><p class="muted" id="planSub">Memuat status akun.</p></div>
      <div class="card"><h3>Portal Domain</h3><div class="stat" id="portalDomainStat">...</div><p class="muted">Domain pribadi untuk membuka portal.</p></div>
      <div class="card"><h3>Email Domain</h3><div class="stat" id="emailDomainStat">...</div><p class="muted">Domain email tetap dikelola di Dashboard.</p></div>
    </section>
    <section class="grid">
      <div class="card cta-card wide">
        <h3>Tambah Custom Domain Portal</h3>
        <p class="muted">Masukkan domain/subdomain yang akan dipakai untuk membuka portal. Rekomendasi: gunakan subdomain seperti <strong>temp.domainmu.com</strong> atau <strong>mail.domainmu.com</strong>.</p>
        <form id="portalDomainForm" class="actions"><input id="portalDomainInput" name="domain" placeholder="temp.domainmu.com" required><button class="btn" type="submit">Tambah Portal Domain</button></form>
        <div class="domain-list" id="portalDomainList"><div class="muted">Memuat portal domain...</div></div>
      </div>
      <div class="card">
        <h3>DNS yang dipakai</h3>
        <ul class="features">
          <li>TXT untuk verifikasi kepemilikan domain.</li>
          <li>CNAME ke Mailtemp agar domain membuka portal.</li>
          <li>Di Cloudflare boleh memakai Proxied/orange cloud untuk HTTP/HTTPS.</li>
          <li>Tidak mengubah MX/SMTP/email parser.</li>
        </ul>
      </div>
      <div class="card">
        <h3>Alur portal domain</h3>
        <div class="steps">
          <div class="step"><div><strong>Tambah domain portal</strong><br><span class="muted">Contoh temp.domainmu.com.</span></div></div>
          <div class="step"><div><strong>Pasang TXT + CNAME</strong><br><span class="muted">Ikuti record yang muncul di bawah.</span></div></div>
          <div class="step"><div><strong>Verifikasi</strong><br><span class="muted">Setelah aktif, buka https://domainmu/ untuk masuk ke portal.</span></div></div>
        </div>
      </div>
      <form id="vipForm" class="card wide">
        <h3>Request Bantuan VIP</h3>
        <p class="muted">Form ini membuat ticket high priority untuk setup portal domain, Cloudflare, atau masalah VIP lain.</p>
        <label>Jenis request</label>
        <select id="requestType">
          <option value="portal_domain_help">Bantuan custom domain portal</option>
          <option value="cloudflare_dns_check">Cek DNS Cloudflare portal</option>
          <option value="domain_limit">Request bantuan limit/domain</option>
          <option value="priority_support">Priority support lainnya</option>
        </select>
        <label>Detail kebutuhan</label>
        <textarea id="message" placeholder="Contoh: Saya ingin portal bisa dibuka dari temp.domainku.com. TXT sudah dipasang, tolong cek Cloudflare/CNAME."></textarea>
        <button class="btn" type="submit">Kirim Request VIP</button>
      </form>
    </section>
  </main>
<script>
const $=(id)=>document.getElementById(id);
function esc(s){return String(s||'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));}
function notice(msg,ok=true){$('notice').textContent=msg;$('notice').className='notice '+(ok?'ok':'bad');}
async function api(url,opt){const r=await fetch(url,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},opt||{}));const d=await r.json().catch(()=>({}));if(r.status===401){location.href='/login';throw new Error('Login dulu');}if(r.status===403){location.href='/app/premium';throw new Error(d.message||'VIP only');}if(!r.ok||d.ok===false)throw new Error(d.message||'Request gagal');return d;}
function dnsRows(records){return (records||[]).map(r=>'<div class="dns-row"><strong>'+esc(r.record_type)+'</strong><div><div><span class="muted">Host</span><div class="dns-code">'+esc(r.host||'-')+'</div></div><div style="margin-top:6px"><span class="muted">Value</span><div class="dns-code">'+esc(r.record_value||'-')+'</div></div><p class="muted" style="margin:6px 0 0">'+esc(r.purpose||'')+'</p></div></div>').join('');}
function renderPortalDomains(domains){const box=$('portalDomainList');if(!box)return;if(!domains||!domains.length){box.innerHTML='<div class="muted">Belum ada custom domain portal. Tambahkan domain/subdomain VIP dulu.</div>';return;}box.innerHTML=domains.map(d=>'<article class="domain-row"><div class="domain-head"><div><strong style="word-break:break-word">'+esc(d.domain)+'</strong><p class="muted">Portal URL: '+(d.status==='active'?'<a href="'+esc(d.portal_url)+'" target="_blank" rel="noopener">'+esc(d.portal_url)+'</a>':esc(d.portal_url||'-'))+'</p></div><span class="status '+esc(d.status)+'">'+esc(d.status)+'</span></div><div class="dns">'+dnsRows(d.dns_records||[])+'</div><div class="actions"><button class="btn" type="button" data-portal-verify="'+esc(d.id)+'">Verifikasi</button><button class="btn soft" type="button" data-copy="'+esc((d.dns_records&&d.dns_records[0]&&d.dns_records[0].record_value)||d.verification_token||'')+'">Copy TXT Token</button><button class="btn danger" type="button" data-portal-delete="'+esc(d.id)+'">Hapus</button></div></article>').join('');}
async function load(){const d=await api('/api/vip/status');const p=await api('/api/vip/portal-domains');const user=d.user||{},st=d.stats||{};$('planStat').textContent=(user.plan_name||user.plan_code||'VIP');$('planSub').textContent='VIP aktif. Custom domain portal terbuka.';$('portalDomainStat').textContent=String((p.domains||[]).filter(x=>x.status==='active').length)+' / '+String((p.domains||[]).length);$('emailDomainStat').textContent=String(st.active_domains||0);renderPortalDomains(p.domains||[]);}
$('portalDomainForm').addEventListener('submit',async e=>{e.preventDefault();try{const domain=$('portalDomainInput').value.trim();if(!domain){notice('Domain portal wajib diisi.',false);return;}const d=await api('/api/vip/portal-domains',{method:'POST',body:JSON.stringify({domain,dns_provider:'cloudflare'})});notice(d.message||'Domain portal ditambahkan');$('portalDomainInput').value='';load();}catch(err){notice(err.message,false);}});
document.addEventListener('click',async e=>{const verify=e.target.closest('[data-portal-verify]');const del=e.target.closest('[data-portal-delete]');const copy=e.target.closest('[data-copy]');try{if(copy){await navigator.clipboard.writeText(copy.getAttribute('data-copy')||'');copy.textContent='Copied';setTimeout(()=>copy.textContent='Copy TXT Token',1200);return;}if(verify){const d=await api('/api/vip/portal-domains/'+verify.getAttribute('data-portal-verify')+'/verify',{method:'POST'});notice(d.message||'Verifikasi diproses',!!d.ok);load();return;}if(del&&confirm('Hapus portal domain ini?')){const d=await api('/api/vip/portal-domains/'+del.getAttribute('data-portal-delete'),{method:'DELETE'});notice(d.message||'Domain portal dihapus');load();return;}}catch(err){notice(err.message,false);}});
$('vipForm').addEventListener('submit',async e=>{e.preventDefault();try{const message=$('message').value.trim();if(!message){notice('Detail request wajib diisi.',false);return;}const d=await api('/api/vip/request',{method:'POST',body:JSON.stringify({type:$('requestType').value,message})});notice(d.message||'Request VIP terkirim');$('message').value='';}catch(err){notice(err.message,false);}});
load().catch(err=>notice(err.message,false));
</script>
</body></html>`;
}
function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    full_name: user.full_name,
    plan_code: user.plan_code,
    plan_name: user.plan_name,
    premium_expires_at: user.premium_expires_at,
    domain_limit_bonus: user.domain_limit_bonus,
    max_custom_domains: user.max_custom_domains
  };
}

function init(app, deps = {}) {
  const requireAuth = deps.requireAuth || ((_req, res) => res.status(503).json({ ok: false, message: 'Auth service belum tersedia' }));
  ensureSupportTables().catch((error) => console.warn('VIP support table check skipped:', error.message));

  app.get('/app/vip', requireAuth, async (req, res) => {
    try {
      const user = await getUser(req.authUser.id);
      if (!user) return res.status(404).send('User tidak ditemukan');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      if (!isVipActive(user)) return res.status(403).send(renderVipLockedPage());
      return res.send(renderVipPage());
    } catch (error) {
      console.error('VIP page error:', error);
      return res.status(500).send('Gagal membuka halaman VIP');
    }
  });

  app.get('/api/vip/status', requireAuth, async (req, res) => {
    try {
      const user = await getUser(req.authUser.id);
      if (!user) return res.status(404).json({ ok: false, message: 'User tidak ditemukan' });
      if (!isVipActive(user)) return res.status(403).json({ ok: false, message: 'Fitur ini khusus user VIP aktif' });
      const stats = await getStats(user.id);
      return res.json({
        ok: true,
        vip_active: true,
        domain_limit_label: domainLimitLabel(user),
        user: publicUser(user),
        stats,
        features: {
          no_ads: true,
          custom_domain_focus: true,
          unlimited_domains: true,
          dns_priority_support: true,
          bulk_domain_support: true,
          bonus_domain_limit_request: true
        }
      });
    } catch (error) {
      console.error('VIP status error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil status VIP' });
    }
  });

  app.post('/api/vip/request', requireAuth, async (req, res) => {
    try {
      const user = await getUser(req.authUser.id);
      if (!user) return res.status(404).json({ ok: false, message: 'User tidak ditemukan' });
      if (!isVipActive(user)) return res.status(403).json({ ok: false, message: 'Fitur ini khusus user VIP aktif' });
      const message = String(req.body.message || '').trim();
      const type = String(req.body.type || 'priority_support').trim();
      if (!message) return res.status(400).json({ ok: false, message: 'Detail request wajib diisi' });
      const ticketId = await createVipTicket(user, type, message);
      await db.query('INSERT INTO user_balance_logs (user_id, amount, currency, type, source, note, created_at) VALUES (?, 0, ?, ?, ?, ?, ?)', [
        user.id,
        'IDR',
        'vip_request',
        'vip_domain_center',
        `VIP domain request ticket #${ticketId}`,
        mysqlDate()
      ]).catch(() => null);
      return res.status(201).json({ ok: true, message: `Request domain VIP terkirim sebagai ticket #${ticketId}`, ticket_id: ticketId });
    } catch (error) {
      console.error('VIP request error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengirim request domain VIP' });
    }
  });
}

module.exports = { init };
