import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,balanceFor,reportSnapshot,availableAdvance,totalAdvanceForCustomer} from '../worker/business.js';
const actor={id:'owner04',role:'owner',name:'Owner'};
const at=Date.parse('2026-11-04T12:00:00+05:30');
const blank=()=>({companies:[],franchises:[],customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:0,bankOpening:0,quotations:[]});
const run=(s,action,payload)=>executeCommand(s,action,payload,actor,at).data;
function setup(){let s=blank();s=run(s,'finance.opening',{cash:10000,bank:10000});s=run(s,'customer.add',{name:'Rani',mobile:'9876543210'});s=run(s,'customer.add',{name:'Ravi',mobile:'9876543211'});s=run(s,'product.add',{name:'Herbal',sale:1000,purchase:500,stock:10});return s;}
test('advance receipt, allocation across two invoices, cash/bank and dashboard no double credit',()=>{
 let s=setup();const cid=s.customers[0].id,pid=s.products[0].id;
 s=run(s,'advance.receive',{customerId:cid,amount:1000,mode:'Bank'});const r=s.advanceReceipts[0];
 assert.equal(availableAdvance(s,r.id),1000);assert.deepEqual(balanceFor(s),{cash:10000,bank:11000});
 assert.deepEqual(reportSnapshot(s),{totalSale:0,newSalePayment:0,duesCollectionPayment:0,advancePaymentReceived:1000,totalPaymentReceived:1000,customerDues:0,pendingDelivery:0});
 s=run(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:pid,qty:1}],cash:200,advances:[{receiptId:r.id,amount:500}]});
 assert.equal(availableAdvance(s,r.id),500);assert.equal(s.invoices[0].paid,700);assert.equal(reportSnapshot(s).totalPaymentReceived,1200);
 assert.deepEqual(balanceFor(s),{cash:10200,bank:11000});assert.equal(s.products[0].stock,10);
 s=run(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:pid,qty:1}],advances:[{receiptId:r.id,amount:300}]});
 assert.equal(availableAdvance(s,r.id),200);assert.equal(s.advanceAllocations.length,2);assert.equal(totalAdvanceForCustomer(s,cid),200);
 assert.equal(reportSnapshot(s).totalPaymentReceived,1200);
 assert.throws(()=>run(s,'sale.create',{customerName:'Ravi',mobile:'9876543211',items:[{productId:pid,qty:1}],advances:[{receiptId:r.id,amount:100}]}),/different customer/);
});
test('return unused advance deducts selected cash/bank; spent amount cannot be returned',()=>{
 let s=setup(),cid=s.customers[0].id,pid=s.products[0].id;
 s=run(s,'advance.receive',{customerId:cid,amount:1000,mode:'Bank'});const r=s.advanceReceipts[0];
 s=run(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:pid,qty:1}],advances:[{receiptId:r.id,amount:800}]});
 assert.throws(()=>run(s,'advance.return',{receiptId:r.id,amount:300,mode:'Cash',reason:'Requested'}),/unused balance/);
 s=run(s,'advance.return',{receiptId:r.id,amount:200,mode:'Cash',reason:'Requested'});
 assert.equal(availableAdvance(s,r.id),0);assert.equal(reportSnapshot(s).advancePaymentReceived,800);
 assert.deepEqual(balanceFor(s),{cash:9800,bank:11000});
});
test('bank payout refund of mixed sale, dues and advance; full refund idempotent and report synced',()=>{
 let s=setup(),cid=s.customers[0].id,pid=s.products[0].id;
 s=run(s,'advance.receive',{customerId:cid,amount:500,mode:'Bank'});let r=s.advanceReceipts[0];
 s=run(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:pid,qty:1}],cash:300,advances:[{receiptId:r.id,amount:500}]});let id=s.invoices[0].id;
 s=run(s,'dues.receive',{invoiceId:id,cash:200});s=run(s,'delivery.confirm',{invoiceId:id,recipientName:'Rani',lines:[1]});
 assert.equal(reportSnapshot(s).totalPaymentReceived,1000);assert.equal(s.products[0].stock,9);
 s=run(s,'sale.refund',{invoiceId:id,payoutMode:'Bank',refundDisbursed:true,returnedGoods:[{productId:pid,good:1}],reason:'Full refund'});
 assert.deepEqual(balanceFor(s),{cash:10500,bank:9500});
 const rep=reportSnapshot(s);
 assert.deepEqual([rep.totalSale,rep.newSalePayment,rep.duesCollectionPayment,rep.advancePaymentReceived,rep.totalPaymentReceived,rep.customerDues,rep.pendingDelivery],[0,0,0,0,0,0,0]);
 assert.equal(s.invoices[0].status,'Refunded');assert.equal(s.products[0].stock,10);assert.equal(s.refundPayouts.length,1);assert.equal(s.refundPayouts[0].amount,1000);
 assert.throws(()=>run(s,'sale.refund',{invoiceId:id,payoutMode:'Bank',refundDisbursed:true,reason:'retry'}),/Invoice is|cancelled|deleted/i);
});
test('release advance allocation on cancellation without bank payout, only refund new payment',()=>{
 let s=setup(),cid=s.customers[0].id,pid=s.products[0].id;
 s=run(s,'advance.receive',{customerId:cid,amount:1000,mode:'Bank'});const rid=s.advanceReceipts[0].id;
 s=run(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:pid,qty:1}],cash:100,advances:[{receiptId:rid,amount:500}]});const id=s.invoices[0].id;
 s=run(s,'sale.void',{invoiceId:id,mode:'Cancel',payoutMode:'Cash',advanceDisposition:'Release',refundDisbursed:true,reason:'Cancelled',returnedGoods:[]});
 assert.equal(availableAdvance(s,rid),1000);assert.equal(reportSnapshot(s).advancePaymentReceived,1000);assert.equal(reportSnapshot(s).newSalePayment,0);
 assert.equal(reportSnapshot(s).totalPaymentReceived,1000);assert.deepEqual(balanceFor(s),{cash:10000,bank:11000});assert.equal(s.refundPayouts[0].amount,100);
});
test('return only delivered physical qty; date range reports adjust on edit/cancel',()=>{
 let s=setup(),pid=s.products[0].id;
 s=run(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:pid,qty:2}],cash:800});const id=s.invoices[0].id;
 s=run(s,'delivery.confirm',{invoiceId:id,recipientName:'Rani',lines:[1]});
 assert.equal(reportSnapshot(s).pendingDelivery,1);
 s=run(s,'sale.edit',{invoiceId:id,items:[{productId:pid,qty:3}],cash:0,online:0});
 assert.equal(reportSnapshot(s).totalSale,3000);assert.equal(reportSnapshot(s).customerDues,2200);assert.equal(reportSnapshot(s).pendingDelivery,2);
 s=run(s,'sale.void',{invoiceId:id,mode:'Cancel',payoutMode:'Bank',refundDisbursed:true,reason:'Cancel',returnedGoods:[]});
 assert.equal(s.products[0].stock,9); // 1 delivered, not returned, never credit undelivered.
 assert.deepEqual([reportSnapshot(s).totalSale,reportSnapshot(s).customerDues,reportSnapshot(s).pendingDelivery],[0,0,0]);
 assert.equal(reportSnapshot(s,'2026-11-04','2026-11-04').totalPaymentReceived,0);
});
test('refund-only date range may have negative net collections without crashing',()=>{
 let s=setup(),cid=s.customers[0].id,pid=s.products[0].id;
 s=run(s,'advance.receive',{customerId:cid,amount:1000,mode:'Bank'});const rid=s.advanceReceipts[0].id;
 s=run(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:pid,qty:1}],cash:200,advances:[{receiptId:rid,amount:500}]});const invoiceId=s.invoices[0].id;
 s=executeCommand(s,'sale.refund',{invoiceId,payoutMode:'Bank',reason:'Refund',refundDisbursed:true,returnedGoods:[]},actor,Date.parse('2026-11-05T12:00:00+05:30')).data;
 assert.equal(reportSnapshot(s,'2026-11-05','2026-11-05').totalPaymentReceived,-700);
});
