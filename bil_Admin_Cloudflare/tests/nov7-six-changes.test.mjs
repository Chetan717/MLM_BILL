import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,reportSnapshot,balanceFor,utrEntries,availableAdvance} from '../worker/business.js';
const actor={id:'owner',name:'Owner',role:'owner'};
const when=Date.parse('2026-11-07T11:30:00+05:30');
const blank=()=>({companies:[],franchises:[{id:'fr1'}],customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:0,bankOpening:0,manualEntries:[],quotations:[],profiles:{fr1:{franchiseName:'Store'}}});
const run=(s,a,p)=>executeCommand(s,a,p,actor,when).data;
function setup(){let s=blank();s=run(s,'finance.opening',{cash:10000,bank:10000});s=run(s,'customer.add',{name:'Ravi',mobile:'9876543210',address:'Patna'});s=run(s,'customer.add',{name:'Seema',mobile:'9123456780',address:'Gaya'});s=run(s,'product.add',{name:'Juice',sale:100,purchase:50,stock:20});return s;}
test('Bank Advance UTR required, existing Advance Receipt number shown on duplicate Sale UTR',()=>{
 let s=setup();const c=s.customers[0],p=s.products[0];
 assert.throws(()=>run(s,'advance.receive',{customerId:c.id,amount:1000,mode:'Bank'}),/UTR/);
 s=run(s,'advance.receive',{customerId:c.id,amount:1000,mode:'Bank',utr:'UTR123456789'});
 assert.equal(s.advanceReceipts[0].utr,'UTR123456789');
 assert.throws(()=>run(s,'sale.create',{customerName:c.name,mobile:c.mobile,items:[{productId:p.id,qty:1}],online:100,utr:'utr123456789'}),/UTR Already Used - Advance Receipt ADV-/);
 assert.throws(()=>run(s,'company.dues.receive',{orderId:'no-order',amount:1,mode:'Bank',utr:'UTR123456789'}),/Order not found/);
 assert.throws(()=>run(s,'order.create',{companyName:'Supplier',companyMobile:'9999999999',items:[{productId:p.id,qty:2}],payment:50,mode:'Bank',utr:'UTR123456789'}),/UTR Already Used - Advance Receipt ADV-/);
 assert.equal(utrEntries(s).find(x=>x.key==='UTR123456789').ref,s.advanceReceipts[0].id);
});
test('Duplicate Bank UTR stops across Sale, Dues, Purchase and company dues; correction keeps old UTR reserved',()=>{
 let s=setup(),p=s.products[0];
 s=run(s,'sale.create',{customerName:'Ravi',mobile:'9876543210',items:[{productId:p.id,qty:5}],online:200,utr:'UTRSALE111'});const invoice=s.invoices[0].id;
 assert.throws(()=>run(s,'dues.receive',{invoiceId:invoice,online:100,utr:'UTRSALE111'}),/UTR Already Used - Invoice/);
 s=run(s,'order.create',{companyName:'Supplier',companyMobile:'9999999999',items:[{productId:p.id,qty:3}],mode:'Bank',payment:50,utr:'UTRORDER222'});
 assert.throws(()=>run(s,'dues.receive',{invoiceId:invoice,online:100,utr:'UTRORDER222'}),/UTR Already Used - Purchase Order/);
 s=run(s,'company.dues.receive',{orderId:s.orders[0].id,mode:'Bank',amount:20,utr:'UTRCOMP333'});
 assert.throws(()=>run(s,'dues.receive',{invoiceId:invoice,online:100,utr:'UTRCOMP333'}),/UTR Already Used - Company Dues Receipt/);
 s=run(s,'payment.correct',{paymentId:s.payments[0].id,mode:'Bank',utr:'UTRNEW4444',amount:200,reason:'Bank corrected'});
 assert.throws(()=>run(s,'dues.receive',{invoiceId:invoice,online:100,utr:'UTRSALE111'}),/UTR Already Used/);
});
test('Advance can only be allocated to same customer with available balance, cannot double credit collection',()=>{
 let s=setup(),c=s.customers[0],p=s.products[0];
 s=run(s,'advance.receive',{customerId:c.id,amount:300,mode:'Bank',utr:'UTRADV0005'});const adv=s.advanceReceipts[0].id;
 assert.throws(()=>run(s,'sale.create',{customerName:'Seema',mobile:'9123456780',items:[{productId:p.id,qty:4}],advances:[{receiptId:adv,amount:100}]}),/different customer/);
 s=run(s,'sale.create',{customerName:'Ravi',mobile:'9876543210',items:[{productId:p.id,qty:2}],advances:[{receiptId:adv,amount:200}]});
 assert.equal(availableAdvance(s,adv),100);assert.equal(reportSnapshot(s).totalPaymentReceived,300);
 s=run(s,'sale.create',{customerName:'Ravi',mobile:'9876543210',items:[{productId:p.id,qty:1}],advances:[{receiptId:adv,amount:100}]});
 assert.equal(availableAdvance(s,adv),0);assert.equal(reportSnapshot(s).totalPaymentReceived,300);
 assert.throws(()=>run(s,'sale.create',{customerName:'Ravi',mobile:'9876543210',items:[{productId:p.id,qty:1}],advances:[{receiptId:adv,amount:1}]}),/available receipt/);
});
test('Full Return ignores old partial selection and restores delivered stock once, closes pending and reverses reports',()=>{
 let s=setup(),p=s.products[0];
 s=run(s,'sale.create',{customerName:'Ravi',mobile:'9876543210',items:[{productId:p.id,qty:10}],cash:500});const id=s.invoices[0].id;
 s=run(s,'delivery.confirm',{invoiceId:id,deliveryCode:s.invoices.find(i=>i.id===id)?.deliveryCode,recipientName:'Ravi',lines:[6]});assert.equal(s.products[0].stock,14);
 s=run(s,'return.create',{invoiceId:id,type:'Refund',lines:[{productId:p.id,qty:1}],payoutMode:'Cash',refundDisbursed:true,reason:'Full return'});
 assert.equal(s.products[0].stock,20);assert.equal(s.invoices[0].status,'Refunded');
 assert.deepEqual([reportSnapshot(s).totalSale,reportSnapshot(s).customerDues,reportSnapshot(s).pendingDelivery,reportSnapshot(s).totalPaymentReceived],[0,0,0,0]);
 assert.equal(balanceFor(s).cash,10000);
 assert.equal(s.invoiceRefundHistory[0].returnedGoods[0].good,6);
 assert.throws(()=>run(s,'return.create',{invoiceId:id,reason:'Retry',refundDisbursed:true,payoutMode:'Cash'}),/cancelled|deleted/);
});
test('Cancel / Delete commands are disabled at the server, without deleting audit records',()=>{
 let s=setup(),p=s.products[0];s=run(s,'sale.create',{customerName:'Ravi',mobile:'9876543210',items:[{productId:p.id,qty:1}]});
 assert.throws(()=>run(s,'sale.void',{invoiceId:s.invoices[0].id,mode:'Cancel'}),/disabled/);
 assert.throws(()=>run(s,'order.void',{orderId:'x',mode:'Delete'}),/disabled/);
 assert.throws(()=>run(s,'purchase.void',{purchaseId:'x',mode:'Cancel'}),/disabled/);
 assert.equal(s.invoices.length,1);
});
test('Customer add during Advance receive saves master and links receipt to selected customer',()=>{
 let s=setup();s=run(s,'customer.add',{name:'Kumar',mobile:'9898989898',address:'Jehanabad'});const c=s.customers.find(x=>x.mobile==='9898989898');
 s=run(s,'advance.receive',{customerId:c.id,amount:100,mode:'Cash'});
 assert.equal(s.advanceReceipts[0].customerId,c.id);assert.equal(s.customers.find(x=>x.id===c.id).address,'Jehanabad');
});
test('Franchise profile Owner/Contact details saved without changing other franchise profile',()=>{
 let s=setup();s.profiles.fr2={franchiseName:'Different Franchise'};
 s=run(s,'profile.update',{franchiseName:'Adhishree',ownerName:'Franchise Owner',mobile:'9999999999',address:'Patna Bihar',gst:'GST123',email:'store@example.com'});
 assert.equal(s.profiles.fr1.ownerName,'Franchise Owner');assert.equal(s.profiles.fr2.franchiseName,'Different Franchise');
});
test('New D1 UTR migration has database-level unique constraint, including across tenants',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {readFileSync}=await import('node:fs');
 const sql=readFileSync(new URL('../migrations/0004_global_utr_registry.sql',import.meta.url),'utf8');
 const db=new DatabaseSync(':memory:');db.exec(sql);
 db.prepare('INSERT INTO payment_utr_registry(normalized_utr,tenant_id,record_type,record_number,operation_id) VALUES(?,?,?,?,?)').run('BANK7890','tenantA','Advance Receipt','ADV-1','op1');
 assert.throws(()=>db.prepare('INSERT INTO payment_utr_registry(normalized_utr,tenant_id,record_type,record_number,operation_id) VALUES(?,?,?,?,?)').run('BANK7890','tenantB','Invoice','INV-2','op2'),/UNIQUE/);
 db.close();
});
