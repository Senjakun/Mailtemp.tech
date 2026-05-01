function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function json(value) {
  return JSON.stringify(value == null ? '' : value);
}

const PAGES = {
  privacy: {
    path: '/privacy-policy',
    title: 'Privacy Policy',
    eyebrow: 'Legal',
    lead: 'How Mailtemp handles temporary email data, cookies, advertising, and basic service logs.',
    sections: [
      ['Temporary email data', 'Mailtemp provides temporary email tools for OTP, testing, and privacy workflows. Messages received by public temp mail and user portal mailboxes are stored only as needed to display the inbox and are automatically cleaned according to the active retention policy.'],
      ['Cookies and local storage', 'Mailtemp may use cookies, browser localStorage, or similar technologies to keep language choices, active temporary addresses, login sessions, ad frequency controls, and basic product preferences.'],
      ['Advertising partners', 'Mailtemp may display advertising from third-party networks such as Adsterra and, when enabled, Google AdSense. These partners may use cookies or similar identifiers to measure performance, limit frequency, prevent abuse, and show relevant ads according to their own policies.'],
      ['Logs and security', 'We may process basic technical data such as IP address, user agent, timestamps, request paths, and abuse signals to keep the service stable, prevent spam, and protect users. Email body content is not intended to be used for advertising targeting.'],
      ['Your choices', 'You can use browser controls to clear cookies/localStorage or limit personalized advertising. If you contact support, include only information needed to help with the issue.']
    ]
  },
  terms: {
    path: '/terms-of-service',
    title: 'Terms of Service',
    eyebrow: 'Rules',
    lead: 'The acceptable-use rules for Mailtemp public temp mail, dashboard accounts, and user portals.',
    sections: [
      ['Allowed use', 'Mailtemp is intended for receiving temporary emails, OTP, account verification messages, testing, and privacy-friendly workflows. You are responsible for how you use any address generated or managed through the service.'],
      ['Prohibited use', 'Do not use Mailtemp for spam, phishing, fraud, malware, harassment, illegal transactions, account abuse, credential theft, or activity that violates laws or third-party platform rules.'],
      ['Accounts and domains', 'Users are responsible for domains they connect, DNS records they configure, and activity that happens through their portal. Mailtemp may suspend accounts or domains that create operational, legal, security, or abuse risk.'],
      ['Temporary nature', 'Temporary inboxes are not permanent storage. Messages, attachments, pending deposit requests, and related data may be cleaned automatically. Do not rely on Mailtemp as your only copy of important information.'],
      ['Billing and plans', 'Deposits add account balance. Premium or VIP plans may be purchased from balance or manual payment where available. Manual payments may require admin review and confirmation.']
    ]
  },
  contact: {
    path: '/contact',
    title: 'Contact Us',
    eyebrow: 'Support',
    lead: 'Contact Mailtemp for support, deposit confirmation, abuse reports, or general questions.',
    sections: [
      ['Support and deposit confirmation', 'For payment confirmation, include your account email, payment method, nominal amount, transfer time, and reference number if available. If WhatsApp support is configured, use the WhatsApp button on this page or inside the dashboard.'],
      ['Abuse reports', 'For abuse or takedown requests, include the temporary email address, domain, message headers if available, timestamp, and a clear description of the issue.'],
      ['Response time', 'We try to respond as soon as possible. Premium and VIP users may receive priority handling according to their plan benefits.']
    ],
    contact: true
  },
  about: {
    path: '/about',
    title: 'About Mailtemp',
    eyebrow: 'About',
    lead: 'Mailtemp is a temporary email and privacy utility platform for OTP, verification, and testing workflows.',
    sections: [
      ['What Mailtemp does', 'Mailtemp helps visitors generate temporary email addresses without login, while registered users can manage their own domains and use a dedicated temp mail portal.'],
      ['Why it exists', 'The service is designed to reduce inbox clutter, separate testing workflows from personal email, and provide practical privacy utilities such as 2FA, address, and password tools.'],
      ['Plans', 'Free users can start with basic domain and portal features. Premium and VIP plans add larger limits, cleaner portal experience, and business-oriented features such as child temp mail or custom portal support by request.'],
      ['Responsible use', 'Mailtemp is not built for abuse, spam, fraud, phishing, or illegal activities. We may restrict access when usage harms the platform or other services.']
    ]
  }
};

function renderLegalPage(kind = 'privacy') {
  const page = PAGES[kind] || PAGES.privacy;
  const lang = global.__MAILTEMP_RENDER_LANG === 'en' ? 'en' : 'id';
  const canonical = page.path;
  const sectionHtml = page.sections.map(([heading, text]) => `
    <section class="legal-section">
      <h2>${esc(heading)}</h2>
      <p>${esc(text)}</p>
    </section>`).join('');
  const contactBox = page.contact ? `
    <section class="legal-contact-card">
      <h2>Contact channels</h2>
      <p>Gunakan kontak resmi di bawah untuk bantuan, konfirmasi deposit, dan laporan penyalahgunaan.</p>
      <div class="contact-line"><strong>Email support:</strong> <a id="legalEmailText" href="mailto:support@mailtemp.tech">support@mailtemp.tech</a></div>
      <div class="contact-line" id="legalWaText" style="display:none"><strong>WhatsApp:</strong> <span>tersedia untuk konfirmasi deposit dan bantuan cepat</span></div>
      <div class="legal-actions">
        <a class="legal-btn" id="legalEmailLink" href="mailto:support@mailtemp.tech">Kirim Email</a>
        <a class="legal-btn primary" id="legalWaLink" href="#" style="display:none" target="_blank" rel="noopener">Chat WhatsApp CS</a>
      </div>
    </section>` : '';
  return `<!DOCTYPE html>
<html lang="${esc(lang)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(page.title)} - mailtemp.tech</title>
  <meta name="description" content="${esc(page.lead)}" />
  <link rel="canonical" href="${esc(canonical)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <style>
    *{box-sizing:border-box} body{margin:0;font-family:'Public Sans',system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#eef4f8;color:#1e293b} a{text-decoration:none;color:inherit}.wrap{width:min(980px,calc(100% - 32px));margin:0 auto}.legal-nav{position:sticky;top:0;z-index:5;background:rgba(255,255,255,.88);backdrop-filter:blur(14px);border-bottom:1px solid rgba(15,23,42,.08)}.legal-nav-inner{height:68px;display:flex;align-items:center;gap:12px}.brand{display:flex;align-items:center;gap:10px;font-weight:800}.brand-mark{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:linear-gradient(135deg,#4f7cff,#20c7e7);color:#fff}.nav-spacer{flex:1}.nav-link{font-weight:700;color:#475569;padding:10px 12px;border-radius:12px}.nav-link:hover{background:#eaf3f8}.hero{padding:54px 0 24px}.hero-card{background:#fff;border:1px solid rgba(15,23,42,.08);box-shadow:0 20px 54px rgba(15,23,42,.08);border-radius:28px;padding:34px}.eyebrow{display:inline-flex;border-radius:999px;background:#e0f2fe;color:#0369a1;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:8px 12px}.hero h1{font-size:clamp(2rem,7vw,4rem);letter-spacing:-.06em;margin:18px 0 12px}.hero p,.legal-section p,.legal-contact-card p{color:#64748b;line-height:1.8;font-size:16px}.legal-grid{display:grid;gap:18px;padding-bottom:54px}.legal-section,.legal-contact-card{background:#fff;border:1px solid rgba(15,23,42,.08);box-shadow:0 12px 30px rgba(15,23,42,.05);border-radius:22px;padding:24px}.legal-section h2,.legal-contact-card h2{margin:0 0 10px;font-size:22px}.contact-line{margin:10px 0;color:#475569;line-height:1.7}.contact-line a{color:#0369a1;font-weight:800}.legal-actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:18px}.legal-btn{display:inline-flex;min-height:46px;align-items:center;justify-content:center;border-radius:14px;padding:0 18px;font-weight:800;background:#f1f5f9;color:#334155}.legal-btn.primary{background:linear-gradient(135deg,#25d366,#128c7e);color:#fff}.footer{border-top:1px solid rgba(15,23,42,.08);padding:24px 0;color:#64748b}.footer-links{display:flex;flex-wrap:wrap;gap:14px;margin-bottom:10px;font-weight:700}.footer-links a{color:#334155}.wa-float{position:fixed;right:18px;bottom:18px;z-index:50;display:none;align-items:center;gap:10px;min-height:48px;border-radius:999px;padding:0 16px;background:#25d366;color:white;font-weight:800;box-shadow:0 16px 34px rgba(37,211,102,.26)}@media(max-width:640px){.legal-nav-inner{height:auto;min-height:64px;padding:10px 0;flex-wrap:wrap}.nav-link{font-size:13px;padding:8px}.hero{padding-top:28px}.hero-card{padding:24px;border-radius:22px}.legal-section,.legal-contact-card{padding:20px}.wa-float span{display:none}.wa-float{width:52px;height:52px;justify-content:center;padding:0}}
  </style>
</head>
<body>
  <nav class="legal-nav"><div class="wrap legal-nav-inner"><a class="brand" href="/"><span class="brand-mark">M</span><span>mailtemp.tech</span></a><div class="nav-spacer"></div><a class="nav-link" href="/privacy-policy">Privacy</a><a class="nav-link" href="/terms-of-service">Terms</a><a class="nav-link" href="/contact">Contact</a><a class="nav-link" href="/about">About</a></div></nav>
  <main>
    <section class="hero"><div class="wrap"><div class="hero-card"><span class="eyebrow">${esc(page.eyebrow)}</span><h1>${esc(page.title)}</h1><p>${esc(page.lead)}</p></div></div></section>
    <div class="wrap legal-grid">${sectionHtml}${contactBox}</div>
  </main>
  <footer class="footer"><div class="wrap"><div class="footer-links"><a href="/privacy-policy">Privacy Policy</a><a href="/terms-of-service">Terms of Service</a><a href="/contact">Contact</a><a href="/about">About</a><a href="/">Temp Mail</a></div><div>mailtemp.tech — temporary email and privacy utilities.</div></div></footer>
  <a class="wa-float" id="waFloat" href="#" target="_blank" rel="noopener">💬 <span>CS WhatsApp</span></a>
  <script>
    window.MAILTEMP_AUTO_LANG=${json(lang)};
    function safePhone(v){return String(v||'').replace(/[^0-9]/g,'');}
    function waUrl(number,message){var raw=String(number||'').trim();if(!raw)return'';var lower=raw.toLowerCase();var msg=message?String(message):'';function addMsg(url){if(!msg)return url;return url+(url.indexOf('?')<0?'?':'&')+'text='+encodeURIComponent(msg);}if(lower.indexOf('http://')===0||lower.indexOf('https://')===0)return addMsg(raw);if(lower.indexOf('wa.me/')===0)return addMsg('https://'+raw);var cleaned='';for(var i=0;i<raw.length;i++){var ch=raw.charAt(i);if(ch==='+'&&cleaned==='')continue;if(ch>' ')cleaned+=ch;}var phone='',target='';for(var j=0;j<cleaned.length;j++){var c=cleaned.charAt(j);if(c>='0'&&c<='9')phone+=c;if((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c==='_'||c==='.'||c==='-')target+=c;}target=phone||target;if(!target)return'';return 'https://wa.me/'+target+(msg?'?text='+encodeURIComponent(msg):'');}
    fetch('/api/public/contact-config?_='+Date.now(), {cache:'no-store'}).then(function(r){return r.json();}).then(function(d){var c=d&&d.contact_config||{};var email=(c.support_email||'support@mailtemp.tech').trim();var emailLink=document.getElementById('legalEmailLink'),emailText=document.getElementById('legalEmailText');if(emailLink)emailLink.href='mailto:'+email;if(emailText){emailText.href='mailto:'+email;emailText.textContent=email;}var url=waUrl(c.whatsapp_number,c.whatsapp_message||'Halo Mailtemp, saya butuh bantuan.');var wa=document.getElementById('waFloat'),legalWa=document.getElementById('legalWaLink'),legalWaText=document.getElementById('legalWaText');if(url){if(wa){wa.href=url;wa.style.display='inline-flex';}if(legalWa){legalWa.href=url;legalWa.style.display='inline-flex';}if(legalWaText){legalWaText.style.display='block';}}}).catch(function(){});
  </script>
</body>
</html>`;
}

module.exports = { renderLegalPage };
