module.exports = function renderHomepage({
  config,
  publicButtons,
  privateButtons,
  additionalPublicButtons,
  lang = 'id',
  country = ''
}) {
  const loginUrl = (config && (config.loginUrl || (config.account && config.account.loginUrl))) || '/login';
  const dashboardUrl = (config && config.account && config.account.domainsUrl) || '/app/domains';
  const buttonMap = {};
  [...(publicButtons || []), ...(additionalPublicButtons || [])].forEach((item) => { if (item && item.text) buttonMap[item.text.toLowerCase()] = item.url; });
  const addressUrl = buttonMap['address generator (uk)'] || '/address-generator';
  const totpUrl = buttonMap['2fa generator'] || '/totp';
  const passwordUrl = buttonMap['password generator'] || '/passwordGenerator';
  const locale = lang === 'en' ? 'en' : 'id';
  const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  const isEn = locale === 'en';
  const t = (id, en) => isEn ? en : id;
  const uiText = {
    boxLabel: t('Email sementara aktif', 'Active temporary email'),
    createModeLabel: t('Mode pembuatan email', 'Email creation mode'),
    randomMode: t('Acak', 'Random'),
    customMode: t('Custom', 'Custom'),
    randomHelper: t('Sistem akan membuat nama email otomatis dari domain publik Mailtemp. Cocok untuk kebutuhan cepat.', 'Mailtemp will generate an email name automatically from an active public domain. Ideal for quick use.'),
    customPlaceholder: t('contoh: netflixotp', 'example: netflixotp'),
    makeEmail: t('Buat Email', 'Create Email'),
    choosePublicDomain: t('Pilih domain publik', 'Choose public domain'),
    loading: t('memuat...', 'loading...'),
    searchDomain: t('Cari domain...', 'Search domain...'),
    customHelper: t('Ketik nama email yang kamu inginkan, pilih domain publik Mailtemp, lalu buat alamat aktif.', 'Type the email name you want, choose a Mailtemp public domain, then create an active address.'),
    addressPlaceholder: t('Buat alamat baru untuk mengaktifkan inbox', 'Create a new address to activate the inbox'),
    statusInitial: t('Belum ada alamat aktif. Buat email terlebih dahulu, lalu pesan masuk akan tampil di kotak masuk.', 'No active address yet. Create an email first, then incoming messages will appear in the inbox.'),
    quickNew: t('Buat Email Baru', 'Create New Email'),
    quickCustom: t('Mode Custom', 'Custom Mode'),
    quickInbox: t('Lihat Inbox', 'View Inbox'),
    copyAddress: t('Salin Alamat', 'Copy Address'),
    refresh: t('Refresh', 'Refresh'),
    previewTitle: t('Kotak masuk email aktif', 'Inbox for the active email'),
    previewLead: t('Pesan masuk akan tampil di sini setelah kamu membuat alamat email.', 'Incoming messages appear here after you create an email address.'),
    openActiveEmail: t('Buka alamat aktif', 'Open active address'),
    emailCount: t('email', 'emails'),
    noActiveInbox: t('Belum ada inbox aktif', 'No active inbox yet'),
    activateInbox: t('Buat alamat baru untuk mengaktifkan inbox.', 'Create a new address to activate the inbox.'),
    inboxEmpty: t('Inbox masih kosong', 'Inbox is still empty'),
    emailForPrefix: t('Email untuk', 'Email for'),
    emailForSuffix: t('akan tampil di sini begitu ada pesan masuk.', 'will appear here as soon as a message arrives.'),
    fromPrefix: t('Dari:', 'From:'),
    noSubject: t('(Tanpa subjek)', '(No subject)'),
    justNow: t('Baru saja', 'Just now'),
    copied: t('Alamat email disalin', 'Email address copied'),
    noActiveEmail: t('Belum ada email aktif', 'No active email yet'),
    createFirst: t('Buat alamat email terlebih dahulu.', 'Create an email address first.'),
    activeStatus: t('Alamat aktif:', 'Active address:'),
    activeStatusTail: t('Kotak masuk di bawah akan terisi saat ada pesan masuk.', 'The inbox below will update when new messages arrive.'),
    activeStatusTailRefresh: t('Alamat ini sudah aktif dan siap menerima pesan masuk.', 'This address is active and ready to receive messages.'),
    domainCountSuffix: t('domain aktif', 'active domains'),
    selectedNow: t('Sedang dipilih', 'Selected now'),
    readyCustom: t('Siap dipakai untuk custom email', 'Ready for custom email'),
    selected: t('Terpilih', 'Selected'),
    select: t('Pilih', 'Select'),
    noDomainMatch: t('Tidak ada domain cocok', 'No matching domain'),
    tryAnother: t('Coba kata kunci lain', 'Try another keyword'),
    primary: t('Utama', 'Primary'),
    available: t('Tersedia', 'Available'),
    active: t('Aktif', 'Active'),
    loadDomainsFailed: t('Gagal memuat domain publik', 'Failed to load public domains'),
    createFailed: t('Gagal membuat email baru.', 'Failed to create a new email.'),
    customFailed: t('Gagal membuat email custom.', 'Failed to create custom email.'),
    localRequired: t('Isi nama email terlebih dahulu.', 'Type an email name first.'),
    inboxFailed: t('Gagal memuat inbox.', 'Failed to load inbox.'),
    modalTitle: t('Email siap dipakai', 'Email is ready'),
    modalInfo: t('Alamat email sementara sudah aktif. Pesan masuk akan tampil otomatis di kotak masuk.', 'Your temporary email address is active. Incoming messages will appear automatically in the inbox.'),
    modalCopyClose: t('Copy & Tutup', 'Copy & Close'),
    close: t('Tutup', 'Close'),
    plansEyebrow: t('Gratis vs Premium', 'Free vs Premium'),
    plansTitle: t('Paket sederhana untuk mulai cepat', 'Simple plans to get started quickly'),
    plansLead: t('Email sementara publik bisa langsung dipakai. Akun hanya diperlukan saat kamu ingin mengelola domain sendiri atau memakai fitur premium.', 'Public temporary email is ready instantly. An account is only needed when you want to manage your own domains or use premium features.'),
    freeName: t('Gratis', 'Free'),
    freeBadge: t('Mulai Gratis', 'Start Free'),
    freeDesc: t('Untuk penggunaan personal, testing, dan kebutuhan verifikasi harian.', 'For personal use, testing, and daily verification needs.'),
    freeHighlight: t('Domain milikmu dapat dikelola dari dashboard akun.', 'Manage your own domain from the account dashboard.'),
    freeLi1: t('Temp mail publik untuk OTP, verifikasi, dan testing', 'Public temp mail for OTP, verification, and testing'),
    freeLi2: t('Langsung pakai tanpa pengaturan akun', 'Use instantly without account setup'),
    freeLi3: t('Kelola 3 domain sendiri dari dashboard', 'Manage 3 domains you own from the dashboard'),
    freeLi4: t('Cocok untuk user baru dan kebutuhan personal', 'Suitable for new users and personal needs'),
    premiumBadge: t('Untuk Operasional', 'For Operations'),
    premiumDesc: t('Untuk pengguna aktif yang butuh lebih banyak domain, inbox lebih lega, dan dukungan lebih cepat.', 'For active users who need more domains, a larger inbox, and faster support.'),
    premiumHighlight: t('Mulai Rp20.000/bulan. Bisa dibayar dari saldo akun.', 'Starts at Rp20,000/month. Pay from your account balance.'),
    premiumLi1: t('Temp mail publik tetap bisa dipakai setiap hari', 'Public temp mail remains available for daily use'),
    premiumLi2: t('Kelola hingga 100 domain dalam satu akun', 'Manage up to 100 domains in one account'),
    premiumLi3: t('Limit inbox lebih besar dan retensi pesan lebih lama', 'Larger inbox limits and longer message retention'),
    premiumLi4: t('Portal email untuk domain milikmu', 'Email portal for your own domains'),
    premiumLi5: t('Deposit saldo lewat pembayaran lokal atau PayPal', 'Top up balance with local payments or PayPal'),
    viewPremium: t('Lihat Premium', 'View Premium'),
    publicDomainDesc: t('Domain ini tersedia untuk mode Acak dan Custom.', 'These domains are available for Random and Custom mode.'),
    whyEyebrow: t('Kenapa dipakai', 'Why use it'),
    whyTitle: t('Dari email publik sampai domain milikmu', 'From public email to domains you own'),
    whyLead: t('Mulai dari alamat publik untuk kebutuhan cepat, lalu gunakan akun saat kamu ingin memakai domain sendiri.', 'Start with public addresses for quick needs, then use an account when you want to use your own domain.'),
    feat1Title: t('Mulai tanpa login', 'Start without signing in'),
    feat1Desc: t('Buat email sementara dan baca pesan masuk tanpa membuat akun terlebih dahulu.', 'Create a temporary email and read incoming messages without creating an account first.'),
    feat2Title: t('Mode acak dan custom', 'Random and custom modes'),
    feat2Desc: t('Pilih alamat acak atau gunakan nama email sendiri dengan domain publik Mailtemp.', 'Choose a random address or use your own email name with Mailtemp public domains.'),
    feat3Title: t('Aman untuk inbox utama', 'Safer for your main inbox'),
    feat3Desc: t('Pakai alamat sementara untuk mengurangi spam, email promosi, dan risiko mencampur inbox utama.', 'Use temporary addresses to reduce spam, promotional email, and clutter in your main inbox.'),
    feat4Title: t('Portal temp mail user', 'User temp mail portal'),
    feat4Desc: t('Saat butuh alamat dari domain sendiri, kelola DNS dan portal user dari dashboard.', 'When you need addresses from your own domain, manage DNS and the user portal from the dashboard.'),
    faqTitle: t('Pertanyaan umum', 'Frequently asked questions'),
    faqLead: t('Jawaban singkat sebelum kamu mulai memakai Mailtemp.', 'Short answers before you start using Mailtemp.'),
    faq1Q: t('Apakah harus login?', 'Do I need to sign in?'),
    faq1A: t('Tidak untuk email sementara publik. Kamu bisa langsung membuat alamat tanpa akun. Login hanya diperlukan untuk mengelola domain sendiri, tiket, dan fitur akun.', 'Not for public temporary email. You can create an address without an account. Sign-in is only required to manage your own domains, tickets, and account features.'),
    faq2Q: t('Apa beda Gratis dan Premium?', 'What is the difference between Free and Premium?'),
    faq2A: t('Perbedaannya ada pada pengelolaan domain sendiri. Paket gratis mendapat 3 domain, sedangkan Premium mendapat hingga 100 domain. VIP tersedia untuk unlimited fair usage dan portal domain pribadi by request.', 'The main difference is domain management. Free gets 3 domains, Premium gets up to 100 domains, and VIP is available for fair-usage unlimited domains plus custom portal domain by request.'),
    faq3Q: t('Untuk siapa Premium?', 'Who is Premium for?'),
    faq3A: t('Premium cocok untuk pengguna yang butuh hingga 100 domain, kapasitas lebih besar, dan penggunaan yang lebih aktif. Harga mulai Rp20.000/bulan dan bisa dibayar dari saldo akun. VIP mulai Rp70.000/bulan untuk kebutuhan child temp mail by request.', 'Premium is for users who need up to 100 domains, higher capacity, and heavier usage. Pricing starts at Rp20,000/month and can be paid from account balance. VIP starts at Rp70,000/month for child temp mail needs by request.'),
    faq4Q: t('Berapa lama email sementara aktif?', 'How long does a temporary email stay active?'),
    faq4A: t('Alamat aktif tersimpan di browser selama sesi penggunaan. Kamu bisa membuat alamat baru kapan pun, lalu membaca pesan masuk dari kotak masuk.', 'The active address is stored in your browser during use. You can create a new address anytime and read incoming messages from the inbox.'),
    faq5Q: t('Ada tools lain selain Temp Mail?', 'Are there other tools besides Temp Mail?'),
    faq5A: t('Ya. Address Generator, 2FA (TOTP), dan Password Generator tersedia sebagai tools pendukung di ekosistem mailtemp.tech — cocok untuk workflow keamanan dan privasi yang lebih lengkap.', 'Yes. Address Generator, 2FA (TOTP), and Password Generator are available as supporting tools in the mailtemp.tech ecosystem.'),
    ctaEyebrow: t('Sudah coba belum?', 'Ready to try it?'),
    ctaTitle: t('Mulai dari email sementara publik, lanjutkan dengan akun saat dibutuhkan.', 'Start with public temporary email, then continue with an account when needed.'),
    ctaLead: t('Gunakan domain publik untuk kebutuhan cepat. Saat perlu kontrol lebih, kelola domain sendiri dari akunmu.', 'Use public domains for quick needs. When you need more control, manage your own domains from your account.'),
    ctaCreate: t('Buat Email Sekarang', 'Create Email Now'),
    ctaLogin: t('Punya akun? Login', 'Have an account? Sign in'),
    footerText: t('mailtemp.tech — temporary email untuk OTP, verifikasi, testing, dan workflow privasi yang lebih rapi.', 'mailtemp.tech — temporary email for OTP, verification, testing, and cleaner privacy workflows.'),
    toolsEyebrow: t('Tools tambahan', 'Extra tools'),
    toolsTitle: t('Generator ringan untuk kebutuhan harian', 'Lightweight generators for daily use'),
    toolsLead: t('Pakai saat butuh OTP 2FA, data alamat uji, atau password acak. Setiap tools tetap ringan dan siap dipakai.', 'Use these lightweight tools for 2FA OTPs, test addresses, or random passwords.'),
    toolTempTitle: t('Temp Mail', 'Temp Mail'),
    toolTempDesc: t('Buat email publik langsung dari halaman ini.', 'Create a public email directly from this page.'),
    toolAddressTitle: t('Address Generator', 'Address Generator'),
    toolAddressDesc: t('Buat data alamat acak untuk testing form.', 'Generate random address data for form testing.'),
    toolTotpTitle: t('2FA / TOTP', '2FA / TOTP'),
    toolTotpDesc: t('Buka kode autentikator dari secret TOTP.', 'Open authenticator codes from a TOTP secret.'),
    toolPasswordTitle: t('Password Generator', 'Password Generator'),
    toolPasswordDesc: t('Buat password acak yang kuat dan cepat.', 'Create strong random passwords quickly.'),
  };
  const pageTitle = isEn ? 'mailtemp.tech — Temporary Email for OTP & Verification' : 'mailtemp.tech — Temporary Email untuk OTP & Verifikasi';
  const pageDescription = isEn ? 'Create instant temporary email for OTP, account verification, and testing. Use free public domains instantly, or manage your own domain later from the dashboard.' : 'Buat email sementara instan untuk OTP, verifikasi akun, dan testing. Gunakan domain publik secara langsung, atau kelola domain milikmu nanti dari dashboard.';
  const navHome = isEn ? 'Home' : 'Beranda';
  const navAddress = isEn ? 'UK Address' : 'Alamat UK';
  const navStatus = isEn ? 'Status' : 'Status';
  const navBlog = isEn ? 'Blog' : 'Blog';
  const loginText = isEn ? 'Sign in' : 'Masuk';
  const createText = isEn ? 'Create Email' : 'Buat Email';
  const heroEyebrow = isEn ? 'Temporary Email' : 'Email Sementara';
  const heroTitle = isEn
    ? 'Instant temporary email for OTP.'
    : 'Email sementara instan untuk OTP.';
  const heroLead = isEn
    ? 'Create a disposable email address in seconds. Choose a random address or use your own name, then read incoming messages on this page.'
    : 'Buat alamat sekali pakai dalam hitungan detik. Pilih acak atau pakai nama sendiri, lalu baca pesan masuk di halaman ini.';
  const chipNoSignup = isEn ? 'No signup' : 'Tanpa daftar';
  const chipFastInbox = isEn ? 'Fast inbox' : 'Inbox cepat';
  const chipPublicDomain = isEn ? 'Public domains' : 'Domain publik';
  const chipLocalPart = isEn ? 'Custom name' : 'Nama sendiri';
  const instantText = isEn ? 'Create Instant Email' : 'Buat Email Instan';
  const dashboardText = isEn ? 'Sign in' : 'Masuk Akun';
  const plansText = isEn ? 'View Plans' : 'Lihat Paket';
  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${pageTitle}</title>
<meta name="description" content="${pageDescription}">
<meta name="theme-color" content="#070b18">
<link rel="icon" type="image/svg+xml" href="/asset/brand/logo-icon.svg">
<link rel="shortcut icon" href="/asset/brand/logo-icon.svg">
<link rel="apple-touch-icon" href="/asset/brand/logo-icon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Montserrat:wght@600;700;800;900&family=Public+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
/* ─── TOKENS ─────────────────────────────────────────────────── */
:root {
  --c-bg:       #070b18;
  --c-surface:  #0d1225;
  --c-raised:   #111829;
  --c-border:   rgba(255,255,255,.07);
  --c-border2:  rgba(255,255,255,.12);
  --c-blue:     #3d6ef5;
  --c-blue-h:   #2d5cdf;
  --c-blue-g:   rgba(61,110,245,.28);
  --c-teal:     #00d4a8;
  --c-teal-g:   rgba(0,212,168,.14);
  --c-text:     #f0f4ff;
  --c-muted:    #8a97b8;
  --c-dim:      #5a6880;
  --c-light-bg: #f3f6fc;
  --c-light-card:#ffffff;
  --c-light-bdr:#dce4f0;
  --c-body:     #4a5568;
  --c-ink:      #0f1623;
  --r:          22px;
  --r-sm:       16px;
  --max:        1120px;
  --font:       'Public Sans', ui-sans-serif, system-ui, -apple-system, sans-serif;
  --font-display:'Montserrat', 'Public Sans', ui-sans-serif, system-ui, -apple-system, sans-serif;
  --mono:       'DM Mono', ui-monospace, monospace;
}
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
html { scroll-behavior: smooth; max-width:100%; overflow-x:hidden; }
body {
  font-family: var(--font);
  background: var(--c-bg);
  color: var(--c-text);
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
  max-width: 100%;
  overflow-x: hidden;
}
a { color: inherit; text-decoration: none; }
button { font: inherit; cursor: pointer; border: none; }
img { display: block; max-width: 100%; }

/* ─── LAYOUT ─────────────────────────────────────────────────── */
.wrap { width: min(var(--max), calc(100% - 28px)); margin: 0 auto; }

/* ─── NOISE TEXTURE ──────────────────────────────────────────── */
body::after {
  content: '';
  position: fixed; inset: 0; z-index: 0;
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.04'/%3E%3C/svg%3E");
  pointer-events: none;
  opacity: .5;
}

/* ─── HEADER ─────────────────────────────────────────────────── */
.header {
  position: sticky; top: 0; z-index: 100;
  background: rgba(7,11,24,.82);
  backdrop-filter: blur(18px) saturate(180%);
  border-bottom: 1px solid var(--c-border);
}
.nav {
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px; min-height: 66px;
}
.brand {
  display: flex; align-items: center; gap: 10px; flex-shrink: 0;
}
.brand-mark {
  width: 34px; height: 34px; border-radius: 11px;
  background: rgba(255,255,255,.96);
  display: grid; place-items: center;
  overflow: hidden;
  box-shadow: 0 0 22px rgba(61,110,245,.25), 0 4px 12px rgba(0,0,0,.24);
}
.brand-mark img { width: 100%; height: 100%; object-fit: contain; padding: 3px; }
.brand-name { font-size: 14px; font-weight: 700; color: #edf2ff; letter-spacing: -.02em; }
.brand-sub { font-size: 10px; color: var(--c-dim); letter-spacing: .03em; margin-top: 1px; }
.nav-links {
  display: flex; align-items: center; gap: 2px; flex: 1; justify-content: center;
  overflow-x: auto; white-space: nowrap; scrollbar-width: none;
}
.nav-links::-webkit-scrollbar { display: none; }
.nav-links a {
  font-size: 12px; font-weight: 500; color: var(--c-muted);
  padding: 7px 11px; border-radius: 999px;
  transition: color .15s, background .15s;
}
.nav-links a:hover { color: #fff; background: rgba(255,255,255,.06); }
.nav-end { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.btn-ghost {
  padding: 9px 15px; border-radius: 13px; font-size: 13px; font-weight: 600;
  color: var(--c-text);
  background: rgba(255,255,255,.05);
  border: 1px solid var(--c-border2);
  transition: background .15s;
}
.btn-ghost:hover { background: rgba(255,255,255,.09); }
.btn-primary {
  padding: 9px 16px; border-radius: 13px; font-size: 13px; font-weight: 700;
  color: #fff;
  background: linear-gradient(160deg, #5180ff 0%, #3d6ef5 100%);
  box-shadow: 0 0 22px rgba(61,110,245,.35), 0 6px 16px rgba(0,0,0,.28);
  transition: box-shadow .18s, transform .14s;
}
.btn-primary:hover { box-shadow: 0 0 30px rgba(61,110,245,.5), 0 8px 20px rgba(0,0,0,.32); transform: translateY(-1px); }
.btn-primary:active { transform: translateY(0); }

.lang-switch {
  min-width: 42px; height: 38px; padding: 0 12px; border-radius: 12px;
  color: #dbeafe; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.14);
  font-size: 12px; font-weight: 800; letter-spacing: .04em;
}
.lang-switch:hover { background: rgba(255,255,255,.1); color: #fff; }
@media (max-width: 720px) { .lang-switch { height: 36px; padding: 0 10px; } }


/* ─── HERO ───────────────────────────────────────────────────── */
.hero-wrap {
  padding: 16px 0 0;
  position: relative;
}
.hero-bg-blob {
  position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 0;
}
.hero-bg-blob::before {
  content: '';
  position: absolute; top: -60px; left: 50%; transform: translateX(-50%);
  width: 700px; height: 500px;
  background: radial-gradient(ellipse at 50% 30%, rgba(61,110,245,.18) 0%, rgba(0,212,168,.06) 45%, transparent 70%);
  filter: blur(40px);
}

/* Decorative webp image - subtle background accent */
.hero-img-accent {
  position: absolute; top: 0; right: 0; bottom: 0; width: 50%;
  overflow: hidden; z-index: 0; opacity: 0;
  border-radius: 0 0 0 var(--r);
}
/* We don't load the real webp - just simulate the overlay accent */
.hero-img-accent::after {
  content: '';
  position: absolute; inset: 0;
  background: linear-gradient(to left, rgba(7,11,24,0) 0%, rgba(7,11,24,.95) 100%);
}

.hero-card {
  position: relative; z-index: 6;
  border: 1px solid var(--c-border2);
  border-radius: var(--r);
  overflow: hidden;
  background:
    linear-gradient(115deg,
      rgba(13,18,37,.97) 0%,
      rgba(13,18,37,.92) 42%,
      rgba(13,18,37,.74) 70%,
      rgba(7,11,24,.55) 100%
    ),
    radial-gradient(circle at 75% 20%, rgba(61,110,245,.13) 0%, transparent 40%),
    radial-gradient(circle at 20% 80%, rgba(0,212,168,.06) 0%, transparent 40%);
  /* Simulate hero-1.webp as a subtle background texture accent */
  background-image:
    linear-gradient(115deg,
      rgba(7,11,24,.92) 0%,
      rgba(8,13,28,.82) 42%,
      rgba(13,18,37,.58) 68%,
      rgba(13,18,37,.28) 100%
    ),
    radial-gradient(circle at 80% 15%, rgba(61,110,245,.15) 0%, transparent 35%),
    radial-gradient(circle at 15% 85%, rgba(0,212,168,.07) 0%, transparent 40%),
    url('asset/hero/hero-1.webp');
  background-size: cover;
  background-position: center 40%;
  min-height: 360px;
  padding: 38px 36px 90px;
  box-shadow: 0 24px 64px rgba(0,0,0,.42), inset 0 0 0 1px rgba(255,255,255,.05);
}
.hero-card::before {
  content:''; position:absolute; inset:0; pointer-events:none;
  background: radial-gradient(circle at 74% 26%, rgba(4,8,18,.03), transparent 28%), linear-gradient(180deg, rgba(4,8,18,.02), rgba(4,8,18,.10));
}
.hero-card > * { position:relative; z-index:1; }
.eyebrow {
  display: inline-flex; align-items: center; gap: 7px;
  padding: 7px 13px; border-radius: 999px;
  font-size: 10.5px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase;
  margin-bottom: 20px;
}
.eyebrow-teal {
  color: #a0f7e4;
  background: rgba(0,212,168,.12);
  border: 1px solid rgba(0,212,168,.22);
}
.eyebrow-teal::before {
  content: ''; width: 6px; height: 6px; border-radius: 50%;
  background: var(--c-teal);
  box-shadow: 0 0 10px rgba(0,212,168,.6);
  animation: pulse-dot 2.4s ease-in-out infinite;
}
@keyframes pulse-dot {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: .5; transform: scale(.75); }
}
.eyebrow-blue {
  color: #b0c8ff;
  background: rgba(61,110,245,.12);
  border: 1px solid rgba(61,110,245,.22);
}
.eyebrow-blue::before {
  content: ''; width: 6px; height: 6px; border-radius: 50%;
  background: var(--c-blue);
}
.eyebrow-light {
  color: #1e4fc4;
  background: rgba(61,110,245,.09);
  border: 1px solid rgba(61,110,245,.18);
}
.eyebrow-light::before {
  content: ''; width: 6px; height: 6px; border-radius: 50%;
  background: var(--c-blue);
}

.hero-h1 {
  font-family: var(--font);
  font-size: clamp(2.05rem, 5vw, 3.65rem);
  font-weight: 700;
  letter-spacing: -.035em;
  line-height: 1.04;
  margin-bottom: 18px;
  max-width: 720px;
  color: #f7fbff;
  text-wrap: balance;
  text-shadow: 0 3px 22px rgba(0,0,0,.72);
}
.hero-title-accent {
  display: block;
  width: fit-content;
  max-width: 100%;
  margin-top: 4px;
  padding-bottom: 3px;
  font-weight: 700;
  letter-spacing: -.035em;
  line-height: 1.04;
  background: none;
  -webkit-background-clip: initial;
  background-clip: initial;
  color: #f7fbff;
  text-shadow: none;
}
.hero-title-tail {
  display: block;
  margin-top: 5px;
  color: #f7fbff;
  font-weight: 680;
  letter-spacing: -.035em;
}
.hero-lead {
  font-size: .98rem;
  color: #e1e9ff;
  max-width: 520px;
  text-shadow: 0 2px 16px rgba(0,0,0,.55);
  margin-bottom: 24px;
  line-height: 1.65;
  font-weight: 400;
}
.badge-row { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 28px; }
.chip {
  padding: 8px 13px; border-radius: 999px;
  font-size: 12px; font-weight: 600;
  color: #cdd8f0;
  background: rgba(255,255,255,.055);
  border: 1px solid rgba(255,255,255,.1);
  backdrop-filter: blur(6px);
  letter-spacing: .01em;
}
.hero-actions { display: flex; gap: 12px; flex-wrap: wrap; }
.btn-hero-primary {
  padding: 14px 24px; border-radius: 16px;
  font-size: 14px; font-weight: 700; color: #fff;
  background: linear-gradient(160deg, #5180ff 0%, #3d6ef5 100%);
  box-shadow: 0 0 28px rgba(61,110,245,.4), 0 10px 28px rgba(0,0,0,.32);
  transition: box-shadow .2s, transform .14s;
  letter-spacing: -.01em;
}
.btn-hero-primary:hover { transform: translateY(-2px); box-shadow: 0 0 38px rgba(61,110,245,.55), 0 14px 32px rgba(0,0,0,.36); }
.btn-hero-secondary {
  padding: 14px 22px; border-radius: 16px;
  font-size: 14px; font-weight: 600;
  color: #dde8ff;
  background: rgba(255,255,255,.06);
  border: 1px solid rgba(255,255,255,.12);
  transition: background .15s;
}
.btn-hero-secondary:hover { background: rgba(255,255,255,.1); }

/* ─── TEMP MAIL BOX ──────────────────────────────────────────── */
.mail-box {
  position: relative; z-index: 7;
  margin-top: -42px;
  border: 1px solid var(--c-border2);
  border-radius: var(--r);
  background: linear-gradient(180deg, rgba(18,27,49,.98) 0%, rgba(11,18,34,.99) 100%);
  padding: 24px;
  box-shadow: 0 28px 64px rgba(0,0,0,.52), 0 0 0 1px rgba(255,255,255,.075) inset, 0 0 0 8px rgba(8,13,28,.24);
}
.box-label {
  font-size: 10px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase;
  color: #a9b8d8; margin-bottom: 12px; display: block;
}
.address-row {
  display: grid; grid-template-columns: 1fr 62px; gap: 10px; margin-bottom: 12px;
}
.address-field {
  display: flex; align-items: center; padding: 0 16px;
  min-height: 58px; border-radius: var(--r-sm);
  background: linear-gradient(180deg, #202c4f 0%, #17213d 100%);
  border: 1px solid rgba(255,255,255,.15);
  font-size: 14px; font-weight: 600; color: #e4ecff;
  font-family: var(--mono);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  user-select: all;
}
.address-field.placeholder { color: var(--c-dim); font-family: var(--font); font-weight: 400; font-size: 13px; }
.copy-btn {
  min-height: 58px; border-radius: var(--r-sm);
  background: linear-gradient(180deg, #1e2d50 0%, #172342 100%);
  border: 1px solid rgba(61,110,245,.2);
  color: #8aafff; font-size: 20px;
  transition: background .15s, color .15s;
}
.copy-btn:hover { background: rgba(61,110,245,.2); color: #c0d4ff; }
.status-line {
  font-size: 13px; color: #aab8d7; margin-bottom: 14px; line-height: 1.5;
}
.status-line strong { color: var(--c-text); }
.quick-grid {
  display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px;
}
.quick-btn {
  min-height: 46px; border-radius: var(--r-sm);
  font-size: 12.5px; font-weight: 700;
  background: linear-gradient(180deg, #18233d 0%, #131d33 100%);
  border: 1px solid rgba(255,255,255,.07);
  color: #c8d6f4;
  transition: background .15s, border-color .15s;
}
.quick-btn:hover { background: rgba(255,255,255,.07); border-color: rgba(255,255,255,.12); }
.quick-btn.accent {
  border-color: rgba(61,110,245,.24);
  color: #aac4ff;
  background: linear-gradient(180deg, #1a2744 0%, #141f38 100%);
}
.quick-btn.accent:hover { border-color: rgba(61,110,245,.38); }

/* ─── SECTION DARK ───────────────────────────────────────────── */
.section { padding: 20px 0 0; }
.panel-dark {
  border: 1px solid var(--c-border);
  border-radius: var(--r);
  background: linear-gradient(180deg, rgba(20,31,55,.98) 0%, rgba(13,22,41,.99) 100%);
  padding: 24px;
  box-shadow: 0 20px 56px rgba(0,0,0,.36), 0 0 0 1px rgba(255,255,255,.045) inset;
}
.section-head {
  display: flex; justify-content: space-between; align-items: flex-end; gap: 14px;
  margin-bottom: 18px;
}
.section-head h2 {
  font-size: clamp(1.42rem, 2.8vw, 1.85rem);
  font-weight: 700; letter-spacing: -.04em; margin-bottom: 6px;
  color: #f0f4ff;
}
.section-head p { font-size: 14px; color: #aab8d7; max-width: 52ch; }
.mini-pill {
  flex-shrink: 0;
  padding: 8px 14px; border-radius: 12px;
  font-size: 12px; font-weight: 700;
  background: rgba(255,255,255,.06);
  border: 1px solid var(--c-border2);
  color: var(--c-muted);
  cursor: pointer; transition: background .15s;
  white-space: nowrap;
}
.mini-pill:hover { background: rgba(255,255,255,.1); color: var(--c-text); }

/* ─── INBOX PREVIEW ──────────────────────────────────────────── */
.inbox-shell {
  border: 1px solid rgba(255,255,255,.07);
  border-radius: 18px;
  overflow: hidden;
  background: linear-gradient(180deg, #213050 0%, #17233d 100%);
}
.inbox-bar {
  padding: 13px 16px;
  border-bottom: 1px solid rgba(255,255,255,.06);
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
}
.inbox-bar-title {
  font-size: 13.5px; font-weight: 700; color: #eaf2ff;
  display: flex; align-items: center; gap: 8px;
}
.inbox-dot {
  width: 7px; height: 7px; border-radius: 50%; background: var(--c-teal);
  box-shadow: 0 0 8px rgba(0,212,168,.5);
  animation: pulse-dot 2s ease-in-out infinite;
}
.inbox-count {
  padding: 4px 9px; border-radius: 8px;
  font-size: 11px; font-weight: 700; color: #9fc5ff;
  background: rgba(61,110,245,.14); border: 1px solid rgba(61,110,245,.18);
}
.inbox-list { padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.inbox-item {
  display: block; width: 100%;
  padding: 13px 15px; border-radius: 14px;
  background: rgba(255,255,255,.07);
  border: 1px solid rgba(255,255,255,.11);
  color: #eef3ff; text-align: left;
  cursor: pointer;
  transition: background .14s, border-color .14s, transform .12s;
}
.inbox-item:hover { background: rgba(255,255,255,.07); border-color: rgba(61,110,245,.18); transform: translateX(2px); }
.inbox-item.unread { border-left: 2px solid var(--c-blue); }
.inbox-item.active { background: rgba(61,110,245,.18); border-color: rgba(61,110,245,.42); box-shadow: inset 0 0 0 1px rgba(61,110,245,.16); }
.inbox-item-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 4px; }
.inbox-sender { font-size: 12.5px; font-weight: 700; color: #d4e2ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.inbox-time { font-size: 11px; color: var(--c-dim); white-space: nowrap; flex-shrink: 0; }
.inbox-subject { font-size: 13px; font-weight: 600; color: #c8d8f4; margin-bottom: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.inbox-snippet { font-size: 12.5px; color: #aebbd8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* email open viewer */
.mail-viewer {
  margin: 0 12px 12px;
  padding: 16px 18px;
  border-radius: 14px;
  background: rgba(8,15,34,.78);
  border: 1px solid rgba(255,255,255,.13);
  display: none;
}
.mail-viewer.show { display: block; animation: slideDown .22s ease; }
@keyframes slideDown { from { opacity:0; transform:translateY(-6px); } to { opacity:1; transform:translateY(0); } }
.mv-from { font-size: 11px; color: var(--c-muted); margin-bottom: 4px; }
.mv-subject { font-size: 15px; font-weight: 700; color: #f0f6ff; margin-bottom: 8px; }
.mv-meta { font-size: 12px; color: var(--c-dim); margin-bottom: 12px; padding-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,.06); }
.mv-body { font-size: 13.5px; color: #c8d5ef; line-height: 1.7; overflow-wrap:anywhere; }
.mv-body pre { margin:0; white-space:pre-wrap; font-family:inherit; color:#dce8ff; }
.mv-html-frame {
  display:block; width:100%; min-height:360px; border:0; border-radius:14px;
  background:#ffffff; overflow:hidden; box-shadow: inset 0 0 0 1px rgba(148,163,184,.18);
}
.mv-empty { color: var(--c-muted); padding: 14px; border-radius: 12px; background: rgba(255,255,255,.05); }
.mv-close { float: right; font-size: 18px; color: var(--c-muted); background: none; padding: 0; margin-left: 8px; }

/* ─── BRIDGE ──────────────────────────────────────────────────── */
.bridge {
  height: 32px;
  background: linear-gradient(180deg, #0c1220 0%, var(--c-light-bg) 100%);
  margin-top: -1px;
  position: relative; z-index: 0;
}

/* ─── LIGHT STAGE ────────────────────────────────────────────── */
.light-stage {
  background: var(--c-light-bg);
  color: var(--c-ink);
  position: relative;
}

/* Subtle webp image accent in light section - used as decorative bg for pricing */
.pricing-section {
  position: relative; overflow: hidden;
}
.pricing-deco {
  position: absolute; right: -60px; top: -40px;
  width: 340px; height: 340px;
  background: url('asset/hero/hero-3.webp') center/cover;
  opacity: .04; border-radius: 50%; pointer-events: none; z-index: 0;
  filter: blur(2px) grayscale(1);
}

.ls-section { padding: 36px 0; }
.ls-head { margin-bottom: 28px; }
.ls-head h2 {
  font-size: clamp(1.46rem, 3vw, 2rem);
  font-weight: 700; letter-spacing: -.04em;
  color: var(--c-ink); margin-bottom: 8px;
}
.ls-head p { font-size: 14.5px; color: var(--c-body); max-width: 55ch; }

/* ─── PRICING ─────────────────────────────────────────────────── */
.pricing-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; position: relative; z-index: 1; }
.plan-card {
  background: var(--c-light-card);
  border: 1px solid var(--c-light-bdr);
  border-radius: 22px;
  padding: 24px;
  display: flex; flex-direction: column; gap: 16px;
  position: relative;
  box-shadow: 0 6px 20px rgba(15,22,42,.05);
  transition: box-shadow .18s, border-color .18s, transform .16s;
  overflow: hidden;
}
.plan-card::before {
  content: ''; position: absolute; top: 0; left: 0; right: 0; height: 2px;
  background: var(--c-light-bdr);
  border-radius: 22px 22px 0 0;
}
.plan-card.featured::before {
  background: linear-gradient(90deg, #5180ff 0%, #00d4a8 100%);
}
.plan-card:hover { transform: translateY(-2px); box-shadow: 0 14px 36px rgba(15,22,42,.09); }
.plan-card.featured {
  border-color: rgba(61,110,245,.26);
  box-shadow: 0 8px 32px rgba(61,110,245,.1), 0 2px 8px rgba(15,22,42,.06);
}
.plan-card.featured:hover { box-shadow: 0 18px 48px rgba(61,110,245,.16), 0 4px 12px rgba(15,22,42,.08); }
.plan-tag-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.plan-name { font-size: 1.22rem; font-weight: 700; letter-spacing: -.03em; color: var(--c-ink); }
.plan-badge {
  padding: 5px 11px; border-radius: 999px;
  font-size: 10.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase;
}
.plan-badge.free { background: #eef2f7; color: #5a6b8a; border: 1px solid rgba(15,22,42,.08); }
.plan-badge.premium { background: rgba(61,110,245,.1); color: #2b53d0; border: 1px solid rgba(61,110,245,.2); }
.plan-desc { font-size: 13.5px; color: var(--c-body); line-height: 1.6; }
.plan-highlight {
  padding: 13px 15px; border-radius: 14px;
  background: #f0f4fb;
  border: 1px solid rgba(61,110,245,.1);
  font-size: 13px; font-weight: 700; color: #1e3a7a;
}
.plan-list {
  list-style: none; display: flex; flex-direction: column; gap: 9px;
}
.plan-list li {
  display: flex; gap: 9px; align-items: flex-start;
  font-size: 13.5px; color: var(--c-body); line-height: 1.5;
}
.plan-list li::before {
  content: '✓'; color: #2b53d0; font-weight: 800;
  flex-shrink: 0; margin-top: 1px;
}
.plan-btn {
  min-height: 48px; border-radius: 14px; font-size: 14px; font-weight: 800;
  width: 100%; transition: all .16s;
}
.plan-btn.outline {
  background: #fff; color: #3d6ef5;
  border: 1.5px solid rgba(61,110,245,.28);
}
.plan-btn.outline:hover { background: rgba(61,110,245,.05); }
.plan-btn.fill {
  background: linear-gradient(160deg, #5180ff 0%, #3d6ef5 100%);
  color: #fff;
  box-shadow: 0 0 24px rgba(61,110,245,.32), 0 8px 20px rgba(0,0,0,.16);
}
.plan-btn.fill:hover { box-shadow: 0 0 34px rgba(61,110,245,.48), 0 10px 24px rgba(0,0,0,.2); }

/* ─── FEATURES ────────────────────────────────────────────────── */
.feat-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; }
.feat-card {
  background: var(--c-light-card);
  border: 1px solid var(--c-light-bdr);
  border-radius: 20px;
  padding: 20px;
  box-shadow: 0 4px 16px rgba(15,22,42,.04);
  transition: transform .16s, box-shadow .18s, border-color .16s;
}
.feat-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 12px 30px rgba(15,22,42,.08);
  border-color: rgba(61,110,245,.16);
}
.feat-icon {
  width: 42px; height: 42px; border-radius: 13px;
  display: grid; place-items: center; font-size: 19px;
  background: #eef2fb;
  border: 1px solid rgba(61,110,245,.1);
  margin-bottom: 14px;
}
.feat-card h3 { font-size: 15px; font-weight: 700; color: var(--c-ink); letter-spacing: -.02em; margin-bottom: 7px; }
.feat-card p { font-size: 13.5px; color: var(--c-body); line-height: 1.6; }

/* ─── TOOLS ───────────────────────────────────────────────────── */
.tools-section { padding-top: 6px; }
.tools-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; }
.tools-card { background:#fff; border:1px solid var(--c-light-bdr); border-radius:18px; padding:16px; min-height:132px; display:flex; flex-direction:column; gap:8px; box-shadow:0 6px 20px rgba(15,22,42,.045); transition:transform .16s, box-shadow .18s, border-color .16s; overflow:hidden; }
.tools-card:hover { transform:translateY(-2px); box-shadow:0 14px 34px rgba(15,22,42,.085); border-color:rgba(61,110,245,.22); }
.tools-icon { width:38px; height:38px; display:grid; place-items:center; border-radius:13px; background:#eef5ff; border:1px solid rgba(61,110,245,.12); font-size:18px; }
.tools-card h3 { font-size:14px; color:var(--c-ink); margin:0; letter-spacing:-.02em; }
.tools-card p { margin:0; color:var(--c-body); font-size:12.5px; line-height:1.55; }
@media (max-width: 920px) { .tools-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@media (max-width: 560px) { .tools-grid { grid-template-columns:1fr; } .tools-card { min-height:0; } }

/* ─── FAQ ─────────────────────────────────────────────────────── */
/* Subtle webp background for FAQ section */
.faq-section {
  position: relative; overflow: hidden;
}
.faq-deco {
  position: absolute; left: -80px; bottom: -60px;
  width: 300px; height: 300px;
  background: url('asset/hero/hero-5.webp') center/cover;
  opacity: .035; border-radius: 50%; pointer-events: none; z-index: 0;
  filter: blur(3px) grayscale(1);
}
.faq-stack { display: flex; flex-direction: column; gap: 8px; position: relative; z-index: 1; }
.faq-item {
  background: var(--c-light-card);
  border: 1px solid var(--c-light-bdr);
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 3px 12px rgba(15,22,42,.04);
  transition: border-color .18s;
}
.faq-item.open { border-color: rgba(61,110,245,.2); }
.faq-q {
  width: 100%; display: flex; align-items: center; justify-content: space-between;
  gap: 12px; padding: 18px 20px;
  background: none; text-align: left;
  font-size: 14.5px; font-weight: 700; color: var(--c-ink);
  letter-spacing: -.01em; cursor: pointer;
  transition: background .14s;
}
.faq-q:hover { background: rgba(61,110,245,.03); }
.faq-icon {
  width: 28px; height: 28px; border-radius: 8px;
  display: grid; place-items: center; flex-shrink: 0;
  background: #eef2f7; color: #5a6b8a; font-size: 14px; font-weight: 700;
  transition: background .18s, transform .3s cubic-bezier(.34,1.56,.64,1), color .18s;
}
.faq-item.open .faq-icon {
  background: rgba(61,110,245,.12); color: #3d6ef5;
  transform: rotate(45deg);
}
.faq-body {
  display: grid; grid-template-rows: 0fr;
  transition: grid-template-rows .32s cubic-bezier(.4,0,.2,1);
}
.faq-item.open .faq-body { grid-template-rows: 1fr; }
.faq-body-inner {
  overflow: hidden;
  font-size: 14px; color: var(--c-body); line-height: 1.7;
  padding: 0 20px;
}
.faq-item.open .faq-body-inner { padding-bottom: 18px; }

/* ─── CTA BOTTOM ──────────────────────────────────────────────── */
.cta-band {
  position: relative; overflow: hidden;
  margin: 0; padding: 40px 0;
}
/* Subtle webp accent for CTA */
.cta-deco {
  position: absolute; right: -100px; top: -50px;
  width: 380px; height: 380px;
  background: url('asset/hero/hero-7.webp') center/cover;
  opacity: .05; border-radius: 50%; pointer-events: none;
  filter: blur(4px) grayscale(1);
}
.cta-card {
  position: relative; z-index: 1;
  background: var(--c-light-card);
  border: 1px solid var(--c-light-bdr);
  border-radius: 24px;
  padding: 32px 36px;
  display: flex; align-items: center; justify-content: space-between; gap: 24px;
  box-shadow: 0 8px 28px rgba(15,22,42,.06);
  overflow: hidden;
}
.cta-card::before {
  content: '';
  position: absolute; top: 0; left: 0; right: 0; height: 3px;
  background: linear-gradient(90deg, #5180ff 0%, #3d6ef5 40%, #00d4a8 100%);
}
.cta-card h2 {
  font-size: clamp(1.3rem, 2.7vw, 1.78rem);
  font-weight: 700; letter-spacing: -.04em;
  color: var(--c-ink); margin-bottom: 8px;
}
.cta-card p { font-size: 14px; color: var(--c-body); max-width: 52ch; }
.cta-btns { display: flex; gap: 10px; flex-shrink: 0; flex-wrap: wrap; }
.cta-primary {
  padding: 13px 22px; border-radius: 15px;
  font-size: 14px; font-weight: 800; color: #fff;
  background: linear-gradient(160deg, #5180ff 0%, #3d6ef5 100%);
  box-shadow: 0 0 24px rgba(61,110,245,.32), 0 8px 22px rgba(0,0,0,.15);
  transition: all .16s;
}
.cta-primary:hover { transform: translateY(-1px); box-shadow: 0 0 34px rgba(61,110,245,.48); }
.cta-secondary {
  padding: 13px 20px; border-radius: 15px;
  font-size: 14px; font-weight: 700;
  color: #3d6ef5;
  background: #fff;
  border: 1.5px solid rgba(61,110,245,.24);
  transition: all .16s;
}
.cta-secondary:hover { background: rgba(61,110,245,.05); }

/* ─── FOOTER ──────────────────────────────────────────────────── */
footer {
  padding: 30px 0 42px;
  background: var(--c-light-bg);
  border-top: 1px solid rgba(15,22,42,.07);
  color: var(--c-body); font-size: 13.5px; text-align: center;
}
.footer-links {
  display: flex; justify-content: center; gap: 12px 18px; flex-wrap: wrap;
  margin-bottom: 12px;
}
.footer-links a {
  white-space: nowrap;
  display: inline-flex; align-items: center; justify-content: center;
  padding: 8px 13px; border-radius: 999px;
  color: #22304a; font-weight: 800;
  background: #fff; border: 1px solid rgba(61,110,245,.18);
  box-shadow: 0 8px 20px rgba(15,22,42,.05);
  transition: color .14s, border-color .14s, transform .14s, box-shadow .14s;
}
.footer-links a:hover { color: var(--c-blue); border-color: rgba(61,110,245,.34); transform: translateY(-1px); box-shadow: 0 10px 24px rgba(61,110,245,.10); }

/* ─── MODAL ───────────────────────────────────────────────────── */
.modal-bg {
  display: none; position: fixed; inset: 0; z-index: 200;
  background: rgba(4,8,18,.72); backdrop-filter: blur(8px);
  padding: 16px;
}
.modal-bg.show { display: grid; place-items: center; }
.modal-box {
  width: min(100%, 420px);
  background: var(--c-light-card);
  border-radius: 22px; padding: 28px;
  box-shadow: 0 28px 72px rgba(0,0,0,.32);
  border: 1px solid rgba(15,22,42,.08);
  animation: modalIn .22s ease;
}
@keyframes modalIn { from { opacity:0; transform:scale(.96) translateY(6px); } to { opacity:1; transform:scale(1) translateY(0); } }
.modal-box h3 { font-size: 1.3rem; font-weight: 800; color: var(--c-ink); margin-bottom: 12px; }
.modal-email {
  font-family: var(--mono);
  font-size: 15px; font-weight: 600; color: #2b53d0;
  background: rgba(61,110,245,.07);
  border: 1px solid rgba(61,110,245,.16);
  border-radius: 12px; padding: 12px 14px; margin-bottom: 14px;
  word-break: break-all; text-align: center;
}
.modal-info { font-size: 13.5px; color: var(--c-body); line-height: 1.6; margin-bottom: 18px; }
.modal-btns { display: flex; gap: 10px; }
.modal-copy-btn {
  flex: 1; min-height: 46px; border-radius: 13px;
  font-size: 14px; font-weight: 800; color: #fff;
  background: linear-gradient(160deg, #5180ff 0%, #3d6ef5 100%);
  box-shadow: 0 0 20px rgba(61,110,245,.3);
  transition: all .14s;
}
.modal-copy-btn:hover { box-shadow: 0 0 30px rgba(61,110,245,.45); }
.modal-close-btn {
  min-height: 46px; padding: 0 18px; border-radius: 13px;
  font-size: 14px; font-weight: 700;
  color: var(--c-ink); background: #f0f3f8;
  border: 1px solid rgba(15,22,42,.1);
}
.toast {
  position: fixed; bottom: 22px; left: 50%; transform: translateX(-50%) translateY(20px);
  z-index: 300; opacity: 0; transition: all .26s cubic-bezier(.34,1.56,.64,1);
  background: #1a2740; color: #cde3ff;
  padding: 11px 20px; border-radius: 999px;
  font-size: 13px; font-weight: 700;
  border: 1px solid rgba(61,110,245,.28);
  box-shadow: 0 12px 32px rgba(0,0,0,.4);
  white-space: nowrap;
}
.toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
.homepage-ad-slot{display:none;margin:14px auto 0;padding:0;border:0;border-radius:16px;background:transparent;overflow:hidden;text-align:center;max-width:100%;min-height:0;max-height:0;opacity:0;transition:max-height .18s ease,opacity .18s ease}
.homepage-ad-slot.active{display:block;max-height:150px;opacity:1}
.homepage-ad-slot iframe,.homepage-ad-slot img{max-width:100%!important;height:auto!important}
.homepage-ad-slot iframe{max-height:150px!important}
.homepage-ad-slot:empty{display:none!important}
.homepage-ad-inner{display:block;max-width:100%;max-height:150px;overflow:hidden;border:1px solid rgba(148,163,184,.26);border-radius:16px;background:rgba(255,255,255,.88);padding:8px;box-shadow:0 10px 24px rgba(15,23,42,.08)}
.homepage-ad-label{display:block;margin-bottom:6px;color:#94a3b8;font-size:10px;font-weight:800;letter-spacing:.10em;text-transform:uppercase}
@media (max-width:640px){.homepage-ad-slot.active{max-height:118px;margin-top:10px}.homepage-ad-slot iframe{max-height:112px!important}.homepage-ad-inner{max-height:118px;padding:6px;border-radius:12px}.homepage-ad-label{display:none}}

/* ─── RESPONSIVE ─────────────────────────────────────────────── */
@media (max-width: 1024px) { .nav-links { display: none; } }
@media (max-width: 860px) {
  .header { background: rgba(7,11,24,.94); }
  .pricing-grid, .feat-grid { grid-template-columns: 1fr !important; }
  .quick-grid { grid-template-columns: 1fr !important; }
  .plan-card, .domain-strip, .panel-dark, .mail-box { min-width: 0; width: 100%; }
  .domain-strip { display: grid; grid-template-columns: 1fr; }
  .domain-chips { min-width: 0; }
  .section-head .mini-pill { width: 100%; }
  .inbox-shell, .inbox-item, .address-field { min-width: 0; }
  .nav {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
    padding: 9px 0;
    min-height: 58px;
    align-items: center;
  }
  .brand { min-width: 0; }
  .brand-mark { width: 31px; height: 31px; border-radius: 10px; font-size: 13px; }
  .brand-name { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .brand-sub { display: none; }
  .nav-links { display: none; }
  .nav-end { gap: 6px; justify-content: flex-end; min-width: 0; }
  .nav-end .btn-primary { max-width: 128px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .btn-ghost, .btn-primary, .lang-switch { height: 36px; border-radius: 12px; }
  .btn-ghost { padding: 0 12px; font-size: 12px; }
  .btn-primary { padding: 0 13px; font-size: 12px; white-space: nowrap; }
  .lang-switch { min-width: 38px; padding: 0 9px; }
}
@media (max-width: 480px) {
  .wrap { width: min(var(--max), calc(100% - 20px)); }
  .hero-card, .mail-box, .panel-dark, .cta-card, .plan-card, .feat-card, .tools-card { max-width:100%; }
  .btn-ghost { display: none; }
  .btn-primary { padding: 0 12px; font-size: 11.5px; }
  .nav-end .btn-primary { max-width: 104px; }
  .hero-wrap { padding-top: 12px; }
}
@media (max-width: 640px) {
  body { background: var(--c-bg); }
  .hero-card { padding: 24px 18px 72px; min-height: 0; border-radius: 18px; background-position:center top; }
  .hero-h1 { font-size: clamp(1.78rem, 7.6vw, 2.28rem); line-height: 1.08; letter-spacing: -.035em; margin-bottom: 14px; }
  .hero-title-accent { margin-top: 3px; letter-spacing: -.035em; }
  .hero-title-tail { margin-top: 5px; }
  .hero-lead { font-size: .9rem; margin-bottom: 16px; line-height: 1.56; }
  .hero-actions { flex-direction: column; gap: 10px; }
  .btn-hero-primary, .btn-hero-secondary { width: 100%; min-height: 50px; }
  .mail-box { margin-top: -32px; padding: 18px; border-radius: 18px; }
  .address-row { grid-template-columns: 1fr 54px; gap: 8px; }
  .address-field { min-height: 52px; font-size: 13px; }
  .copy-btn { min-height: 52px; font-size: 18px; }
  .quick-grid { gap: 7px; }
  .quick-btn { min-height: 44px; font-size: 12px; }
  .section-head { flex-direction: column; align-items: flex-start; }
  .pricing-grid, .feat-grid { grid-template-columns: 1fr; gap: 12px; }
  .cta-card { flex-direction: column; align-items: flex-start; padding: 22px 20px; }
  .cta-btns { width: 100%; }
  .cta-primary, .cta-secondary { flex: 1; text-align: center; padding: 13px 14px; }
  .panel-dark { padding: 18px; border-radius: 18px; }
  .ls-section { padding: 24px 0; }
  .modal-btns { flex-direction: column; }
  .modal-copy-btn, .modal-close-btn { width: 100%; }
  .nav-links a { font-size: 11px; padding: 6px 9px; }
  .brand-name { font-size: 13px; }
  .btn-ghost, .btn-primary { padding: 8px 12px; font-size: 12px; border-radius: 11px; }
}

/* ─── PUBLIC DOMAIN STRIP ─────────────────────────────────── */
.domain-strip {
  background: linear-gradient(180deg, #ffffff 0%, #fbfcff 100%);
  border: 1px solid var(--c-light-bdr);
  border-radius: 20px;
  padding: 20px 22px;
  box-shadow: 0 4px 16px rgba(15,22,42,.04);
  display: flex; align-items: center; gap: 24px; flex-wrap: wrap;
}
.domain-strip-label { flex-shrink: 0; }
.domain-strip-label p { font-size: 13px; color: var(--c-body); margin-top: 6px; max-width: 22ch; }
.domain-chips { display: flex; flex-wrap: wrap; gap: 8px; flex: 1; }
.domain-chip {
  display: flex; align-items: center; gap: 7px;
  padding: 9px 13px; border-radius: 12px;
  background: #f5f8fd; border: 1px solid var(--c-light-bdr);
  transition: border-color .15s, background .15s;
}
.domain-chip.active { background: rgba(61,110,245,.06); border-color: rgba(61,110,245,.22); }
.domain-dot {
  width: 7px; height: 7px; border-radius: 50%;
  background: #c8d5e8; flex-shrink: 0;
}
.domain-chip.active .domain-dot {
  background: var(--c-teal);
  box-shadow: 0 0 8px rgba(0,212,168,.5);
  animation: pulse-dot 2.2s ease-in-out infinite;
}
.domain-name { font-size: 13px; font-weight: 700; color: var(--c-ink); font-family: var(--mono); letter-spacing: -.01em; }
.domain-chip.active .domain-name { color: #1e3fa0; }
.domain-tag {
  font-size: 10px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase;
  padding: 3px 7px; border-radius: 6px;
  background: #eef2f9; color: #7a8aaa;
}
.domain-chip.active .domain-tag { background: rgba(61,110,245,.1); color: #3d6ef5; }

@media (max-width: 640px) {
  .domain-strip { flex-direction: column; align-items: flex-start; gap: 14px; }
  .domain-strip-label p { max-width: 100%; }
  .domain-chips { gap: 6px; }
}


/* ─── BUILDER MODES ───────────────────────────────────────── */
.mode-tabs {
  display: inline-flex; gap: 8px; padding: 6px;
  border-radius: 14px; margin-bottom: 14px;
  background: rgba(255,255,255,.05);
  border: 1px solid rgba(255,255,255,.08);
}
.mode-tab {
  min-height: 38px; padding: 0 14px; border-radius: 11px;
  background: transparent; color: var(--c-muted);
  font-size: 12px; font-weight: 700;
  transition: all .14s ease;
}
.mode-tab.active {
  background: linear-gradient(180deg, rgba(61,110,245,.18), rgba(61,110,245,.1));
  color: #dce8ff; border: 1px solid rgba(61,110,245,.24);
}
.builder-panel { display: none; margin-bottom: 12px; }
.builder-panel.active { display: block; animation: fadePanel .18s ease; }
@keyframes fadePanel { from { opacity:0; transform: translateY(4px); } to { opacity:1; transform: translateY(0); } }
.custom-builder {
  display: grid; grid-template-columns: 1.1fr .9fr auto; gap: 10px; margin-bottom: 10px;
}
.builder-input, .builder-select {
  min-height: 52px; border-radius: 14px;
  border: 1px solid rgba(255,255,255,.1);
  background: linear-gradient(180deg, #192240 0%, #141c32 100%);
  color: #e4ecff; padding: 0 14px; font-size: 13px;
  outline: none;
}
.builder-input::placeholder { color: var(--c-dim); }
.builder-make {
  min-height: 52px; padding: 0 16px; border-radius: 14px;
  background: linear-gradient(160deg, #5180ff 0%, #3d6ef5 100%);
  color: #fff; font-size: 13px; font-weight: 800;
  box-shadow: 0 0 20px rgba(61,110,245,.28);
}
.builder-helper {
  font-size: 12px; color: var(--c-muted); line-height: 1.5; margin-bottom: 10px;
}
.domain-picker {
  display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px;
}
.domain-pill {
  padding: 8px 11px; border-radius: 999px;
  border: 1px solid rgba(255,255,255,.09);
  background: rgba(255,255,255,.045); color: #c8d6f4;
  font-size: 11.5px; font-weight: 700; cursor: pointer;
  transition: all .14s;
}
.domain-pill.active {
  background: rgba(61,110,245,.15); color: #d7e5ff;
  border-color: rgba(61,110,245,.24);
}
.quick-grid.quick-grid-3 { grid-template-columns: repeat(3, 1fr); }

@media (max-width: 640px) {
  .custom-builder { grid-template-columns: 1fr; }
  .builder-make { width: 100%; }
  .quick-grid.quick-grid-3 { grid-template-columns: 1fr 1fr; }
}


/* ─── CUSTOM DOMAIN LIST PANEL ─────────────────────────── */
.light-stage {
  background:
    radial-gradient(circle at 10% 0%, rgba(61,110,245,.07), transparent 28%),
    radial-gradient(circle at 92% 12%, rgba(0,212,168,.06), transparent 22%),
    radial-gradient(circle at 55% 100%, rgba(61,110,245,.04), transparent 35%),
    linear-gradient(180deg, #edf2fb 0%, #f7faff 100%);
}
.custom-builder-shell {
  display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;
}
.selected-domain-box {
  min-height: 52px; border-radius: 14px;
  border: 1px solid rgba(255,255,255,.1);
  background: linear-gradient(180deg, #192240 0%, #141c32 100%);
  color: #dbe7ff; padding: 0 14px; display:flex; align-items:center;
  font-size: 13px; font-weight: 700; font-family: var(--mono);
}
.domain-list-wrap {
  margin-top: 12px; display: none;
  border: 1px solid rgba(255,255,255,.09);
  background: linear-gradient(180deg, #121b32 0%, #0f172a 100%);
  border-radius: 16px; overflow: hidden;
}
.domain-list-wrap.show { display: block; animation: fadePanel .18s ease; }
.domain-list-head {
  display:flex; align-items:center; justify-content:space-between; gap:10px;
  padding: 12px 14px; border-bottom: 1px solid rgba(255,255,255,.07);
}
.domain-list-title {
  font-size: 12px; font-weight: 800; color:#dce7ff; letter-spacing:.02em;
}
.domain-list-sub { font-size: 11px; color: var(--c-dim); margin-top: 2px; }
.domain-search {
  width: 100%; min-height: 42px; border-radius: 12px;
  border: 1px solid rgba(255,255,255,.08);
  background: rgba(255,255,255,.04);
  color:#dce7ff; padding: 0 12px; font-size: 12.5px; outline:none;
}
.domain-search::placeholder { color: var(--c-dim); }
.domain-list {
  max-height: 248px; overflow:auto; padding: 10px;
  display:flex; flex-direction:column; gap:8px;
}
.domain-row {
  display:flex; align-items:center; justify-content:space-between; gap:10px;
  padding: 11px 12px; border-radius: 12px;
  background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.06);
}
.domain-row.active {
  background: rgba(61,110,245,.12);
  border-color: rgba(61,110,245,.24);
}
.domain-row-left { min-width:0; }
.domain-row-name {
  font-family: var(--mono); font-size: 12.5px; font-weight:700; color:#e4ecff;
  white-space: nowrap; overflow:hidden; text-overflow:ellipsis;
}
.domain-row-meta {
  font-size: 11px; color: var(--c-muted); margin-top: 3px;
}
.domain-row-btn {
  min-height: 34px; padding: 0 12px; border-radius: 10px;
  font-size: 11.5px; font-weight: 800;
  background: rgba(61,110,245,.14); color:#d7e5ff;
  border:1px solid rgba(61,110,245,.22);
}
.domain-row-btn:hover { background: rgba(61,110,245,.2); }
.domain-open-btn {
  min-height: 52px; padding: 0 14px; border-radius: 14px;
  background: linear-gradient(180deg, #192240 0%, #141c32 100%); color:#dbe7ff;
  border:1px solid rgba(255,255,255,.12); font-size:13px; font-weight:700;
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  font-family: var(--mono); letter-spacing: -.01em;
  transition: border-color .15s, background .15s;
}
.domain-open-btn:hover { border-color: rgba(61,110,245,.3); background: linear-gradient(180deg, #1e2b4e 0%, #1a2540 100%); }
.domain-caret { font-size: 10px; opacity: .55; flex-shrink: 0; font-family: var(--font); }
.public-chip-wrap { margin-top: 10px; }
.public-chip-label { font-size: 11px; color: var(--c-dim); margin-bottom: 8px; }
@media (max-width: 640px) {
  .custom-builder-shell { grid-template-columns: 1fr; }
  .domain-row { align-items:flex-start; flex-direction:column; }
  .domain-row-btn { width: 100%; }
}

/* ─── SCROLL REVEAL ──────────────────────────────────────────── */
.reveal {
  opacity: 1; transform: translateY(0);
  transition: opacity .48s ease, transform .48s cubic-bezier(.25,.46,.45,.94);
}
.reveal.visible { opacity: 1; transform: translateY(0); }
.reveal-delay-1 { transition-delay: .08s; }
.reveal-delay-2 { transition-delay: .16s; }
.reveal-delay-3 { transition-delay: .24s; }

/* ─── MOBILE HOMEPAGE POLISH PATCH ─────────────────────────────
   Prevent horizontal clipping on phones and make the hero artwork
   behave like a mobile background instead of a cropped desktop panel. */
body, .header, main, section, .light-stage, footer { max-width: 100vw; }
.wrap, .hero-card, .mail-box, .panel-dark, .cta-card, .plan-card, .feat-card, .tools-card,
.address-row, .quick-grid, .inbox-shell, .inbox-list, .inbox-item, .mail-viewer,
.custom-builder, .domain-open-btn, .builder-input, .builder-select, .builder-make {
  min-width: 0;
}
.address-field, .status-line, .inbox-subject, .inbox-snippet, .mv-body, .mv-body * {
  overflow-wrap: anywhere;
  word-break: break-word;
}
.mv-body img, .mv-body table, .mv-body iframe { max-width: 100% !important; }
.mv-body table { max-width: 100% !important; }
.mv-html-frame { max-width: 100% !important; }

@media (max-width: 900px) {
  .wrap { width: min(var(--max), calc(100vw - 28px)); }
  .header { overflow: hidden; }
  .nav { width: calc(100vw - 24px); min-width: 0; }
  .brand { min-width: 0; }
  .brand > div:last-child { min-width: 0; }
  .nav-end { min-width: 0; }
  .hero-card,
  .mail-box,
  .panel-dark,
  .plan-card,
  .feat-card,
  .tools-card,
  .cta-card { width: 100%; max-width: 100%; }
  .pricing-grid, .feat-grid, .quick-grid { grid-template-columns: 1fr !important; }
}

@media (max-width: 640px) {
  html, body { width: 100%; max-width: 100%; overflow-x: hidden; }
  .wrap { width: calc(100vw - 20px); max-width: calc(100vw - 20px); }
  .nav {
    width: calc(100vw - 20px);
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
  }
  .brand { gap: 9px; max-width: calc(100vw - 172px); }
  .brand-mark { flex: 0 0 32px; width: 32px; height: 32px; }
  .brand-name { max-width: 118px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nav-end { gap: 6px; max-width: 164px; }
  .nav-end .btn-primary { max-width: 112px; min-width: 0; }
  .lang-switch { flex: 0 0 auto; }

  .hero-wrap { padding-top: 10px; }
  .hero-card {
    padding: 26px 18px 58px;
    border-radius: 20px;
    background-color: #080e1f;
    background-size: auto, auto, auto, 100% auto;
    background-repeat: no-repeat;
    background-position: center, 80% 18%, 12% 88%, center top;
    box-shadow: 0 18px 44px rgba(0,0,0,.36), inset 0 0 0 1px rgba(255,255,255,.06);
  }
  .hero-card::before {
    background: linear-gradient(180deg, rgba(4,8,18,.22), rgba(4,8,18,.54));
  }
  .eyebrow { margin-bottom: 18px; }
  .hero-h1 {
    font-size: clamp(2.05rem, 11vw, 2.75rem);
    line-height: 1.08;
    max-width: 9.5em;
    text-wrap: balance;
  }
  .hero-lead {
    max-width: 100%;
    font-size: 1rem;
    line-height: 1.58;
  }
  .badge-row { gap: 8px; margin-bottom: 22px; }
  .chip { max-width: 100%; white-space: normal; }
  .hero-actions { display: grid; grid-template-columns: 1fr; }
  .btn-hero-primary, .btn-hero-secondary { width: 100%; min-width: 0; }

  .mail-box { margin-top: -28px; padding: 16px; }
  .mode-tabs { max-width: 100%; overflow: hidden; }
  .mode-tab { min-width: 0; }
  .address-row { grid-template-columns: minmax(0, 1fr) 52px; }
  .address-field {
    white-space: normal;
    line-height: 1.35;
    min-width: 0;
    overflow: hidden;
    text-overflow: clip;
  }
  .status-line strong { overflow-wrap: anywhere; word-break: break-all; }
  .quick-grid { grid-template-columns: 1fr !important; }
  .quick-btn { width: 100%; }

  .section { padding-top: 16px; }
  .section-head { gap: 12px; }
  .section-head .mini-pill { width: 100%; text-align: center; }
  .panel-dark { padding: 16px; }
  .inbox-bar { align-items: flex-start; }
  .inbox-item-row { align-items: flex-start; flex-direction: column; }
  .inbox-sender, .inbox-subject, .inbox-snippet {
    white-space: normal;
    overflow: visible;
    text-overflow: clip;
    max-width: 100%;
  }
  .inbox-time { white-space: normal; }
  .mail-viewer { margin: 0 10px 10px; padding: 14px; overflow-x: auto; }
  .mv-body { max-width: 100%; overflow-x: auto; }

  .pricing-deco, .faq-deco, .cta-deco { display: none; }
  .ls-section { padding: 28px 0; }
  .cta-card { padding: 22px 18px; }
  .cta-btns { display: grid; grid-template-columns: 1fr; }
  .cta-primary, .cta-secondary { width: 100%; }
  footer { padding-bottom: 30px; }
}

@media (max-width: 380px) {
  .wrap { width: calc(100vw - 16px); max-width: calc(100vw - 16px); }
  .nav { width: calc(100vw - 16px); }
  .brand { max-width: calc(100vw - 154px); }
  .brand-name { max-width: 94px; }
  .nav-end { max-width: 150px; }
  .nav-end .btn-primary { max-width: 98px; padding-left: 10px; padding-right: 10px; }
  .lang-switch { min-width: 38px; }
  .hero-card { padding-left: 16px; padding-right: 16px; }
  .hero-h1 { font-size: clamp(1.9rem, 10.8vw, 2.35rem); }
}


/* MOBILE HERO IMAGE SIZE PATCH: phones use a short landscape artwork card; desktop stays unchanged. */
.mobile-hero-media { display: none; }
@media (max-width: 640px) {
  .hero-card {
    padding: 16px 16px 24px;
    border-radius: 20px;
    min-height: 0;
    background-image:
      linear-gradient(180deg, rgba(7,11,24,.98) 0%, rgba(10,16,34,.96) 100%),
      radial-gradient(circle at 78% 18%, rgba(61,110,245,.14) 0%, transparent 34%),
      radial-gradient(circle at 12% 86%, rgba(0,212,168,.08) 0%, transparent 38%);
    background-size: auto;
    background-position: center;
  }
  .mobile-hero-media {
    display: block;
    width: 100%;
    height: clamp(118px, 42vw, 168px);
    margin: 0 0 18px;
    border-radius: 17px;
    border: 1px solid rgba(255,255,255,.13);
    background:
      linear-gradient(180deg, rgba(7,11,24,.04), rgba(7,11,24,.16)),
      url('asset/hero/hero-1.webp') center center / cover no-repeat;
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.08), 0 12px 30px rgba(0,0,0,.18);
    filter: saturate(1.08) brightness(1.12);
    overflow: hidden;
  }
  .hero-card::before {
    background: linear-gradient(180deg, rgba(4,8,18,.05), rgba(4,8,18,.16));
  }
  .hero-card .eyebrow { margin-bottom: 14px; }
  .hero-h1 {
    font-size: clamp(1.72rem, 8.4vw, 2.18rem);
    line-height: 1.09;
    max-width: 11em;
    margin-bottom: 12px;
  }
  .hero-lead {
    font-size: .92rem;
    line-height: 1.55;
    margin-bottom: 14px;
  }
  .badge-row { gap: 8px; margin-bottom: 18px; }
  .chip { padding: 9px 12px; font-size: 12px; }
  .hero-actions { gap: 9px; }
  .btn-hero-primary, .btn-hero-secondary { min-height: 48px; border-radius: 17px; }
  .mail-box { margin-top: 14px; }
}
@media (max-width: 380px) {
  .mobile-hero-media { height: 112px; border-radius: 15px; margin-bottom: 15px; }
  .hero-h1 { font-size: clamp(1.58rem, 8.8vw, 1.96rem); }
  .hero-lead { font-size: .88rem; }
}


</style>

<script>
window.MAILTEMP_AUTO_LANG=${json(locale)};
window.MAILTEMP_IP_COUNTRY=${json(country || '')};
window.MAILTEMP_TEXT=${json(uiText)};
window.MAILTEMP_DEFAULT_BRAND={site_name:'mailtemp.tech',site_tagline:'Temporary Email Platform',logo_icon_url:'/asset/brand/logo-icon.svg',logo_wordmark_url:'/asset/brand/logo-wordmark.svg',favicon_url:'/asset/brand/logo-icon.svg'};
try {
  if (!localStorage.getItem('mailtemp.lang.manual')) {
    localStorage.setItem('mailtemp.lang', window.MAILTEMP_AUTO_LANG);
  }
} catch (error) {}
</script>
</head>
<body>

<!-- ─── HEADER ─────────────────────────────────────────── -->
<header class="header">
  <div class="wrap nav">
    <div class="brand">
      <div class="brand-mark"><img class="brand-logo-img" src="/asset/brand/logo-icon.svg" alt="mailtemp.tech logo"></div>
      <div>
        <div class="brand-name">mailtemp.tech</div>
        <div class="brand-sub">Temporary Email Platform</div>
      </div>
    </div>
    <nav class="nav-links">
      <a href="#temp-mail">${navHome}</a>
      <a href="#temp-mail">Temp Mail</a>
      <a href="/blog">${navBlog}</a>
      <a href="${addressUrl}">${navAddress}</a>
      <a href="${totpUrl}">2FA</a>
      <a href="${passwordUrl}">Password</a>
    </nav>
    <div class="nav-end">
      <button class="lang-switch" type="button" data-lang-toggle aria-label="Switch language">${locale === 'en' ? 'ID' : 'EN'}</button>
      <button class="btn-ghost" onclick="goLogin()">${loginText}</button>
      <button class="btn-primary" onclick="doRandomGenerate()">${createText}</button>
    </div>
  </div>
</header>

<!-- ─── HERO ───────────────────────────────────────────── -->
<main class="wrap hero-wrap" id="temp-mail">
  <div class="hero-bg-blob"></div>

  <div class="hero-card reveal">
    <div class="mobile-hero-media" aria-hidden="true"></div>
    <span class="eyebrow eyebrow-teal">${heroEyebrow}</span>
    <h1 class="hero-h1">${heroTitle}</h1>
    <p class="hero-lead">${heroLead}</p>
    <div class="badge-row">
      <span class="chip">${chipNoSignup}</span>
      <span class="chip">${chipFastInbox}</span>
      <span class="chip">${chipPublicDomain}</span>
      <span class="chip">${chipLocalPart}</span>
    </div>
    <div class="hero-actions">
      <button class="btn-hero-primary" onclick="doRandomGenerate()">${instantText}</button>
      <button class="btn-hero-secondary" onclick="goLogin()">${dashboardText}</button>
      <button class="btn-hero-secondary" onclick="scrollTo('#plans')">${plansText}</button>
    </div>
  </div>

  <!-- TEMP MAIL BOX -->
  <div class="mail-box reveal reveal-delay-1">
    <span class="box-label">${uiText.boxLabel}</span>

    <div class="mode-tabs" role="tablist" aria-label="${uiText.createModeLabel}">
      <button class="mode-tab active" id="mode-random-tab" onclick="setMode('random')">${uiText.randomMode}</button>
      <button class="mode-tab" id="mode-custom-tab" onclick="setMode('custom')">${uiText.customMode}</button>
    </div>

    <div class="builder-panel active" id="panel-random">
      <p class="builder-helper">${uiText.randomHelper}</p>
    </div>

    <div class="builder-panel" id="panel-custom">
      <div class="custom-builder">
        <input class="builder-input" id="custom-localpart" type="text" placeholder="${uiText.customPlaceholder}">
        <button class="domain-open-btn" onclick="toggleDomainList()">
          <span id="selected-domain-box">@mailtemp.tech</span>
          <span class="domain-caret">▾</span>
        </button>
        <button class="builder-make" onclick="doCustomGenerate()">${uiText.makeEmail}</button>
      </div>

      <div class="domain-list-wrap" id="domain-list-wrap">
        <div class="domain-list-head">
          <div>
            <div class="domain-list-title">${uiText.choosePublicDomain}</div>
            <div class="domain-list-sub" id="domain-count-text">${uiText.loading}</div>
          </div>
          <input class="domain-search" id="domain-search" type="text" placeholder="${uiText.searchDomain}" oninput="filterUserDomains(this.value)">
        </div>
        <div class="domain-list" id="domain-list"></div>
</div>

      <p class="builder-helper">${uiText.customHelper}</p>
    </div>

    <div class="address-row">
      <div class="address-field placeholder" id="addr-field">${uiText.addressPlaceholder}</div>
      <button class="copy-btn" onclick="doCopy()" title="${uiText.copyAddress}">⧉</button>
    </div>
    <p class="status-line" id="addr-status">${uiText.statusInitial}</p>
<div class="quick-grid">
      <button class="quick-btn accent" onclick="doRandomGenerate()">${uiText.quickNew}</button>
      <button class="quick-btn accent" onclick="setMode('custom')">${uiText.quickCustom}</button>
      <button class="quick-btn" onclick="refreshAndScrollInbox()">📥 ${uiText.quickInbox}</button>
      <button class="quick-btn" onclick="doCopy()">${uiText.copyAddress}</button>
      <button class="quick-btn" onclick="doRefresh()">${uiText.refresh}</button>
    </div>
  </div>
  <div class="homepage-ad-slot reveal" id="homepageAdSlotTop" aria-label="Advertisement"></div>
</main>

<!-- ─── INBOX PREVIEW (dark panel) ────────────────────── -->
<section class="wrap section" id="inbox-preview">
  <div class="panel-dark reveal">
    <div class="section-head">
      <div>
        <span class="eyebrow eyebrow-teal">${isEn ? 'Inbox' : 'Kotak Masuk'}</span>
        <h2>${uiText.previewTitle}</h2>
        <p>${uiText.previewLead}</p>
      </div>
      <button class="mini-pill" onclick="scrollTo('#temp-mail')">${uiText.openActiveEmail}</button>
    </div>

    <div class="inbox-shell">
      <div class="inbox-bar">
        <div class="inbox-bar-title">
          <span class="inbox-dot"></span>
          <span id="inbox-title">${isEn ? 'Inbox' : 'Kotak Masuk'}</span>
        </div>
        <span class="inbox-count" id="inbox-count">0 ${uiText.emailCount}</span>
      </div>

      <div class="inbox-list" id="inbox-list">
        <div class="inbox-item">
          <div class="inbox-subject">${uiText.noActiveInbox}</div>
          <div class="inbox-snippet">${uiText.activateInbox}</div>
        </div>
      </div>

      <!-- Mail viewer -->
      <div class="mail-viewer" id="mail-viewer">
        <button class="mv-close" onclick="closeMail()">✕</button>
        <div class="mv-from" id="mv-from"></div>
        <div class="mv-subject" id="mv-subject"></div>
        <div class="mv-meta" id="mv-meta"></div>
        <div class="mv-body" id="mv-body"></div>
      </div>
    </div>
  </div>
</section>

<div class="wrap"><div class="homepage-ad-slot reveal" id="homepageAdSlotInbox" aria-label="Advertisement"></div></div>

<!-- Bridge dark → light -->
<div class="bridge"></div>

<!-- ─── LIGHT STAGE ────────────────────────────────────── -->
<div class="light-stage">

  <!-- ─── PRICING ──────────────────────────────────────── -->
  <section class="ls-section pricing-section" id="plans">
    <div class="pricing-deco"></div>
    <div class="wrap">
      <div class="ls-head reveal">
        <span class="eyebrow eyebrow-light">${uiText.plansEyebrow}</span>
        <h2>${uiText.plansTitle}</h2>
        <p>${uiText.plansLead}</p>
      </div>

      <div class="pricing-grid">
        <article class="plan-card reveal reveal-delay-1">
          <div class="plan-tag-row">
            <span class="plan-name">${uiText.freeName}</span>
            <span class="plan-badge free">${uiText.freeBadge}</span>
          </div>
          <p class="plan-desc">${uiText.freeDesc}</p>
          <div class="plan-highlight">📬 ${uiText.freeHighlight}</div>
          <ul class="plan-list">
            <li>${uiText.freeLi1}</li>
            <li>${uiText.freeLi2}</li>
            <li>${uiText.freeLi3}</li>
            <li>${uiText.freeLi4}</li>
          </ul>
          <button class="plan-btn outline" onclick="doRandomGenerate()">${uiText.freeBadge}</button>
        </article>

        <article class="plan-card featured reveal reveal-delay-2">
          <div class="plan-tag-row">
            <span class="plan-name">Premium</span>
            <span class="plan-badge premium">${uiText.premiumBadge}</span>
          </div>
          <p class="plan-desc">${uiText.premiumDesc}</p>
          <div class="plan-highlight">🚀 ${uiText.premiumHighlight}</div>
          <ul class="plan-list">
            <li>${uiText.premiumLi1}</li>
            <li>${uiText.premiumLi2}</li>
            <li>${uiText.premiumLi3}</li>
            <li>${uiText.premiumLi4}</li>
            <li>${uiText.premiumLi5}</li>
          </ul>
          <button class="plan-btn fill" onclick="goLogin()">${uiText.viewPremium}</button>
        </article>
      </div>
    </div>
  </section>

  <!-- ─── PUBLIC DOMAINS ───────────────────────────────── -->
  <section class="ls-section" style="padding-top:0">
    <div class="wrap">
      <div class="domain-strip reveal">
        <div class="domain-strip-label">
          <span class="eyebrow eyebrow-light" style="margin-bottom:0">${uiText.choosePublicDomain}</span>
          <p>${uiText.publicDomainDesc}</p>
        </div>
        <div class="domain-chips">
          <div class="domain-chip active">
            <span class="domain-dot"></span>
            <span class="domain-name">${uiText.loading}</span>
            <span class="domain-tag">${uiText.active}</span>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ─── FEATURES ─────────────────────────────────────── -->
  <section class="ls-section">
    <div class="wrap">
      <div class="ls-head reveal">
        <span class="eyebrow eyebrow-light">${uiText.whyEyebrow}</span>
        <h2>${uiText.whyTitle}</h2>
        <p>${uiText.whyLead}</p>
      </div>

      <div class="feat-grid">
        <article class="feat-card reveal reveal-delay-1">
          <div class="feat-icon">⚡</div>
          <h3>${uiText.feat1Title}</h3>
          <p>${uiText.feat1Desc}</p>
        </article>
        <article class="feat-card reveal reveal-delay-2">
          <div class="feat-icon">∞</div>
          <h3>${uiText.feat2Title}</h3>
          <p>${uiText.feat2Desc}</p>
        </article>
        <article class="feat-card reveal reveal-delay-1">
          <div class="feat-icon">🛡</div>
          <h3>${uiText.feat3Title}</h3>
          <p>${uiText.feat3Desc}</p>
        </article>
        <article class="feat-card reveal reveal-delay-2">
          <div class="feat-icon">🌐</div>
          <h3>${uiText.feat4Title}</h3>
          <p>${uiText.feat4Desc}</p>
        </article>
      </div>
    </div>
  </section>

  <!-- ─── FAQ ──────────────────────────────────────────── -->
  <section class="ls-section faq-section">
    <div class="faq-deco"></div>
    <div class="wrap">
      <div class="ls-head reveal">
        <span class="eyebrow eyebrow-light">FAQ</span>
        <h2>${uiText.faqTitle}</h2>
        <p>${uiText.faqLead}</p>
      </div>

      <div class="faq-stack reveal">
        <div class="faq-item open">
          <button class="faq-q" onclick="toggleFaq(this)">
            ${uiText.faq1Q}
            <span class="faq-icon">+</span>
          </button>
          <div class="faq-body">
            <div class="faq-body-inner">${uiText.faq1A}</div>
          </div>
        </div>

        <div class="faq-item">
          <button class="faq-q" onclick="toggleFaq(this)">
            ${uiText.faq2Q}
            <span class="faq-icon">+</span>
          </button>
          <div class="faq-body">
            <div class="faq-body-inner">${uiText.faq2A}</div>
          </div>
        </div>

        <div class="faq-item">
          <button class="faq-q" onclick="toggleFaq(this)">
            ${uiText.faq3Q}
            <span class="faq-icon">+</span>
          </button>
          <div class="faq-body">
            <div class="faq-body-inner">${uiText.faq3A}</div>
          </div>
        </div>

        <div class="faq-item">
          <button class="faq-q" onclick="toggleFaq(this)">
            ${uiText.faq4Q}
            <span class="faq-icon">+</span>
          </button>
          <div class="faq-body">
            <div class="faq-body-inner">${uiText.faq4A}</div>
          </div>
        </div>

        <div class="faq-item">
          <button class="faq-q" onclick="toggleFaq(this)">
            ${uiText.faq5Q}
            <span class="faq-icon">+</span>
          </button>
          <div class="faq-body">
            <div class="faq-body-inner">${uiText.faq5A}</div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ─── CTA BOTTOM ────────────────────────────────────── -->
  <section class="cta-band">
    <div class="cta-deco"></div>
    <div class="wrap">
      <div class="cta-card reveal">
        <div>
          <span class="eyebrow eyebrow-light" style="margin-bottom:12px">${uiText.ctaEyebrow}</span>
          <h2>${uiText.ctaTitle}</h2>
          <p>${uiText.ctaLead}</p>
        </div>
        <div class="cta-btns">
          <button class="cta-primary" onclick="doRandomGenerate()">⚡ ${uiText.ctaCreate}</button>
          <button class="cta-secondary" onclick="goLogin()">${uiText.ctaLogin}</button>
        </div>
      </div>
    </div>
  </section>

  <!-- ─── FOOTER ────────────────────────────────────────── -->
  <footer>
    <div class="wrap">
      <div class="footer-links footer-legal" aria-label="Legal pages">
        <a href="/blog">Blog</a>
        <a href="/privacy-policy">Privacy Policy</a>
        <a href="/terms">Terms</a>
        <a href="/contact">Contact</a>
        <a href="/about">About</a>
      </div>
      <div>${uiText.footerText}</div>
    </div>
  </footer>

</div><!-- /light-stage -->

<!-- ─── MODAL: Generate Result ─────────────────────────── -->
<div class="modal-bg" id="gen-modal">
  <div class="modal-box">
    <h3>✉️ ${uiText.modalTitle}</h3>
    <div class="modal-email" id="modal-email-addr">-</div>
    <p class="modal-info">${uiText.modalInfo}</p>
    <div class="modal-btns">
      <button class="modal-copy-btn" onclick="copyAndClose()">⧉ ${uiText.modalCopyClose}</button>
      <button class="modal-close-btn" onclick="closeGenModal()">${uiText.close}</button>
    </div>
  </div>
</div>


<!-- TOAST -->
<div class="toast" id="toast"></div>
<script>
const ACTIVE_KEY = 'mailtemp-active-recipient';
const LEGACY_ACTIVE_KEY = 'mailtemp_active_recipient';
function setFavicon(url){
  if(!url) return;
  var links=document.querySelectorAll('link[rel="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]');
  if(!links.length){var l=document.createElement('link');l.rel='icon';document.head.appendChild(l);links=[l];}
  Array.prototype.forEach.call(links,function(l){l.href=url;});
}
function applyBrandConfig(brand){
  brand=brand||window.MAILTEMP_DEFAULT_BRAND||{};
  var icon=brand.logo_icon_url||brand.favicon_url||'/asset/brand/logo-icon.svg';
  var favicon=brand.favicon_url||icon;
  Array.prototype.forEach.call(document.querySelectorAll('.brand-logo-img'),function(img){img.src=icon;img.alt=(brand.site_name||'mailtemp.tech')+' logo';});
  Array.prototype.forEach.call(document.querySelectorAll('.brand-name'),function(el){el.textContent=brand.site_name||'mailtemp.tech';});
  Array.prototype.forEach.call(document.querySelectorAll('.brand-sub'),function(el){el.textContent=brand.site_tagline||'Temporary Email Platform';});
  setFavicon(favicon);
}
function loadBrandConfig(){
  applyBrandConfig(window.MAILTEMP_DEFAULT_BRAND);
  fetch('/api/public/brand-config?_='+Date.now(),{cache:'no-store'}).then(function(r){return r.json();}).then(function(d){applyBrandConfig(d&&d.brand_config);}).catch(function(){});
}
loadBrandConfig();
const isEn = (window.MAILTEMP_AUTO_LANG === 'en');
let activeEmail = '';
let currentPreviewEmails = [];
let currentOpenMailIndex = null;
let currentMode = 'random';
let publicDomains = [];
let selectedDomain = '';
function txt(key){ return (window.MAILTEMP_TEXT && window.MAILTEMP_TEXT[key]) || key; }
function dateLocale(){ return window.MAILTEMP_AUTO_LANG === 'en' ? 'en-US' : 'id-ID'; }
function domainCountText(total){ return String(total) + ' ' + txt('domainCountSuffix'); }


function mtWaUrl(number,message){var raw=String(number||'').trim();if(!raw)return'';var lower=raw.toLowerCase();var msg=message?String(message):'';function addMsg(url){if(!msg)return url;return url+(url.indexOf('?')<0?'?':'&')+'text='+encodeURIComponent(msg);}if(lower.indexOf('http://')===0||lower.indexOf('https://')===0)return addMsg(raw);if(lower.indexOf('wa.me/')===0)return addMsg('https://'+raw);var cleaned='';for(var i=0;i<raw.length;i++){var ch=raw.charAt(i);if(ch==='+'&&cleaned==='')continue;if(ch>' ')cleaned+=ch;}var phone='',target='';for(var j=0;j<cleaned.length;j++){var c=cleaned.charAt(j);if(c>='0'&&c<='9')phone+=c;if((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c==='_'||c==='.'||c==='-')target+=c;}target=phone||target;if(!target)return'';return 'https://wa.me/'+target+(msg?'?text='+encodeURIComponent(msg):'');}
function setupHomepageWhatsapp(){fetch('/api/public/contact-config?_='+Date.now(), {cache:'no-store'}).then(function(r){return r.json();}).then(function(d){var c=d&&d.contact_config||{};if(!c.show_floating_whatsapp)return;var url=mtWaUrl(c.whatsapp_number,c.whatsapp_message||'Halo Mailtemp, saya butuh bantuan.');if(!url)return;var btn=document.getElementById('mtWaFloat');if(btn){btn.href=url;btn.style.display='inline-flex';}}).catch(function(){});}
function esc(value){return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function goLogin(){ window.location.href = "${loginUrl}"; }
function goDomains(){ window.location.href = "${(config && config.account && config.account.domainsUrl) || '/app/domains'}"; }
function normalizeRecipient(value){ return String(value || '').trim().toLowerCase().replace(/^mailto:/,'').replace(/^@+/,''); }
function saveActiveRecipient(recipient){ const clean=normalizeRecipient(recipient); activeEmail=clean; try{ if(clean){ localStorage.setItem(ACTIVE_KEY, clean); localStorage.setItem(LEGACY_ACTIVE_KEY, clean); } else { localStorage.removeItem(ACTIVE_KEY); localStorage.removeItem(LEGACY_ACTIVE_KEY); } }catch(error){} }
function getActiveRecipient(){ const fromState=normalizeRecipient(activeEmail); if(fromState) return fromState; try{ const stored=normalizeRecipient(localStorage.getItem(ACTIVE_KEY)||localStorage.getItem(LEGACY_ACTIVE_KEY)||''); if(stored) return stored; }catch(error){} const field=document.getElementById('addr-field'); const text=normalizeRecipient(field && !field.classList.contains('placeholder') ? field.textContent : ''); return text.includes('@') ? text : ''; }
function showToast(message){ const el=document.getElementById('toast'); if(!el) return; el.textContent=message; el.classList.add('show'); clearTimeout(window.__toastTimer); window.__toastTimer=setTimeout(()=>el.classList.remove('show'),2200); }
function adNumber(value,fallback,min,max){var n=Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,Math.round(n))):fallback;}
function adStoreKey(name){return 'mt_ads_homepage_'+name;}
function adGetNumber(name,fallback){try{var v=Number(localStorage.getItem(adStoreKey(name)));return Number.isFinite(v)&&v>0?v:fallback;}catch(e){return fallback;}}
function adSet(name,value){try{localStorage.setItem(adStoreKey(name),String(value));}catch(e){}}
function ensureAdFirstSeen(){var now=Date.now(),first=adGetNumber('first_seen',0);if(!first){adSet('first_seen',now);return now;}return first;}
function countEmailAdUse(){var n=adGetNumber('email_uses',0)+1;adSet('email_uses',n);return n;}
function homepagePopAllowed(ads){if(!ads||!ads.ads_enabled||!ads.popunder_homepage_enabled||!String(ads.popunder_homepage_code||'').trim())return false;var now=Date.now(),first=ensureAdFirstSeen(),last=adGetNumber('last_pop',0),uses=adGetNumber('email_uses',0);var delay=adNumber(ads.popunder_delay_seconds,600,60,3600)*1000;var threshold=adNumber(ads.popunder_use_threshold,10,1,100);var cap=adNumber(ads.popunder_frequency_hours,24,1,168)*3600000;if(last&&now-last<cap)return false;return (now-first>=delay)||uses>=threshold;}
function injectAdCodeOnce(code){var raw=String(code||'').trim();if(!raw)return false;var box=document.createElement('div');box.className='mt-popunder-holder';box.style.cssText='position:absolute;width:1px;height:1px;left:-9999px;top:-9999px;overflow:hidden;';box.innerHTML=raw;document.body.appendChild(box);runAdScripts(box);setTimeout(function(){try{box.remove();}catch(e){}},15000);return true;}
function tryHomepagePopunder(){var ads=window.__mtHomepageAdsConfig;if(!homepagePopAllowed(ads))return false;if(injectAdCodeOnce(ads.popunder_homepage_code)){var now=Date.now();adSet('last_pop',now);adSet('first_seen',now);adSet('email_uses',0);return true;}return false;}
function markHomepageEmailAction(){countEmailAdUse(); /* Popunder tidak dipicu saat klik tombol supaya tombol tetap responsif. */ }
function setupHomepagePopunder(ads){window.__mtHomepageAdsConfig=ads||{};ensureAdFirstSeen();if(window.__mtHomepagePopReady)return;window.__mtHomepagePopReady=true;setInterval(function(){ensureAdFirstSeen();},60000);}
function copyText(text){ if(navigator.clipboard && window.isSecureContext){ return navigator.clipboard.writeText(text); } const t=document.createElement('textarea'); t.value=text; t.style.position='fixed'; t.style.opacity='0'; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); return Promise.resolve(); }
function copyActiveAddress(){ const recipient=getActiveRecipient(); if(!recipient){ showToast(txt('noActiveEmail')); return; } markHomepageEmailAction(); copyText(recipient).then(()=>showToast(txt('copied'))); }
function doCopy(){ copyActiveAddress(); }
function doRefresh(){ markHomepageEmailAction(); refreshActiveInbox(true); }
async function refreshAndScrollInbox(){ markHomepageEmailAction(); await refreshActiveInbox(true); scrollTo('#inbox-preview'); }
function doDummyGenerate(){ doRandomGenerate(); }
function scrollTo(selector){ const el=document.querySelector(selector); if(el) el.scrollIntoView({ behavior:'smooth', block:'start' }); }
function closeGenModal(){ document.getElementById('gen-modal')?.classList.remove('show'); }
function copyAndClose(){ const recipient=getActiveRecipient(); if(!recipient){ closeGenModal(); return; } markHomepageEmailAction(); copyText(recipient).then(()=>{ closeGenModal(); showToast(txt('copied')); }); }

function normalizeLocalPart(value){
  return String(value || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').replace(/^[._-]+|[._-]+$/g, '').slice(0, 28);
}
function setAddress(recipient){
  const el=document.getElementById('addr-field');
  if(!el) return;
  if(!recipient){
    el.textContent=txt('addressPlaceholder');
    el.classList.add('placeholder');
    return;
  }
  el.textContent=recipient;
  el.classList.remove('placeholder');
}
function setStatus(message){
  const el=document.getElementById('addr-status');
  if(el) el.innerHTML=message;
}
function setMode(mode){
  currentMode = mode;
  document.getElementById('mode-random-tab')?.classList.toggle('active', mode === 'random');
  document.getElementById('mode-custom-tab')?.classList.toggle('active', mode === 'custom');
  document.getElementById('panel-random')?.classList.toggle('active', mode === 'random');
  document.getElementById('panel-custom')?.classList.toggle('active', mode === 'custom');
  if(mode === 'custom'){
    scrollTo('#temp-mail');
  }
  toggleDomainList(false);
}
function toggleDomainList(force){
  const box=document.getElementById('domain-list-wrap');
  if(!box) return;
  const show = typeof force === 'boolean' ? force : !box.classList.contains('show');
  box.classList.toggle('show', show);
  // Jangan auto-focus search/domain di mobile, supaya keyboard tidak muncul sebelum user tap input sendiri.
}
function normalizePublicDomainText(value){
  let raw=String(value || '').trim().toLowerCase();
  if(raw.indexOf('http://')===0) raw=raw.slice(7);
  if(raw.indexOf('https://')===0) raw=raw.slice(8);
  if(raw.indexOf('mailto:')===0) raw=raw.slice(7);
  while(raw.charAt(0)==='@') raw=raw.slice(1);
  const slash=raw.indexOf('/');
  if(slash>=0) raw=raw.slice(0, slash);
  let out='', prevDot=false;
  for(let i=0;i<raw.length;i++){
    const c=raw.charAt(i);
    const ok=(c>='a'&&c<='z')||(c>='0'&&c<='9')||c==='-'||c==='.';
    if(!ok) continue;
    if(c==='.'&&prevDot) continue;
    out += c;
    prevDot = c==='.';
  }
  while(out.charAt(0)==='.') out=out.slice(1);
  while(out.charAt(out.length-1)==='.') out=out.slice(0,-1);
  return out;
}
function uniquePublicDomains(items){
  const seen=new Set();
  const out=[];
  (items || []).forEach(item => {
    const domain=normalizePublicDomainText(item);
    if(!domain || !domain.includes('.') || seen.has(domain)) return;
    seen.add(domain);
    out.push(domain);
  });
  return out;
}
function renderDomainList(query=''){
  const q = String(query || '').trim().toLowerCase();
  const filtered = publicDomains.filter(domain => !q || domain.toLowerCase().includes(q));
  const count = document.getElementById('domain-count-text');
  if(count) count.textContent = domainCountText(publicDomains.length);
  const selected = document.getElementById('selected-domain-box');
  if(selected) selected.textContent = '@' + (selectedDomain || publicDomains[0] || 'mailtemp.tech');
  const list = document.getElementById('domain-list');
  if(!list) return;
  list.innerHTML = filtered.map(domain => \`
    <div class="domain-row \${domain === selectedDomain ? 'active' : ''}">
      <div class="domain-row-left">
        <div class="domain-row-name">@\${esc(domain)}</div>
        <div class="domain-row-meta">\${domain === selectedDomain ? txt('selectedNow') : txt('readyCustom')}</div>
      </div>
      <button class="domain-row-btn" onclick="pickDomain('\${domain}')">\${domain === selectedDomain ? txt('selected') : txt('select')}</button>
    </div>
  \`).join('') || '<div class="domain-row"><div class="domain-row-left"><div class="domain-row-name">' + txt('noDomainMatch') + '</div><div class="domain-row-meta">' + txt('tryAnother') + '</div></div></div>';
}
function filterUserDomains(query){ renderDomainList(query); }
function renderBuilderDomains(){
  const selectedBox=document.getElementById('selected-domain-box');
  if(selectedBox) selectedBox.textContent='@' + (selectedDomain || publicDomains[0] || 'mailtemp.tech');
  renderDomainList(document.getElementById('domain-search')?.value || '');
}
function pickUserDomain(domain){
  selectedDomain = normalizePublicDomainText(domain);
  renderBuilderDomains();
  toggleDomainList(false);
}
function pickDomain(domain){ pickUserDomain(domain); }

async function loadPublicDomains(){
  try{
    const res=await fetch('/api/temp-mail/domains');
    const data=await res.json();
    if(!res.ok || !data.success) throw new Error(data.message || txt('loadDomainsFailed'));
    publicDomains = Array.isArray(data.domains) ? uniquePublicDomains(data.domains) : [];
  }catch(error){
    publicDomains = [];
  }
  if(!publicDomains.length) publicDomains = [];
  if(!selectedDomain || !publicDomains.includes(selectedDomain)) selectedDomain = publicDomains[0];
  const strip = document.querySelector('.domain-chips');
  if(strip){
    strip.innerHTML = publicDomains.map((domain, index) => \`
      <div class="domain-chip \${index === 0 ? 'active' : ''}">
        <span class="domain-dot"></span>
        <span class="domain-name">@\${esc(domain)}</span>
        <span class="domain-tag">\${index === 0 ? txt('primary') : txt('active')}</span>
      </div>
    \`).join('');
  }
  renderBuilderDomains();
}

async function createRecipient(payload){
  const res=await fetch('/api/temp-mail/generate?_=' + Date.now(), {
    method:'POST',
    cache:'no-store',
    headers:{'Content-Type':'application/json','Cache-Control':'no-cache'},
    body: JSON.stringify(payload || {})
  });
  const data=await res.json();
  if(!res.ok || !data.success) throw new Error(data.message || txt('createFailed'));
  return data;
}
async function doRandomGenerate(){
  try{
    const data = await createRecipient({});
    activateRecipient(data.recipient);
  }catch(error){
    showToast(error.message || txt('createFailed'));
  }
}
async function doCustomGenerate(){
  const localPart = normalizeLocalPart(document.getElementById('custom-localpart')?.value || '');
  if(!localPart){
    showToast(txt('localRequired'));
    document.getElementById('custom-localpart')?.focus();
    return;
  }
  try{
    const data = await createRecipient({ localPart, domain: selectedDomain });
    activateRecipient(data.recipient);
  }catch(error){
    showToast(error.message || txt('customFailed'));
  }
}
function activateRecipient(recipient){
  markHomepageEmailAction();
  saveActiveRecipient(recipient);
  setAddress(recipient);
  setStatus(txt('activeStatus') + ' <strong>' + esc(recipient) + '</strong>. ' + txt('activeStatusTail'));
  const modalEmail=document.getElementById('modal-email-addr');
  if(modalEmail) modalEmail.textContent = recipient;
  document.getElementById('gen-modal')?.classList.add('show');
  renderPreview(recipient, []);
  refreshActiveInbox(false);
}
function formatTime(value){
  if(!value) return txt('justNow');
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString(dateLocale());
}
function htmlToReadableText(html){
  const box=document.createElement('div');
  box.innerHTML=String(html || '');
  box.querySelectorAll('script,style,iframe,object,embed,svg,form,noscript').forEach(node => node.remove());
  box.querySelectorAll('br').forEach(node => node.replaceWith('\\n'));
  box.querySelectorAll('p,div,section,article,table,tr,li,h1,h2,h3,h4,h5,h6').forEach(node => node.appendChild(document.createTextNode('\\n')));
  return (box.textContent || '').replace(/\\u00a0/g,' ').replace(/[ \\t]+/g,' ').replace(/\\n{3,}/g,'\\n\\n').trim();
}
function cleanMailBody(email){
  const text=String((email && email.text) || '').trim();
  if(text) return text;
  const htmlText=htmlToReadableText(email && email.html);
  if(htmlText) return htmlText;
  return String((email && email.textPreview) || '').trim();
}
function sanitizeMailHtml(html){
  const tpl=document.createElement('template');
  tpl.innerHTML=String(html || '');
  tpl.content.querySelectorAll('script,iframe,object,embed,form,base,meta,link,noscript,svg,math').forEach(node => node.remove());
  tpl.content.querySelectorAll('*').forEach(function(node){
    Array.from(node.attributes || []).forEach(function(attr){
      const name=String(attr.name || '').toLowerCase();
      const value=String(attr.value || '');
      if(name.startsWith('on') || name === 'srcdoc' || name === 'formaction') node.removeAttribute(attr.name);
      if((name === 'href' || name === 'src') && /^\\s*(javascript:|vbscript:|data:text|data:application)/i.test(value)) node.setAttribute(attr.name, '#');
      if(name === 'target') node.setAttribute('rel','noopener noreferrer');
    });
  });
  return tpl.innerHTML.trim();
}
function buildMailFrameSrcdoc(email){
  const rawHtml=String((email && email.html) || '').trim();
  const safeHtml=sanitizeMailHtml(rawHtml);
  const fallback='<pre class="text-fallback">' + esc(cleanMailBody(email)) + '</pre>';
  const bodyHtml=safeHtml || fallback;
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<base target="_blank">'
    + '<style>'
    + 'html,body{margin:0;padding:0;min-height:100%;background:#ffffff;color:#111827;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;}'
    + 'body{padding:14px;box-sizing:border-box;overflow-wrap:anywhere;word-break:break-word;background:#fff;color:#111827;}'
    + 'img{max-width:100%!important;height:auto!important;}'
    + 'table{max-width:100%!important;border-collapse:collapse;}'
    + 'td,th{word-break:break-word;overflow-wrap:anywhere;}'
    + 'pre{white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;font-family:inherit;}'
    + 'a{color:#2563eb;}'
    + '.text-fallback{margin:0;color:#111827;}'
    + '</style></head><body>' + bodyHtml + '</body></html>';
}
function resizeMailFrame(frame){
  if(!frame) return;
  try{
    const doc=frame.contentDocument || frame.contentWindow.document;
    const h=Math.max(
      doc.body ? doc.body.scrollHeight : 0,
      doc.documentElement ? doc.documentElement.scrollHeight : 0,
      360
    );
    frame.style.height=Math.min(Math.max(h + 24, 360), 2400) + 'px';
  }catch(error){
    frame.style.height='520px';
  }
}
function renderMailViewer(email, index){
  if(!email) return;
  currentOpenMailIndex = Number.isInteger(index) ? index : currentOpenMailIndex;
  const fromEl=document.getElementById('mv-from');
  const subjectEl=document.getElementById('mv-subject');
  const metaEl=document.getElementById('mv-meta');
  const body=document.getElementById('mv-body');
  if(fromEl) fromEl.textContent=txt('fromPrefix') + ' ' + (email.from || '-');
  if(subjectEl) subjectEl.textContent=email.subject || txt('noSubject');
  if(metaEl) metaEl.textContent=formatTime(email.time) + (email.attachmentsCount ? ' · ' + email.attachmentsCount + ' attachment' : '');
  if(body){
    const hasHtml=String((email && email.html) || '').trim().length > 0;
    if(hasHtml){
      const frameId='mail-frame-' + Date.now() + '-' + Math.floor(Math.random()*10000);
      body.innerHTML='<iframe id="' + frameId + '" class="mv-html-frame" sandbox="allow-popups allow-popups-to-escape-sandbox" loading="lazy"></iframe>';
      const frame=document.getElementById(frameId);
      if(frame){
        frame.addEventListener('load', function(){ resizeMailFrame(frame); setTimeout(function(){ resizeMailFrame(frame); }, 650); setTimeout(function(){ resizeMailFrame(frame); }, 1800); });
        frame.srcdoc=buildMailFrameSrcdoc(email);
      }
    }else{
      const cleanBody=cleanMailBody(email);
      body.innerHTML=cleanBody ? '<pre>' + esc(cleanBody) + '</pre>' : '<div class="mv-empty">' + esc(txt('inboxEmpty')) + '</div>';
    }
  }
  document.querySelectorAll('.inbox-item').forEach((node, i) => node.classList.toggle('active', i === currentOpenMailIndex));
  document.getElementById('mail-viewer')?.classList.add('show');
}
async function openMail(index){
  markHomepageEmailAction();
  const numericIndex=Number(index);
  const email=currentPreviewEmails[numericIndex];
  if(!email) return;
  renderMailViewer(email, numericIndex);
  const recipient=getActiveRecipient();
  if(!recipient) return;
  try{
    const res=await fetch('/api/temp-mail/inbox/' + encodeURIComponent(recipient) + '/' + encodeURIComponent(email.id ?? numericIndex) + '?_=' + Date.now(), { cache:'no-store', headers:{'Cache-Control':'no-cache'} });
    const data=await res.json().catch(function(){ return {}; });
    if(res.ok && data.success && data.email) renderMailViewer(data.email, numericIndex);
  }catch(error){}
}
function closeMail(){ currentOpenMailIndex = null; document.getElementById('mail-viewer')?.classList.remove('show'); document.querySelectorAll('.inbox-item').forEach(node => node.classList.remove('active')); }
function renderPreview(recipient, emails){
  const title=document.getElementById('inbox-title');
  const count=document.getElementById('inbox-count');
  const list=document.getElementById('inbox-list');
  if(!list) return;
  if(title) title.textContent = recipient ? (isEn ? 'Inbox — ' : 'Kotak Masuk — ') + recipient : (isEn ? 'Inbox' : 'Kotak Masuk');
  currentPreviewEmails = Array.isArray(emails) ? emails : [];
  if(count) count.textContent = currentPreviewEmails.length + ' ' + txt('emailCount');

  if(!recipient){
    list.innerHTML='<div class="inbox-item"><div class="inbox-subject">' + txt('noActiveInbox') + '</div><div class="inbox-snippet">' + txt('activateInbox') + '</div></div>';
    closeMail();
    return;
  }
  if(!currentPreviewEmails.length){
    list.innerHTML='<div class="inbox-item"><div class="inbox-subject">' + txt('inboxEmpty') + '</div><div class="inbox-snippet">' + txt('emailForPrefix') + ' ' + esc(recipient) + ' ' + txt('emailForSuffix') + '</div></div>';
    closeMail();
    return;
  }
  if(currentOpenMailIndex !== null && currentOpenMailIndex >= currentPreviewEmails.length) closeMail();
  list.innerHTML=currentPreviewEmails.map((mail, index) => \`
    <button type="button" class="inbox-item \${index < 2 ? 'unread' : ''} \${index === currentOpenMailIndex ? 'active' : ''}" onclick="openMail(\${index})">
      <div class="inbox-item-row">
        <span class="inbox-sender">\${esc(mail.from || '-')}</span>
        <span class="inbox-time">\${esc(formatTime(mail.time))}</span>
      </div>
      <div class="inbox-subject">\${esc(mail.subject || txt('noSubject'))}</div>
      <div class="inbox-snippet">\${esc(mail.textPreview || '')}</div>
    </button>
  \`).join('');
}
async function refreshActiveInbox(showNotice){
  const recipient=getActiveRecipient();
  if(!recipient){
    setAddress('');
    setStatus(txt('noActiveInbox') + '. ' + txt('activateInbox'));
    renderPreview('', []);
    if(showNotice) showToast(txt('createFirst'));
    return;
  }
  try{
    const res=await fetch('/api/temp-mail/inbox/' + encodeURIComponent(recipient) + '?_=' + Date.now(), { cache:'no-store', headers:{'Cache-Control':'no-cache'} });
    const data=await res.json().catch(function(){ return {}; });
    if(!res.ok || !data.success) throw new Error(data.message || txt('inboxFailed'));
    setAddress(recipient);
    setStatus(txt('activeStatus') + ' <strong>' + esc(recipient) + '</strong>. ' + txt('activeStatusTailRefresh'));
    renderPreview(recipient, data.emails || []);
  }catch(error){
    if(showNotice) showToast(error.message || txt('inboxFailed'));
  }
}
function toggleFaq(btn){
  const item=btn.closest('.faq-item');
  const wasOpen=item.classList.contains('open');
  document.querySelectorAll('.faq-item').forEach(node => node.classList.remove('open'));
  if(!wasOpen) item.classList.add('open');
}

function splitAdCodes(code){return String(code||'').split('---AD---').map(function(x){return x.trim();}).filter(Boolean);}
function runAdScripts(box){Array.from(box.querySelectorAll('script')).forEach(function(oldScript){var s=document.createElement('script');Array.from(oldScript.attributes).forEach(function(a){s.setAttribute(a.name,a.value);});s.text=oldScript.text||oldScript.textContent||'';oldScript.parentNode.replaceChild(s,oldScript);});}
function prepareAdCode(code){var raw=String(code||'').trim();return raw?'<span class="homepage-ad-label">Advertisement</span><div class="homepage-ad-inner">'+raw+'</div>':'';}
function guardAdSlot(slot){if(!slot)return;setTimeout(function(){try{var hasFrame=slot.querySelector('iframe');var hasImg=slot.querySelector('img');var hasContainer=slot.querySelector('[id^="container-"]');if(hasContainer&&!hasContainer.children.length&&!hasFrame&&!hasImg){slot.classList.remove('active');slot.innerHTML='';}}catch(e){}},9000);}
function mountAdCode(slot,code,opts){if(!slot||!code)return;var codes=splitAdCodes(code);if(!codes.length)return;var i=0,rotate=opts&&opts.rotate&&codes.length>1,delay=Math.max(30000,Number(opts&&opts.interval||45)*1000);function draw(){slot.innerHTML=prepareAdCode(codes[i%codes.length]);slot.classList.add('active');runAdScripts(slot);guardAdSlot(slot);i++;}draw();if(slot.__adTimer)clearInterval(slot.__adTimer);if(rotate)slot.__adTimer=setInterval(draw,delay);}
async function loadHomepageAds(){try{const res=await fetch('/api/public/ads-config');const data=await res.json().catch(function(){return {};});const ads=data.ads_config||{};if(!ads.ads_enabled)return;setupHomepagePopunder(ads);if(!ads.homepage_ads_enabled)return;const opts={rotate:!!ads.ad_rotate_enabled,interval:Number(ads.ad_rotate_interval_seconds||45)};const flags=ads.homepage_slots||{},codes=ads.homepage_slot_codes||{},def=ads.homepage_ad_code||'';let usedDefault=false;[['top','homepageAdSlotTop'],['inbox','homepageAdSlotInbox'],['bottom','homepageAdSlotBottom']].forEach(function(pair){const key=pair[0],slot=document.getElementById(pair[1]);if(!slot||flags[key]===false)return;const specific=codes[key]||'';const code=specific||(!usedDefault?def:'');if(!code)return;if(!specific)usedDefault=true;mountAdCode(slot,code,opts);});}catch(error){}}
function initReveal(){
  const els=document.querySelectorAll('.reveal');
  if(!('IntersectionObserver' in window)){ els.forEach(el=>el.classList.add('visible')); return; }
  const io=new IntersectionObserver((entries)=>{ entries.forEach(entry => { if(entry.isIntersecting){ entry.target.classList.add('visible'); io.unobserve(entry.target); } }); }, {threshold:0.08});
  els.forEach(el=>io.observe(el));
}

window.goLogin=goLogin;
window.goDomains=goDomains;
window.doRandomGenerate=doRandomGenerate;
window.doCustomGenerate=doCustomGenerate;
window.setMode=setMode;
window.toggleDomainList=toggleDomainList;
window.pickDomain=pickDomain;
window.pickUserDomain=pickUserDomain;
window.filterUserDomains=filterUserDomains;
window.doCopy=doCopy;
window.doRefresh=doRefresh;
window.refreshAndScrollInbox=refreshAndScrollInbox;
window.scrollTo=scrollTo;
window.openMail=openMail;
window.closeMail=closeMail;
window.toggleFaq=toggleFaq;
window.copyAndClose=copyAndClose;
window.closeGenModal=closeGenModal;

(function(){
  function currentLang(){ return (localStorage.getItem('mailtemp.lang') || window.MAILTEMP_AUTO_LANG || 'id') === 'en' ? 'en' : 'id'; }
  function syncToggle(){
    var lang = currentLang();
    document.documentElement.setAttribute('lang', lang);
    document.querySelectorAll('[data-lang-toggle]').forEach(function(btn){
      btn.textContent = lang === 'en' ? 'ID' : 'EN';
      btn.setAttribute('aria-label', lang === 'en' ? 'Switch to Indonesian' : 'Switch to English');
    });
  }
  window.setMailtempLanguage = function(lang){
    var next = lang === 'en' ? 'en' : 'id';
    try { localStorage.setItem('mailtemp.lang', next); localStorage.setItem('mailtemp.lang.manual', '1'); } catch (error) {}
    fetch('/api/lang', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({lang:next})})
      .finally(function(){ window.location.href = next === 'en' ? '/en' : '/id'; });
  };
  document.addEventListener('click', function(event){
    var btn = event.target.closest && event.target.closest('[data-lang-toggle]');
    if(!btn) return;
    event.preventDefault();
    window.setMailtempLanguage(currentLang() === 'en' ? 'id' : 'en');
  });
  document.addEventListener('DOMContentLoaded', syncToggle);
})();

document.addEventListener('click', function(event){
  if(event.target && event.target.id === 'gen-modal'){ closeGenModal(); }
});
document.addEventListener('DOMContentLoaded', async function(){
  initReveal();
  loadHomepageAds();
  const params=new URLSearchParams(window.location.search);
  const fromQuery=(params.get('recipient') || '').trim();
  if(fromQuery) saveActiveRecipient(fromQuery);
  await loadPublicDomains();
  const active=getActiveRecipient();
  if(active){
    setAddress(active);
    setStatus(txt('activeStatus') + ' <strong>' + esc(active) + '</strong>. ' + txt('activeStatusTailRefresh'));
    renderPreview(active, []);
  } else {
    setAddress('');
    setStatus(txt('noActiveInbox') + '. ' + txt('activateInbox'));
    renderPreview('', []);
  }
  if(window.__homepageInboxTimer) {
    clearInterval(window.__homepageInboxTimer);
    window.__homepageInboxTimer = null;
  }
});
</script>
</body>
</html>
`;
};
