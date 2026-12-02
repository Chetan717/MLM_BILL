import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
test('customer-facing header has no Cloudflare/D1 labels or sign-out toolbar',()=>{
  const frame=read('../src/Franchise.jsx');
  const app=read('../src/main-app.jsx');
  assert.doesNotMatch(frame,/saas-status|Cloudflare D1/);
  assert.doesNotMatch(app,/● CLOUD STORAGE|Cloudflare D1 Storage|License Managed by SaaS Admin/);
  assert.match(app,/profile-actions/);
  assert.match(app,/onClick=\{onLogout\}/);
});
test('all franchise table lists use paginated rows, filter-specific reset and rows-per-page',()=>{
  const app=read('../src/main-app.jsx');
  assert.match(app,/function PaginatedTable/);
  assert.match(app,/rows\.slice\(pg\.start,pg\.start\+pg\.pageSize\)/);
  assert.match(app,/\[page,filter,dateFrom,dateTo,tab\]\.join/);
  assert.match(app,/\[10,25,50\]/);
  assert.match(app,/function PaginatedCards/);
});
test('mobile drawer and card-like tables in responsive styles',()=>{
  const app=read('../src/main-app.jsx');
  const style=read('../src/style.css');
  assert.match(app,/mobile-scrim/);
  assert.match(app,/aria-expanded=\{sidebar\}/);
  assert.match(style,/\.paginated-table tbody tr td:before/);
  assert.match(style,/@media\(max-width:640px\)/);
  assert.match(style,/height:100dvh/);
});
