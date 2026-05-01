#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const portalPath = path.join(root, 'portal.js');
const blogPath = path.join(root, 'services', 'blogService.js');
const homepagePath = path.join(root, 'views', 'homepage.js');

function backup(file) {
  if (!fs.existsSync(file)) return;
  const bak = file + '.terms-bak';
  if (!fs.existsSync(bak)) fs.copyFileSync(file, bak);
}

function read(file) {
  if (!fs.existsSync(file)) throw new Error('File not found: ' + file);
  return fs.readFileSync(file, 'utf8');
}

function write(file, content) {
  fs.writeFileSync(file, content, 'utf8');
}

function patchPortal() {
  backup(portalPath);
  let src = read(portalPath);

  const termsRenderLine = "app.get('/terms', (req, res) => res.send(renderWithLocale(req, () => renderLegalPage('terms'))));";
  const termsOldLine = "app.get('/terms-of-service', (req, res) => res.send(renderWithLocale(req, () => renderLegalPage('terms'))));";
  const termsRedirectLine = "app.get('/terms-of-service', (req, res) => res.redirect(301, '/terms'));";

  if (src.includes(termsOldLine)) {
    src = src.replace(termsOldLine, `${termsRenderLine}\n${termsRedirectLine}`);
  } else if (!src.includes("app.get('/terms'")) {
    const privacyLine = "app.get('/privacy-policy', (req, res) => res.send(renderWithLocale(req, () => renderLegalPage('privacy'))));";
    if (src.includes(privacyLine)) {
      src = src.replace(privacyLine, `${privacyLine}\n${termsRenderLine}\n${termsRedirectLine}`);
    } else {
      throw new Error('Could not find legal route block in portal.js');
    }
  }

  write(portalPath, src);
}

function patchBlogService() {
  if (!fs.existsSync(blogPath)) return;
  backup(blogPath);
  let src = read(blogPath);
  src = src.replace(/\/terms-of-service/g, '/terms');
  src = src.replace("['/', '/blog', '/privacy-policy', '/terms', '/contact', '/about']", "['/', '/blog', '/privacy-policy', '/terms', '/contact', '/about']");
  src = src.replace("['/', '/blog', '/privacy-policy', '/terms-of-service', '/contact', '/about']", "['/', '/blog', '/privacy-policy', '/terms', '/contact', '/about']");
  write(blogPath, src);
}

function patchHomepage() {
  if (!fs.existsSync(homepagePath)) return;
  backup(homepagePath);
  let src = read(homepagePath);
  src = src.replace(/\/terms-of-service/g, '/terms');
  write(homepagePath, src);
}

patchPortal();
patchBlogService();
patchHomepage();
console.log('[OK] Terms route fixed: /terms now renders Terms page, /terms-of-service redirects to /terms.');
