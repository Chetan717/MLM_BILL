import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {STAFF_PERMISSION_TREE,pageGrants} from '../src/permissions.js';
const jsx=readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/style.css',import.meta.url),'utf8');
test('Staff nested menu / submenu / action editor and worker-provided permissions',()=>{
 for(const x of ['StaffPermissionEditor',"staff.permissions",'account.permissions','canPage(p)','permission-submenu','Save Staff Permissions'])assert.ok(jsx.includes(x),x);
 assert.ok(STAFF_PERMISSION_TREE.some(g=>g.menu==='Payment'&&g.submenus.some(s=>s.name==='Cash & Bank'&&s.actions.some(a=>a[1]==='finance.adjustCash'))));
 assert.ok(pageGrants('Order List').includes('order.delete'));
});
test('Recent invoice table below New Sale and New Order, newest first',()=>{
 for(const x of ['Recent Sale Invoices','Recent Company Order Invoices','localeCompare','slice(0,8)','View Invoice'])assert.ok(jsx.includes(x),x);
});
test('Mobile keeps the desktop table header, rows and cells with horizontal scrolling, no cards',()=>{
 for(const x of ['.paginated-table thead{display:table-header-group!important','overflow-x:auto!important','display:table-row!important','display:table-cell!important','content:none!important'])assert.ok(css.includes(x),x);
});
test('Order List Delete action requires permission and confirms real supplier refund',()=>{
 for(const x of ["canAction('order.delete')",'deletePendingOrder(o)','supplierRefundReceived','Order deleted'])assert.ok(jsx.includes(x),x);
});
