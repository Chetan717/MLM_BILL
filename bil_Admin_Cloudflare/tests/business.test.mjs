import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,balanceFor,allowed} from '../worker/business.js';
const at=new Date('2026-10-29T10:00:00+05:30').getTime();
const actor={id:'owner1',name:'Owner',role:'owner'};
function empty(){return {companies:[],franchises:[{id:'fr1',name:'Test'}],customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:0,bankOpening:0,whatsapp:false,quotations:[],profiles:{fr1:{franchiseName:'Test'}}}}
function apply(s,a,p,user=actor){const r=executeCommand(s,a,p,user,at);return r.data}
function base(){let s=empty();s=apply(s,'finance.opening',{cash:10000,bank:10000});s=apply(s,'product.add',{name:'Juice',sale:600,purchase:400,stock:10,softwareStock:10,min:3,pointType:'SP',pointValue:25});s=apply(s,'product.add',{name:'Face Wash',sale:200,purchase:120,stock:0,min:5,pointType:'PV',pointValue:8});return s}
test('real invoice does not deduct physical stock and creates customer / cash+bank receipts',()=>{
 let s=base();const p=s.products[0];s=apply(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:[{productId:p.id,qty:2}],cash:500,online:200,utr:'UTR00001'});
 assert.equal(s.products[0].stock,10);assert.equal(s.invoices[0].total,1200);assert.equal(s.invoices[0].paid,700);assert.equal(s.invoices[0].items[0].delivered,0);assert.equal(s.payments.length,2);
 assert.deepEqual(balanceFor(s),{cash:10500,bank:10200});
});
test('global per-tenant UTR reuse blocked across sale and dues',()=>{
 let s=base(),p=s.products[0];s=apply(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:[{productId:p.id,qty:2}],cash:0,online:300,utr:'utr00001'});
 const i=s.invoices[0];assert.throws(()=>apply(s,'dues.receive',{invoiceId:i.id,cash:0,online:200,utr:'UTR00001'}),/already used/);
 s=apply(s,'dues.receive',{invoiceId:i.id,cash:100,online:200,utr:'UTR00002'});assert.equal(s.invoices[0].paid,600);
});
test('partial product delivery only deducts confirmed units and prevents overdrawing',()=>{
 let s=base(),p=s.products[0];s=apply(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:[{productId:p.id,qty:3}],cash:0,online:0});
 const i=s.invoices[0];s=apply(s,'delivery.confirm',{invoiceId:i.id,deliveryCode:s.invoices.find(i=>i.id===i.id)?.deliveryCode,lines:[2]});assert.equal(s.products[0].stock,8);assert.equal(s.invoices[0].items[0].delivered,2);
 assert.throws(()=>apply(s,'delivery.confirm',{invoiceId:i.id,deliveryCode:s.invoices.find(i=>i.id===i.id)?.deliveryCode,lines:[2]}),/exceeds pending/);s=apply(s,'delivery.confirm',{invoiceId:i.id,deliveryCode:s.invoices.find(i=>i.id===i.id)?.deliveryCode,lines:[1]});assert.equal(s.products[0].stock,7);
});
test('purchase: only good stock increases, leakage stays claim; replacement increases good stock',()=>{
 let s=base(),p=s.products[1];s=apply(s,'order.create',{companyName:'MLM Company',companyMobile:'9999999999',items:[{productId:p.id,qty:10}],payment:200,mode:'Cash'});
 assert.equal(s.products[1].stock,0);const o=s.orders[0];s=apply(s,'purchase.receive',{orderId:o.id,companyInvoice:'C-100',lines:[{productId:p.id,good:7,leak:2}],reason:'Leakage'});
 assert.equal(s.products[1].stock,7);assert.equal(s.leakage[0].qty,2);assert.equal(s.orders[0].items[0].missing,1);
 s=apply(s,'leakage.replace',{lines:[{id:s.leakage[0].id,qty:1}]});assert.equal(s.products[1].stock,8);assert.equal(s.leakage[0].replaced,1);
 assert.throws(()=>apply(s,'leakage.replace',{lines:[{id:s.leakage[0].id,qty:2}]}),/exceeds/);
});
test('cash bank transfer preserves total funds',()=>{let s=base();s=apply(s,'cash.transfer',{amount:2500,receipt:'bank slip'});assert.deepEqual(balanceFor(s),{cash:7500,bank:12500})});
test('refund of delivered product credits good stock, reduces cash and blocks duplicates',()=>{
 let s=base(),p=s.products[0];s=apply(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:[{productId:p.id,qty:2}],cash:1200,online:0});const inv=s.invoices[0];s=apply(s,'delivery.confirm',{invoiceId:inv.id,deliveryCode:s.invoices.find(i=>i.id===inv.id)?.deliveryCode,lines:[2]});
 s=apply(s,'return.create',{invoiceId:inv.id,type:'Refund',condition:'Good',mode:'Cash',refundDisbursed:true,lines:[{productId:p.id,qty:1}]});assert.equal(s.products[0].stock,9);assert.equal(s.invoices[0].total,600);assert.equal(s.invoices[0].paid,600);assert.equal(balanceFor(s).cash,10600);
 assert.throws(()=>apply(s,'return.create',{invoiceId:inv.id,type:'Refund',mode:'Cash',lines:[{productId:p.id,qty:2}]}),/exceeds/);
});
test('points can only be assigned once',()=>{let s=base(),p=s.products[0];s=apply(s,'sale.create',{customerName:'Amit',mobile:'9090909090',items:[{productId:p.id,qty:1}]});let id=s.invoices[0].id;s=apply(s,'points.mark',{invoiceId:id,pointId:'MLM100'});assert.equal(s.invoices[0].pointUsed,true);assert.throws(()=>apply(s,'points.mark',{invoiceId:id,pointId:'MLM101'}),/already marked/)});
test('cashier cannot alter financial configuration or stock but may invoice',()=>{assert.equal(allowed('cashier','sale.create'),true);assert.equal(allowed('cashier','stock.adjust'),false);assert.equal(allowed('manager','cash.transfer'),false);assert.throws(()=>apply(base(),'cash.transfer',{amount:50}, {id:'cashier',name:'X',role:'cashier'}),/permission/)});
test('staff is a real-login status record with server-supplied id',()=>{let s=base();s=apply(s,'staff.create',{name:'Ravi',email:'ravi@example.com',role:'cashier',staffId:'staff-1'});s=apply(s,'staff.status',{staffId:'staff-1',active:false});assert.equal(s.staff[0].status,'Disabled')});
test('closing difference must have reason and duplicate closes are blocked',()=>{let s=base();assert.throws(()=>apply(s,'closing.create',{actual:9900}),/reason/);s=apply(s,'closing.create',{actual:10000});assert.throws(()=>apply(s,'closing.create',{actual:10000}),/already exists/)});
test('exchange delivers equal-value equal-points replacement and deducts only physical stock',()=>{
 let s=base(),juice=s.products[0];s=apply(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:[{productId:juice.id,qty:1}],cash:600});const inv=s.invoices[0];s=apply(s,'delivery.confirm',{invoiceId:inv.id,deliveryCode:s.invoices.find(i=>i.id===inv.id)?.deliveryCode,lines:[1]});
 s=apply(s,'return.create',{invoiceId:inv.id,type:'Exchange',condition:'Good',replacementProductId:juice.id,replacementQty:1,lines:[{productId:juice.id,qty:1}]});
 assert.equal(s.products[0].stock,9);assert.equal(s.returns[0].replacementStatus,'Delivered');assert.equal(s.deliveryHistory[0].type,'Exchange');assert.equal(s.invoices[0].total,600);
});
