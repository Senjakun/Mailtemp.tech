const db = require('./databaseService');

const BLOG_TABLE = 'blog_posts';

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeSlug(value, fallback = '') {
  const raw = String(value || fallback || '')
    .trim()
    .toLowerCase()
    .replace(/['"]/g, '')
    .replace(/&/g, ' dan ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 140);
  return raw || ('artikel-' + Date.now());
}

function cleanStatus(value) {
  return String(value || 'draft').toLowerCase() === 'published' ? 'published' : 'draft';
}

function cleanLocale(value) {
  return String(value || 'id').toLowerCase() === 'en' ? 'en' : 'id';
}

function truncate(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trim() + '…' : text;
}

function plainTextFromContent(value) {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_>`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function markdownToHtml(input) {
  const lines = String(input || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let paragraph = [];
  let list = [];

  function flushParagraph() {
    if (!paragraph.length) return;
    out.push('<p>' + esc(paragraph.join(' ')).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>') + '</p>');
    paragraph = [];
  }

  function flushList() {
    if (!list.length) return;
    out.push('<ul>' + list.map((item) => '<li>' + esc(item) + '</li>').join('') + '</ul>');
    list = [];
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    if (/^###\s+/.test(line)) {
      flushParagraph(); flushList();
      out.push('<h3>' + esc(line.replace(/^###\s+/, '')) + '</h3>');
      continue;
    }
    if (/^##\s+/.test(line)) {
      flushParagraph(); flushList();
      out.push('<h2>' + esc(line.replace(/^##\s+/, '')) + '</h2>');
      continue;
    }
    if (/^#\s+/.test(line)) {
      flushParagraph(); flushList();
      out.push('<h2>' + esc(line.replace(/^#\s+/, '')) + '</h2>');
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      flushParagraph();
      list.push(line.replace(/^[-*]\s+/, ''));
      continue;
    }
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return out.join('\n');
}

function mysqlDate(date = new Date()) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function siteBase(req) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim() || 'https';
  const host = req.headers.host || 'mailtemp.tech';
  return proto + '://' + host;
}

function publicUrl(req, path) {
  return siteBase(req).replace(/\/+$/, '') + path;
}

async function ensureTables() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS blog_posts (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(190) NOT NULL UNIQUE,
      title VARCHAR(190) NOT NULL,
      excerpt TEXT NULL,
      content MEDIUMTEXT NOT NULL,
      content_html MEDIUMTEXT NULL,
      meta_title VARCHAR(190) NULL,
      meta_description VARCHAR(255) NULL,
      cover_image_url TEXT NULL,
      locale VARCHAR(8) NOT NULL DEFAULT 'id',
      author_name VARCHAR(120) NULL,
      status ENUM('draft','published') NOT NULL DEFAULT 'draft',
      published_at DATETIME NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_blog_status_published (status, published_at),
      INDEX idx_blog_locale_status (locale, status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  const alters = [
    "ALTER TABLE blog_posts ADD COLUMN content_html MEDIUMTEXT NULL",
    "ALTER TABLE blog_posts ADD COLUMN meta_title VARCHAR(190) NULL",
    "ALTER TABLE blog_posts ADD COLUMN meta_description VARCHAR(255) NULL",
    "ALTER TABLE blog_posts ADD COLUMN cover_image_url TEXT NULL",
    "ALTER TABLE blog_posts ADD COLUMN locale VARCHAR(8) NOT NULL DEFAULT 'id'",
    "ALTER TABLE blog_posts ADD COLUMN author_name VARCHAR(120) NULL",
    "ALTER TABLE blog_posts ADD COLUMN published_at DATETIME NULL"
  ];
  for (const sql of alters) {
    try { await db.query(sql); } catch (error) {
      if (error && error.code !== 'ER_DUP_FIELDNAME') console.warn('Blog alter skipped:', error.message);
    }
  }

  const count = await db.queryOne('SELECT COUNT(*) AS total FROM blog_posts');
  if (Number(count && count.total || 0) === 0) {
    await seedPosts();
  }
}

async function seedPosts() {
  const posts = [
    {
      title: 'Apa Itu Email Sementara dan Kapan Harus Dipakai?',
      slug: 'apa-itu-email-sementara',
      excerpt: 'Panduan dasar tentang email sementara, kapan cocok dipakai, dan batasan yang perlu dipahami sebelum menggunakan temp mail.',
      content: `# Apa Itu Email Sementara?

Email sementara adalah alamat email sekali pakai yang dapat dipakai untuk menerima pesan dalam waktu singkat. Biasanya email ini digunakan untuk menerima kode OTP, link verifikasi, atau pesan testing tanpa harus memakai inbox utama.

## Kapan cocok dipakai?

- Saat mencoba layanan baru yang belum kamu percaya penuh.
- Saat butuh verifikasi cepat untuk workflow testing.
- Saat ingin mengurangi spam di email utama.
- Saat developer perlu mengetes alur email aplikasi.

## Hal yang perlu diperhatikan

Email sementara cocok untuk kebutuhan cepat, tetapi tidak disarankan untuk akun penting seperti perbankan, akun kerja utama, atau akun yang perlu recovery jangka panjang. Gunakan alamat utama untuk layanan yang benar-benar penting.

Mailtemp menyediakan mode publik untuk kebutuhan cepat dan portal user untuk pengguna yang ingin memakai domain sendiri.`
    },
    {
      title: 'Cara Menggunakan Temp Mail untuk OTP dengan Aman',
      slug: 'cara-menggunakan-temp-mail-untuk-otp',
      excerpt: 'Tips memakai temp mail untuk OTP, verifikasi, dan testing agar tetap aman dan tidak mencampur inbox utama.',
      content: `# Cara Menggunakan Temp Mail untuk OTP

Temp mail membantu kamu menerima OTP tanpa membuka inbox pribadi. Alurnya sederhana: buat alamat email, salin alamatnya, gunakan untuk verifikasi, lalu tekan refresh inbox.

## Tips aman

- Jangan gunakan temp mail untuk akun penting.
- Hindari memasukkan data sensitif ke layanan yang belum dipercaya.
- Gunakan alamat berbeda untuk setiap percobaan.
- Hapus atau tinggalkan alamat setelah kebutuhan selesai.

## Untuk developer

Temp mail juga berguna untuk mengetes email onboarding, reset password, dan notifikasi aplikasi. Dengan domain sendiri, tim bisa membuat alamat uji yang lebih rapi dan mudah dikelola.`
    },
    {
      title: 'Temp Mail Publik vs Domain Email Sendiri',
      slug: 'temp-mail-publik-vs-domain-email-sendiri',
      excerpt: 'Perbedaan mode temp mail publik dan portal domain user, termasuk kapan harus upgrade ke Premium atau VIP.',
      content: `# Temp Mail Publik vs Domain Email Sendiri

Mode publik cocok untuk kebutuhan cepat. Kamu bisa membuat alamat acak atau custom dari domain publik yang tersedia. Tidak perlu login dan tidak perlu konfigurasi DNS.

## Domain sendiri

Jika kamu ingin kontrol lebih rapi, gunakan akun dan hubungkan domain milikmu. Dengan domain sendiri, alamat email terlihat lebih profesional untuk testing internal, workflow agency, atau tim developer.

## Kapan memakai VIP?

VIP cocok untuk penggunaan yang lebih serius: domain lebih banyak, prioritas support, request portal khusus, dan kebutuhan white-label ringan.`
    }
  ];

  for (const post of posts) {
    const now = mysqlDate();
    await db.query(
      `INSERT INTO blog_posts
       (slug, title, excerpt, content, content_html, meta_title, meta_description, locale, author_name, status, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)`,
      [
        post.slug,
        post.title,
        post.excerpt,
        post.content,
        markdownToHtml(post.content),
        post.title,
        truncate(post.excerpt, 155),
        'id',
        'Mailtemp Team',
        now
      ]
    );
  }
}

function cleanPostBody(body, existing = {}) {
  const title = String(body.title || existing.title || '').trim().slice(0, 190);
  const slug = normalizeSlug(body.slug || existing.slug, title);
  const content = String(body.content || existing.content || '').trim();
  const plain = plainTextFromContent(content);
  const excerpt = truncate(body.excerpt || existing.excerpt || plain, 260);
  const metaTitle = truncate(body.meta_title || body.metaTitle || existing.meta_title || title, 180);
  const metaDescription = truncate(body.meta_description || body.metaDescription || existing.meta_description || excerpt || plain, 240);
  const cover = String(body.cover_image_url || body.coverImageUrl || existing.cover_image_url || '').trim().slice(0, 1200);
  const author = String(body.author_name || body.authorName || existing.author_name || 'Mailtemp Team').trim().slice(0, 120);
  const status = cleanStatus(body.status || existing.status);
  const locale = cleanLocale(body.locale || existing.locale);
  if (!title) throw new Error('Judul artikel wajib diisi');
  if (!content) throw new Error('Isi artikel wajib diisi');
  return {
    title,
    slug,
    content,
    content_html: markdownToHtml(content),
    excerpt,
    meta_title: metaTitle,
    meta_description: metaDescription,
    cover_image_url: cover || null,
    author_name: author,
    status,
    locale,
    published_at: status === 'published' ? (existing.published_at || mysqlDate()) : null
  };
}

async function listPublicPosts(locale = null) {
  const params = [];
  let where = "WHERE status = 'published'";
  if (locale === 'id' || locale === 'en') {
    where += ' AND locale = ?';
    params.push(locale);
  }
  return db.query(`
    SELECT id, slug, title, excerpt, meta_title, meta_description, cover_image_url, locale, author_name, published_at, updated_at
    FROM blog_posts
    ${where}
    ORDER BY COALESCE(published_at, created_at) DESC, id DESC
    LIMIT 100
  `, params);
}

async function getPublicPost(slug) {
  return db.queryOne(`
    SELECT *
    FROM blog_posts
    WHERE slug = ? AND status = 'published'
    LIMIT 1
  `, [slug]);
}

function renderBlogLayout({ title, description, content, canonical, jsonLd = null }) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description || '')}">
  ${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description || '')}">
  <meta property="og:type" content="article">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <style>
    :root{--bg:#f4f8ff;--card:#fff;--text:#102033;--muted:#667085;--line:#dbe6f3;--blue:#3d74ff;--cyan:#20c7df}
    *{box-sizing:border-box} body{margin:0;font-family:Inter,Public Sans,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:linear-gradient(180deg,#f8fbff,#edf5ff);color:var(--text);line-height:1.68}
    a{color:inherit;text-decoration:none}.wrap{width:min(1040px,calc(100% - 28px));margin:0 auto}.top{padding:22px 0;display:flex;gap:16px;align-items:center;justify-content:space-between}.brand{font-weight:900;font-size:22px;color:#2563eb;letter-spacing:.02em}.nav{display:flex;gap:10px;flex-wrap:wrap}.nav a,.pill{border:1px solid var(--line);background:rgba(255,255,255,.72);border-radius:999px;padding:10px 14px;font-weight:800;color:#314158}.hero{padding:42px 0 26px}.hero h1{font-size:clamp(34px,5vw,60px);line-height:1.04;margin:0 0 14px}.hero p{font-size:18px;color:var(--muted);max-width:760px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin:26px 0 60px}.post{background:var(--card);border:1px solid var(--line);box-shadow:0 18px 45px rgba(31,59,96,.08);border-radius:24px;padding:22px;display:grid;gap:12px}.post h2{font-size:22px;line-height:1.22;margin:0}.post p{margin:0;color:var(--muted)}.article{background:var(--card);border:1px solid var(--line);box-shadow:0 18px 45px rgba(31,59,96,.08);border-radius:28px;padding:min(44px,6vw);margin:18px 0 70px}.article h1{font-size:clamp(32px,5vw,54px);line-height:1.05}.article h2{margin-top:34px;font-size:28px}.article h3{margin-top:28px;font-size:22px}.article p,.article li{font-size:17px;color:#243347}.meta{color:var(--muted);display:flex;gap:10px;flex-wrap:wrap}.footer{padding:30px 0;color:var(--muted);border-top:1px solid var(--line);display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
    .cta{display:inline-flex;align-items:center;gap:10px;background:linear-gradient(135deg,var(--blue),var(--cyan));color:white;border-radius:999px;padding:13px 18px;font-weight:900;box-shadow:0 14px 34px rgba(61,116,255,.28)}
    @media(max-width:860px){.grid{grid-template-columns:1fr}.top{align-items:flex-start;flex-direction:column}.article{border-radius:22px}.nav a{padding:8px 12px}}
  </style>
  ${jsonLd ? `<script type="application/ld+json">${jsonLd}</script>` : ''}
</head>
<body>
  <header class="wrap top"><a class="brand" href="/">MAILTEMP</a><nav class="nav"><a href="/blog">Blog</a><a href="/privacy-policy">Privacy Policy</a><a href="/terms">Terms</a><a href="/contact">Contact</a><a href="/about">About</a></nav></header>
  ${content}
  <footer class="wrap footer"><a href="/privacy-policy">Privacy Policy</a><span>•</span><a href="/terms">Terms</a><span>•</span><a href="/contact">Contact</a><span>•</span><a href="/about">About</a></footer>
</body>
</html>`;
}

function renderBlogIndex(req, posts) {
  const cards = posts.map((p) => `<a class="post" href="/blog/${esc(p.slug)}"><span class="pill">${esc(p.locale || 'id').toUpperCase()} · ${esc(p.published_at ? new Date(p.published_at).toLocaleDateString('id-ID') : '')}</span><h2>${esc(p.title)}</h2><p>${esc(p.excerpt || '')}</p><strong>Baca artikel →</strong></a>`).join('') || '<div class="post"><h2>Belum ada artikel</h2><p>Artikel akan tampil di sini setelah dipublish dari admin.</p></div>';
  const content = `<main class="wrap"><section class="hero"><span class="pill">Mailtemp Blog</span><h1>Artikel temp mail, privasi email, dan workflow verifikasi.</h1><p>Konten edukasi untuk pengguna Mailtemp sekaligus halaman SEO agar website terlihat lebih aktif dan bernilai.</p><a class="cta" href="/">⚡ Buat Email Sementara</a></section><section class="grid">${cards}</section></main>`;
  const jsonLd = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Blog', name: 'Mailtemp Blog', url: publicUrl(req, '/blog') });
  return renderBlogLayout({ title: 'Mailtemp Blog - Artikel Temp Mail dan Privasi Email', description: 'Artikel tentang email sementara, OTP, privasi inbox, dan penggunaan domain sendiri untuk temp mail.', canonical: publicUrl(req, '/blog'), content, jsonLd });
}

function renderBlogPost(req, post) {
  const published = post.published_at ? new Date(post.published_at).toLocaleDateString('id-ID') : '';
  const content = `<main class="wrap"><article class="article"><div class="meta"><a class="pill" href="/blog">← Blog</a><span class="pill">${esc(post.author_name || 'Mailtemp Team')}</span><span class="pill">${esc(published)}</span></div><h1>${esc(post.title)}</h1><p class="meta">${esc(post.excerpt || '')}</p>${post.cover_image_url ? `<img src="${esc(post.cover_image_url)}" alt="${esc(post.title)}" style="width:100%;border-radius:22px;margin:20px 0;border:1px solid var(--line)">` : ''}<div class="blog-body">${post.content_html || markdownToHtml(post.content)}</div></article></main>`;
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.meta_description || post.excerpt || '',
    author: { '@type': 'Organization', name: post.author_name || 'Mailtemp Team' },
    publisher: { '@type': 'Organization', name: 'Mailtemp' },
    datePublished: post.published_at || post.created_at,
    dateModified: post.updated_at || post.published_at || post.created_at,
    mainEntityOfPage: publicUrl(req, '/blog/' + post.slug)
  });
  return renderBlogLayout({ title: post.meta_title || post.title, description: post.meta_description || post.excerpt || '', canonical: publicUrl(req, '/blog/' + post.slug), content, jsonLd });
}

function renderAdminBlogPage() {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Admin Blog - Mailtemp</title>
  <style>
    :root{--bg:#eef4f8;--card:#fff;--text:#172033;--muted:#667085;--line:#dbe6f3;--blue:#3d74ff;--green:#16a34a;--red:#ef4444}
    *{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--bg);color:var(--text)}a{text-decoration:none;color:inherit}.wrap{width:min(1180px,calc(100% - 28px));margin:0 auto;padding:22px 0 60px}.top{display:flex;gap:14px;align-items:center;justify-content:space-between;margin-bottom:18px}.btn{border:0;border-radius:14px;padding:12px 16px;background:var(--blue);color:white;font-weight:800;cursor:pointer}.btn.soft{background:white;color:#233044;border:1px solid var(--line)}.btn.danger{background:var(--red)}.grid{display:grid;grid-template-columns:420px minmax(0,1fr);gap:18px}.card{background:white;border:1px solid var(--line);border-radius:22px;box-shadow:0 14px 36px rgba(31,59,96,.08);padding:20px}label{font-weight:800;display:block;margin:12px 0 7px}input,select,textarea{width:100%;border:1px solid var(--line);border-radius:14px;padding:12px;background:#fbfdff;color:var(--text)}textarea{min-height:260px;resize:vertical}.row{display:grid;grid-template-columns:1fr 1fr;gap:10px}.post{border:1px solid var(--line);border-radius:16px;padding:14px;margin-bottom:10px;background:#fbfdff}.muted{color:var(--muted)}.pill{display:inline-flex;padding:6px 10px;border-radius:999px;background:#eff6ff;color:#2563eb;font-weight:800;font-size:12px}.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.notice{margin:10px 0;font-weight:800}.ok{color:var(--green)}.bad{color:var(--red)}
    @media(max-width:920px){.grid{grid-template-columns:1fr}.row{grid-template-columns:1fr}.top{align-items:flex-start;flex-direction:column}}
  </style>
</head>
<body>
  <main class="wrap">
    <div class="top"><div><h1>Admin Blog</h1><p class="muted">Buat artikel SEO untuk blog Mailtemp. Artikel published otomatis masuk sitemap.</p></div><div class="actions"><a class="btn soft" href="/admin">Admin</a><a class="btn soft" href="/blog" target="_blank">Lihat Blog</a></div></div>
    <div id="notice" class="notice"></div>
    <section class="grid">
      <form id="postForm" class="card">
        <input type="hidden" id="postId">
        <h2 id="formTitle">Artikel Baru</h2>
        <label>Judul</label><input id="title" required placeholder="Contoh: Cara memakai temp mail untuk OTP">
        <label>Slug</label><input id="slug" placeholder="otomatis dari judul kalau kosong">
        <div class="row"><div><label>Status</label><select id="status"><option value="draft">Draft</option><option value="published">Published</option></select></div><div><label>Bahasa</label><select id="locale"><option value="id">Indonesia</option><option value="en">English</option></select></div></div>
        <label>Excerpt / ringkasan</label><textarea id="excerpt" style="min-height:84px" placeholder="Ringkasan pendek untuk SEO dan kartu blog"></textarea>
        <label>Meta Title</label><input id="metaTitle" placeholder="boleh kosong, pakai judul">
        <label>Meta Description</label><textarea id="metaDescription" style="min-height:84px" placeholder="deskripsi 150-160 karakter"></textarea>
        <label>Cover Image URL</label><input id="coverImageUrl" placeholder="opsional">
        <label>Isi Artikel</label><textarea id="content" required placeholder="# Heading&#10;&#10;Tulis artikel di sini. Pakai ## subheading dan - list."></textarea>
        <div class="actions"><button class="btn" type="submit">Simpan Artikel</button><button class="btn soft" type="button" id="resetBtn">Reset</button></div>
      </form>
      <div class="card"><h2>Daftar Artikel</h2><div id="postList" class="muted">Memuat...</div></div>
    </section>
  </main>
<script>
const $ = (id) => document.getElementById(id);
function notice(msg, ok=true){$('notice').textContent=msg;$('notice').className='notice '+(ok?'ok':'bad');}
async function api(url,opt){const r=await fetch(url,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},opt||{}));const d=await r.json().catch(()=>({}));if(r.status===401){location.href='/admin/login';throw new Error('Login admin dulu');}if(!r.ok||d.ok===false)throw new Error(d.message||'Request gagal');return d;}
function slugify(v){return String(v||'').toLowerCase().replace(/['"]/g,'').replace(/&/g,' dan ').replace(/[^a-z0-9]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'').slice(0,140);}
$('title').addEventListener('input',()=>{if(!$('postId').value&&!$('slug').value)$('slug').value=slugify($('title').value);});
function fill(p){$('postId').value=p.id||'';$('title').value=p.title||'';$('slug').value=p.slug||'';$('status').value=p.status||'draft';$('locale').value=p.locale||'id';$('excerpt').value=p.excerpt||'';$('metaTitle').value=p.meta_title||'';$('metaDescription').value=p.meta_description||'';$('coverImageUrl').value=p.cover_image_url||'';$('content').value=p.content||'';$('formTitle').textContent=p.id?'Edit Artikel #'+p.id:'Artikel Baru';scrollTo({top:0,behavior:'smooth'});}
function reset(){fill({});}
$('resetBtn').onclick=reset;
async function load(){const d=await api('/api/admin/blog/posts');const rows=d.posts||[];$('postList').innerHTML=rows.map(p=>'<article class="post"><div><span class="pill">'+p.status+'</span> <span class="pill">'+(p.locale||'id').toUpperCase()+'</span></div><h3>'+escapeHtml(p.title)+'</h3><p class="muted">'+escapeHtml(p.excerpt||'')+'</p><p class="muted">/'+escapeHtml(p.slug)+'</p><div class="actions"><button class="btn soft" data-edit="'+p.id+'">Edit</button><a class="btn soft" target="_blank" href="/blog/'+encodeURIComponent(p.slug)+'">Lihat</a><button class="btn danger" data-delete="'+p.id+'">Hapus</button></div></article>').join('')||'<p>Belum ada artikel.</p>';window.__posts=rows;}
function escapeHtml(v){return String(v==null?'':v).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
$('postForm').addEventListener('submit',async e=>{e.preventDefault();const body={title:$('title').value,slug:$('slug').value,status:$('status').value,locale:$('locale').value,excerpt:$('excerpt').value,meta_title:$('metaTitle').value,meta_description:$('metaDescription').value,cover_image_url:$('coverImageUrl').value,content:$('content').value};try{const id=$('postId').value;if(id) await api('/api/admin/blog/posts/'+id,{method:'PUT',body:JSON.stringify(body)});else await api('/api/admin/blog/posts',{method:'POST',body:JSON.stringify(body)});notice('Artikel tersimpan');reset();load();}catch(err){notice(err.message,false);}});
document.addEventListener('click',async e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');if(edit){const p=(window.__posts||[]).find(x=>String(x.id)===String(edit.dataset.edit));if(p)fill(p);}if(del&&confirm('Hapus artikel ini?')){try{await api('/api/admin/blog/posts/'+del.dataset.delete,{method:'DELETE'});notice('Artikel dihapus');load();}catch(err){notice(err.message,false);}}});
load().catch(err=>notice(err.message,false));
</script>
</body></html>`;
}

function init(app, deps = {}) {
  const requireAdmin = deps.requireAdmin || ((_req, res) => res.status(503).json({ ok: false, message: 'Admin service belum tersedia' }));
  ensureTables().then(() => console.log('✓ Blog schema ready')).catch((error) => console.error('✗ Blog schema setup failed:', error.message));

  app.get('/blog', async (req, res) => {
    try {
      const locale = req.query.lang === 'en' ? 'en' : (req.query.lang === 'id' ? 'id' : null);
      const posts = await listPublicPosts(locale);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(renderBlogIndex(req, posts));
    } catch (error) {
      console.error('Blog index error:', error);
      return res.status(500).send('Blog sedang tidak tersedia.');
    }
  });

  app.get('/blog/:slug', async (req, res) => {
    try {
      const slug = normalizeSlug(req.params.slug);
      const post = await getPublicPost(slug);
      if (!post) return res.status(404).send('Artikel tidak ditemukan.');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(renderBlogPost(req, post));
    } catch (error) {
      console.error('Blog post error:', error);
      return res.status(500).send('Artikel sedang tidak tersedia.');
    }
  });

  app.get('/admin/blog', requireAdmin, (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(renderAdminBlogPage());
  });

  app.get('/api/blog/posts', async (req, res) => {
    try {
      const posts = await listPublicPosts(req.query.lang);
      return res.json({ ok: true, posts });
    } catch (error) {
      return res.status(500).json({ ok: false, message: 'Gagal mengambil artikel' });
    }
  });

  app.get('/api/admin/blog/posts', requireAdmin, async (_req, res) => {
    try {
      const posts = await db.query(`SELECT * FROM blog_posts ORDER BY id DESC LIMIT 200`);
      return res.json({ ok: true, posts });
    } catch (error) {
      console.error('Admin blog list error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil artikel admin' });
    }
  });

  app.post('/api/admin/blog/posts', requireAdmin, async (req, res) => {
    try {
      const post = cleanPostBody(req.body || {});
      await db.query(
        `INSERT INTO blog_posts
         (slug, title, excerpt, content, content_html, meta_title, meta_description, cover_image_url, locale, author_name, status, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [post.slug, post.title, post.excerpt, post.content, post.content_html, post.meta_title, post.meta_description, post.cover_image_url, post.locale, post.author_name, post.status, post.published_at]
      );
      return res.status(201).json({ ok: true, message: 'Artikel berhasil dibuat' });
    } catch (error) {
      const duplicate = error && error.code === 'ER_DUP_ENTRY';
      return res.status(duplicate ? 409 : 400).json({ ok: false, message: duplicate ? 'Slug artikel sudah dipakai' : (error.message || 'Gagal membuat artikel') });
    }
  });

  app.put('/api/admin/blog/posts/:id', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const existing = await db.queryOne('SELECT * FROM blog_posts WHERE id = ? LIMIT 1', [id]);
      if (!existing) return res.status(404).json({ ok: false, message: 'Artikel tidak ditemukan' });
      const post = cleanPostBody(req.body || {}, existing);
      const result = await db.query(
        `UPDATE blog_posts SET slug=?, title=?, excerpt=?, content=?, content_html=?, meta_title=?, meta_description=?, cover_image_url=?, locale=?, author_name=?, status=?, published_at=? WHERE id=?`,
        [post.slug, post.title, post.excerpt, post.content, post.content_html, post.meta_title, post.meta_description, post.cover_image_url, post.locale, post.author_name, post.status, post.published_at, id]
      );
      if (!result.affectedRows) return res.status(404).json({ ok: false, message: 'Artikel tidak ditemukan' });
      return res.json({ ok: true, message: 'Artikel berhasil diperbarui' });
    } catch (error) {
      const duplicate = error && error.code === 'ER_DUP_ENTRY';
      return res.status(duplicate ? 409 : 400).json({ ok: false, message: duplicate ? 'Slug artikel sudah dipakai' : (error.message || 'Gagal memperbarui artikel') });
    }
  });

  app.delete('/api/admin/blog/posts/:id', requireAdmin, async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const result = await db.query('DELETE FROM blog_posts WHERE id = ?', [id]);
      if (!result.affectedRows) return res.status(404).json({ ok: false, message: 'Artikel tidak ditemukan' });
      return res.json({ ok: true, message: 'Artikel berhasil dihapus' });
    } catch (error) {
      return res.status(500).json({ ok: false, message: 'Gagal menghapus artikel' });
    }
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const posts = await listPublicPosts();
      const base = siteBase(req).replace(/\/+$/, '');
      const staticUrls = ['/', '/blog', '/privacy-policy', '/terms', '/contact', '/about'];
      const urls = staticUrls.map((u) => `<url><loc>${esc(base + u)}</loc><changefreq>weekly</changefreq><priority>${u === '/' ? '1.0' : '0.7'}</priority></url>`)
        .concat(posts.map((p) => `<url><loc>${esc(base + '/blog/' + p.slug)}</loc><lastmod>${new Date(p.updated_at || p.published_at || Date.now()).toISOString()}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`));
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      return res.send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
    } catch (error) {
      return res.status(500).send('sitemap unavailable');
    }
  });

  app.get('/robots.txt', (req, res) => {
    res.type('text/plain');
    return res.send(`User-agent: *\nAllow: /\nSitemap: ${siteBase(req).replace(/\/+$/, '')}/sitemap.xml\n`);
  });
}

module.exports = { init };
