import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const source=rel=>fs.readFileSync(path.join(root,rel),'utf8');
test('public marketing route + login + original public invoice remain separate',()=>{
  const s=source('src/Franchise.jsx');
  assert.match(s,/window\.location\.pathname\.startsWith\('\/invoice\/'\)/);
  assert.match(s,/window\.location\.pathname==='\/'\?<LandingPage\/>/);
  assert.match(s,/className="mlm-brand-theme"/);
  assert.match(s,/window\.history\.replaceState\(\{\},'', '\/app'\)/);
});
test('landing page keeps admin-managed login, has no public signup and supports mobile navigation',()=>{
  const s=source('src/LandingPage.jsx');
  assert.match(s,/href="\/login"/);
  assert.match(s,/Accounts are created by our team/);
  assert.doesNotMatch(s,/href="\/signup"/);
  assert.match(s,/aria-expanded=\{menuOpen\}/);
  assert.match(source('src/landing.css'),/@media\(max-width:760px\)/);
});
test('WhatsApp enquiry message is user-confirmed, correct destination, validated, and no API lead storage',()=>{
  const s=source('src/LandingPage.jsx');
  assert.match(s,/SUPPORT='918789703395'/);
  assert.match(s,/digits\.length!==10/);
  assert.match(s,/encodeURIComponent\(text\)/);
  assert.match(s,/window\.open\(wa\(text\)/);
  assert.match(s,/window\.location\.assign\(wa\(text\)\)/);
  assert.doesNotMatch(s,/fetch\(/);
});
test('logo + browser favicon ship in public assets',()=>{
  for(const f of ['public/mlm-bill-logo.png','public/favicon.png'])assert.ok(fs.statSync(path.join(root,f)).size>500);
  assert.match(source('index.html'),/MLM BILL SOFTWARE/);
  assert.match(source('src/main-app.jsx'),/src="\/mlm-bill-logo\.png"/);
});
