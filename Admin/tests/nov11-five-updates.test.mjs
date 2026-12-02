import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {executeCommand,balanceFor,allowed} from '../worker/business.js';
import {STAFF_PERMISSION_TREE, normalizeStaffGrants,pageGrants} from '../worker/permissions.js';
const owner={id:'o',name:'Owner',role:'owner'}, at=Date.parse('2026-11-11T14:30:00+05:30');
const blank=()=>({customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:2000,bankOpening:2000,profiles:{fr1:{franchiseName:'Test'}}});
const cmd=(s,action,p,actor=owner)=>executeCommand(s,action,p,actor,at).data;
const product=(s)=>cmd(s,'product.add',{name:'Juice',sale:600,purchase:500,stock:10});
test('Granular permissions allow only selected Cash/Bank actions, not sibling actions',()=>{
 const staff={id:'cashier',name:'Cashier',role:'cashier',permissions:['view.finance','finance.addCash']};
 let s=blank();
 assert.equal(allowed('cashier','finance.manual',staff.permissions),true);
 s=cmd(s,'finance.manual',{kind:'MANUAL_ADD',mode:'Cash',amount:100,reason:'Owner contribution'},staff);
 assert.deepEqual(balanceFor(s),{cash:2100,bank:2000});
 assert.throws(()=>cmd(s,'finance.manual',{kind:'MANUAL_ADD',mode:'Bank',amount:50,reason:'Not allowed'},staff),/Not permitted for this Cash\/Bank option/);
 assert.throws(()=>cmd(s,'finance.manual',{kind:'MANUAL_ADJUSTMENT',mode:'Cash',direction:'Decrease',amount:30,reason:'Not allowed'},staff),/Not permitted/);
 assert.throws(()=>cmd(s,'staff.permissions',{staffId:'none',permissions:['finance.addCash']},staff),/permission/);
});
test('Staff owner can save action-level permissions and reject unknown actions',()=>{
 let s=blank();s.staff.push({id:'staff-1',role:'cashier',name:'Ali',status:'Active'});
 s=cmd(s,'staff.permissions',{staffId:'staff-1',permissions:['view.finance','finance.adjustBank','order.delete']});
 assert.deepEqual(s.staff[0].permissions,['view.finance','finance.adjustBank','order.delete']);
 assert.equal(s.audit[0].action,'staff.permissions');
 assert.throws(()=>cmd(s,'staff.permissions',{staffId:'staff-1',permissions:['database.delete']}),/Unsupported staff permission/);
 assert.ok(STAFF_PERMISSION_TREE.some(x=>x.menu==='Payment'));
 assert.ok(pageGrants('Cash & Bank').includes('finance.adjustBank'));
 assert.deepEqual(normalizeStaffGrants(['view.sale','view.sale']),['view.sale']);
});
test('Order List delete reverses outgoing supplier payment once to same sources after real refund',()=>{
 let s=product(blank());const p=s.products[0];
 s=cmd(s,'order.create',{companyName:'Supplier',companyMobile:'9999999999',items:[{productId:p.id,qty:3}],payment:1000,mode:'Cash'});
 const o=s.orders[0];s=cmd(s,'company.dues.receive',{orderId:o.id,amount:500,mode:'Bank',utr:'ORDREF5001'});
 assert.deepEqual(balanceFor(s),{cash:1000,bank:1500});
 assert.throws(()=>cmd(s,'order.delete',{orderId:o.id}),/confirm actual supplier refund/);
 assert.equal(s.orders[0].status,'Ordered');
 s=cmd(s,'order.delete',{orderId:o.id,supplierRefundReceived:true,reason:'Supplier returned funds'});
 assert.deepEqual(balanceFor(s),{cash:2000,bank:2000});
 assert.equal(s.orders[0].status,'Deleted');
 assert.equal(s.orderRefunds.length,2);
 assert.deepEqual(s.orderRefunds.map(x=>[x.mode,x.amount]).sort(),[['Bank',500],['Cash',1000]]);
 assert.throws(()=>cmd(s,'order.delete',{orderId:o.id,supplierRefundReceived:true}),/without any received stock/);
});
test('Received purchase order cannot be deleted and physical stock stays correct',()=>{
 let s=product(blank());const p=s.products[0];
 s=cmd(s,'order.create',{companyName:'Supplier',companyMobile:'9999999999',items:[{productId:p.id,qty:1}],payment:0,mode:'Cash'});
 const id=s.orders[0].id;
 s=cmd(s,'purchase.receive',{orderId:id,companyInvoice:'CMP101',lines:[{productId:p.id,good:1,leak:0}]});
 const stock=s.products[0].stock;
 assert.throws(()=>cmd(s,'order.delete',{orderId:id}),/without any received stock/);
 assert.equal(s.products[0].stock,stock);
});
test('0005 migration maintains old staff roles and adds optional permission_json',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE staff_roles (user_id TEXT PRIMARY KEY,role TEXT NOT NULL);');
 db.exec("INSERT INTO users(id) VALUES('u1'); INSERT INTO staff_roles(user_id,role) VALUES('u1','cashier');");
 db.exec(readFileSync(new URL('../migrations/0005_staff_granular_permissions.sql',import.meta.url),'utf8'));
 assert.equal(db.prepare('SELECT permissions_json FROM staff_roles WHERE user_id=?').get('u1').permissions_json,null);
 db.prepare('UPDATE staff_roles SET permissions_json=? WHERE user_id=?').run(JSON.stringify(['view.sale']),'u1');
 assert.equal(JSON.parse(db.prepare('SELECT permissions_json FROM staff_roles WHERE user_id=?').get('u1').permissions_json)[0],'view.sale');
 db.close();
});
test('Bank UTR diagnostics and staff permission guardrails exist before deploy',()=>{
 const index=readFileSync(new URL('../worker/index.js',import.meta.url),'utf8');
 for(const x of ["migration0004Applied",'registryTableFound',"normalizeStaffGrants(JSON.parse(auth.permissions_json))",'staff.permissions',"Not permitted for this action",'payment_utr_registry'])assert.ok(index.includes(x),x);
});
test('Super Admin has on-demand, read-only Bank UTR migration status check',()=>{
 const src=readFileSync(new URL('../src/Admin.jsx',import.meta.url),'utf8');
 assert.ok(src.includes('Check Bank UTR Setup (0004)'));
 assert.ok(src.includes('/api/admin/diagnostics'));
 assert.ok(src.includes('migration0004Applied'));
});
