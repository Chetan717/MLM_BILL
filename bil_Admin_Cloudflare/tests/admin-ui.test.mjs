import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const text=readFileSync(new URL('../src/Admin.jsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/saas.css',import.meta.url),'utf8');
test('super admin has paginated accounts and manual payment lists',()=>{
 assert.match(text,/function AdminPager/);
 assert.match(text,/accounts\.slice\(\(actual-1\)\*size,actual\*size\)/);
 assert.match(text,/payments\.slice\(\(actual-1\)\*size,actual\*size\)/);
 assert.match(text,/\[10,25,50\]/);
});
test('admin navigation supports mobile drawer',()=>{
 assert.match(text,/saas-menu-trigger/);
 assert.match(text,/saas-menu-scrim/);
 assert.match(css,/\.saas-side\.mobile-open/);
});
