import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {recordPrintableDocument} from '../src/record-print.js';
const src=fs.readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
const adminIndex=new URL('../../admin-app/worker/index.js',import.meta.url);
const adminMigration=new URL('../../admin-app/migrations/0004_global_utr_registry.sql',import.meta.url);
const adminFixturesAvailable=fs.existsSync(adminIndex)&&fs.existsSync(adminMigration);
const server=adminFixturesAvailable?fs.readFileSync(adminIndex,'utf8'):'';
const migration=adminFixturesAvailable?fs.readFileSync(adminMigration,'utf8'):'';
test('Advance Bank UTR field required and Add New Customer form available',()=>{
 for(const piece of ['Bank UTR / Transaction Reference No. *','+ Add New Customer','Save & Select Customer','newCustomerMobile','newCustomerAddress'])assert.ok(src.includes(piece),piece);
});
test('Use Advance option only appears for a customer with available advance',()=>{
 assert.ok(src.includes('eligibleAdvance&&field(\'advancePaymentMode\''));
 assert.ok(src.includes('eligibleAdvance&&draft.advancePaymentMode'));
});
test('Full Invoice Return excludes per-product selector, restores delivered quantities once',()=>{
 assert.ok(src.includes('Full Invoice Return — all delivered pieces will be restored'));
 assert.ok(src.includes("commit('sale.refund'"));
 assert.ok(!src.includes("action('All Return'"));
 assert.ok(!src.includes("action('Confirm Return / Refund'"));
});
test('No Cancel or Delete actions in Sale/Purchase menus',()=>{
 assert.ok(!src.includes("['Cancel',()=>voidSale"));
 assert.ok(!src.includes("['Delete',()=>voidSale"));
 assert.ok(!src.includes("['Cancel',()=>voidOrder"));
 assert.ok(!src.includes("['Delete',()=>voidPurchase"));
 assert.ok(!src.includes("action('Cancel',close"));
});
test('Bank UTR unique across tenants is protected by transactional D1 constraint',{skip:!adminFixturesAvailable},()=>{
 assert.match(migration,/normalized_utr TEXT PRIMARY KEY/);
 assert.match(server,/INSERT INTO payment_utr_registry/);
 assert.match(server,/UTR Already Used/);
});
test('Advance Receipt prints franchise details, owner, GST, email, logo, and customer address',()=>{
 const doc=recordPrintableDocument({type:'Advance Payment Receipt',title:'Advance Payment Receipt',reference:'ADV-7',date:'2026-11-07',contact:'Ravi',mobile:'9999999999',fields:[['Customer Address','Bihar'],['Bank UTR','UTR12345']]},{profile:{franchiseName:'Adhishree',ownerName:'Mr Kumar',address:'Patna',mobile:'9898989898',gst:'10AAA1234A1Z5',email:'contact@example.com',logo:'/api/files/abc'},printing:{showLogo:true}});
 for(const text of ['Adhishree','Mr Kumar','Patna','10AAA1234A1Z5','contact@example.com','Bihar','ADV-7'])assert.ok(doc.includes(text),text);
});
