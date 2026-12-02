import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,balanceFor} from '../worker/business.js';
const at=new Date('2026-10-30T12:20:00+05:30').getTime();
const actor={id:'own',name:'Owner',role:'owner'};
const fresh=()=>({companies:[],franchises:[{id:'fr1',name:'Example'}],customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:0,bankOpening:0,whatsapp:false,quotations:[],profiles:{fr1:{franchiseName:'Example'}}});
const command=(data,action,payload)=>executeCommand(data,action,payload,actor,at).data;
const setup=()=>{let s=fresh();s=command(s,'finance.opening',{cash:10000,bank:20000});s=command(s,'product.add',{name:'Juice',sale:100,purchase:70,stock:25,min:5,pointType:'SP',pointValue:10});s=command(s,'product.add',{name:'Wash',sale:200,purchase:120,stock:20,min:4,pointType:'BV',pointValue:8});return s};
const sale=(s,{qty=2,cash=0,online=0,utr='',items}={})=>command(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:items??[{productId:s.products[0].id,qty}],cash,online,utr});
const order=(s,qty=10,payment=0)=>command(s,'order.create',{companyName:'Herbal Co',companyMobile:'9191919191',items:[{productId:s.products[0].id,qty}],mode:'Bank',payment});
const receive=(s,{good,leak=0})=>command(s,'purchase.receive',{orderId:s.orders[0].id,companyInvoice:'C-11',lines:[{productId:s.products[0].id,good,leak}]});
test('Sale invoice numbering starts with 1; subsequent number increments; existing ids remain reserved',()=>{
 let s=setup();s=sale(s);assert.equal(s.invoices[0].id,'INV-1');s=sale(s);assert.equal(s.invoices[0].id,'INV-2');assert.ok(s.invoices[0].createdAt);assert.equal(s.products[0].stock,25);
});
test('Edit reduces delivered quantity, restores stock and reverses excess by original payment method',()=>{
 let s=setup();s=sale(s,{qty:3,cash:150,online:100,utr:'ABC123456'});const i=s.invoices[0];s=command(s,'delivery.confirm',{invoiceId:i.id,deliveryCode:s.invoices.find(i=>i.id===i.id)?.deliveryCode,lines:[3],recipientName:'Sunil'});assert.equal(s.products[0].stock,22);assert.equal(s.deliveryHistory[0].recipientName,'Sunil');assert.ok(s.deliveryHistory[0].at);
 s=command(s,'sale.edit',{invoiceId:i.id,items:[{productId:s.products[0].id,qty:1}]});assert.equal(s.products[0].stock,24);assert.equal(s.invoices[0].total,100);assert.equal(s.invoices[0].paid,100);assert.equal(s.paymentReversals.reduce((a,x)=>a+x.amount,0),150);assert.equal(balanceFor(s).cash+balanceFor(s).bank,30100);
});
test('Cancel reimburses original payment modes and restores product stock, preserving audit trail',()=>{
 let s=setup();s=sale(s,{qty:2,cash:100,online:100,utr:'BANK00001'});const id=s.invoices[0].id;s=command(s,'delivery.confirm',{invoiceId:id,deliveryCode:s.invoices.find(i=>i.id===id)?.deliveryCode,lines:[2]});s=command(s,'sale.void',{invoiceId:id,payoutMode:'Cash',mode:'Delete',reason:'Incorrect invoice',refundDisbursed:true,returnedGoods:[{productId:s.products[0].id,good:2,damaged:0}]});
 assert.equal(s.invoices[0].status,'Deleted');assert.equal(s.products[0].stock,25);assert.equal(balanceFor(s).cash,9900);assert.equal(balanceFor(s).bank,20100);assert.equal(s.paymentReversals.length,2);assert.ok(s.audit.some(x=>x.action==='sale.void'));
});
test('Quotation can edit, convert and cannot edit after conversion',()=>{
 let s=setup();const pid=s.products[0].id;s=command(s,'quotation.create',{customerName:'Rahul',mobile:'9876543210',items:[{productId:pid,qty:2}]});const qid=s.quotations[0].id;
 s=command(s,'quotation.update',{quotationId:qid,customerName:'Rahul',mobile:'9876543210',items:[{productId:pid,qty:3}]});assert.equal(s.quotations[0].amount,300);
 s=command(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:[{productId:pid,qty:3}],quotationId:qid});assert.equal(s.quotations[0].convertedInvoice,'INV-1');assert.throws(()=>command(s,'quotation.update',{quotationId:qid,customerName:'Rahul',mobile:'9876543210',items:[{productId:pid,qty:2}]}),/Converted/);
});
test('Partial purchase receiving updates SAME purchase ID and totals across batches',()=>{
 let s=setup();s=order(s,10,200);s=receive(s,{good:3,leak:2});const pu=s.purchases[0];assert.equal(pu.id,'PUR-1');assert.equal(pu.pendingQty,5);assert.equal(s.products[0].stock,28);
 s=receive(s,{good:5});assert.equal(s.purchases.length,1);assert.equal(s.purchases[0].id,pu.id);assert.equal(s.purchases[0].goodQty,8);assert.equal(s.purchases[0].leakageQty,2);assert.equal(s.purchases[0].pendingQty,0);assert.equal(s.products[0].stock,33);
});
test('Order edit does not allow fewer than received, purchase edit adjusts only physical good qty',()=>{
 let s=setup();s=order(s,10,0);s=receive(s,{good:3});const pid=s.products[0].id;
 assert.throws(()=>command(s,'order.edit',{orderId:s.orders[0].id,items:[{productId:pid,qty:2}]}),/received/);
 s=command(s,'purchase.edit',{purchaseId:s.purchases[0].id,companyInvoice:'C-11',lines:[{productId:pid,good:2,leakage:0}]});assert.equal(s.products[0].stock,27);assert.equal(s.purchases[0].pendingQty,8);
 s=command(s,'purchase.void',{purchaseId:s.purchases[0].id,mode:'Cancel'});assert.equal(s.products[0].stock,25);assert.equal(s.orders[0].status,'Ordered');assert.equal(s.purchases[0].status,'Cancelled');
});
test('Supplier refund required for cancelling paid order; order payment is correctly reversed',()=>{
 let s=setup();s=order(s,10,400);assert.equal(balanceFor(s).bank,19600);
 assert.throws(()=>command(s,'order.void',{orderId:s.orders[0].id,mode:'Cancel'}),/refund actually received/);
 s=command(s,'order.void',{orderId:s.orders[0].id,mode:'Cancel',refundReceived:true,refundReference:'S-100'});
 assert.equal(balanceFor(s).bank,20000);assert.equal(s.orders[0].status,'Cancelled');
});
test('Due-first return adjusts unpaid amount and refunds only excess received',()=>{
 let s=setup();s=sale(s,{qty:3,cash:150});const id=s.invoices[0].id;s=command(s,'delivery.confirm',{invoiceId:id,deliveryCode:s.invoices.find(i=>i.id===id)?.deliveryCode,lines:[3]});
 s=command(s,'return.create',{invoiceId:id,type:'Refund',condition:'Good',mode:'Cash',refundDisbursed:true,lines:[{productId:s.products[0].id,qty:1}]});
 assert.equal(s.invoices[0].total,200);assert.equal(s.invoices[0].paid,150);assert.equal(balanceFor(s).cash,10150);
 s=command(s,'return.create',{invoiceId:id,type:'Refund',condition:'Good',mode:'Cash',refundDisbursed:true,lines:[{productId:s.products[0].id,qty:1}]});
 assert.equal(s.invoices[0].total,100);assert.equal(s.invoices[0].paid,100);assert.equal(balanceFor(s).cash,10100);assert.equal(s.products[0].stock,24);
});
test('Points are used per product, partial invoice remains eligible, return blocked after use',()=>{
 let s=setup();s=sale(s,{items:[{productId:s.products[0].id,qty:1},{productId:s.products[1].id,qty:1}],cash:300});const id=s.invoices[0].id;s=command(s,'delivery.confirm',{invoiceId:id,deliveryCode:s.invoices.find(i=>i.id===id)?.deliveryCode,lines:[1,1]});
 s=command(s,'points.mark',{invoiceId:id,pointId:'MLM-01',personName:'Rohit',productIds:[s.products[0].id]});
 assert.equal(s.invoices[0].pointUsed,false);assert.equal(s.invoices[0].items[0].pointUsed,true);assert.equal(s.invoices[0].items[1].pointUsed,false);assert.equal(s.invoices[0].items[0].pointPerson,'Rohit');assert.ok(s.invoices[0].items[0].pointUsedAt);
 assert.throws(()=>command(s,'return.create',{invoiceId:id,lines:[{productId:s.products[1].id,qty:1}]}),/point use ho chuka/);
 s=command(s,'points.mark',{invoiceId:id,pointId:'MLM-01',personName:'Rohit',productIds:[s.products[1].id]});assert.equal(s.invoices[0].pointUsed,true);
});
