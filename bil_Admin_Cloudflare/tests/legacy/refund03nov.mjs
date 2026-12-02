import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,balanceFor} from '../worker/business.js';
const actor={id:'owner-9',name:'Owner',role:'owner'};
const at=Date.parse('2026-11-03T10:30:00+05:30');
const blank=()=>({companies:[],franchises:[{id:'fr1',name:'Franchise'}],customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:0,bankOpening:0,quotations:[],profiles:{fr1:{franchiseName:'Franchise'}}});
const apply=(s,a,p)=>executeCommand(s,a,p,actor,at).data;
const fresh=()=>{let s=blank();s=apply(s,'finance.opening',{cash:10000,bank:10000});s=apply(s,'product.add',{name:'Juice',sale:1000,purchase:500,stock:6,pointType:'None',pointValue:0});return s;};
function newSale(s,{cash=300,online=500}={}){s=apply(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:s.products[0].id,qty:1}],cash,online,utr:online?'BANK10002':''});return s;}
const sum=(arr)=>arr.reduce((a,x)=>a+x.amount,0);
const receipts=(s,id,source)=>{const original=s.payments.filter(p=>p.invoiceId===id&&(!source||p.type===source));return sum(original)-sum((s.paymentReversals||[]).filter(r=>original.some(p=>p.id===r.paymentId)));};
test('mixed new sale (Bank 500/Cash 300) and dues (Cash 200) full refund reverses every origin exactly once',()=>{
 let s=newSale(fresh()),id=s.invoices[0].id,pid=s.products[0].id;
 s=apply(s,'dues.receive',{invoiceId:id,cash:200,online:0});s=apply(s,'delivery.confirm',{invoiceId:id,lines:[1],recipientName:'Rani'});
 assert.deepEqual(balanceFor(s),{cash:10500,bank:10500});assert.equal(s.products[0].stock,5);
 const before=structuredClone(s);
 assert.throws(()=>apply(s,'sale.refund',{invoiceId:id,payoutMode:'Bank',reason:'Incorrect product',returnedGoods:[{productId:pid,good:1}]}),/Confirm customer refund/);
 assert.deepEqual(s,before); // Rejected command never writes a partially settled state.
 s=apply(s,'sale.refund',{invoiceId:id,payoutMode:'Bank',reason:'Incorrect product',refundDisbursed:true,returnedGoods:[{productId:pid,good:1}]});
 assert.equal(s.invoices[0].status,'Refunded');assert.equal(s.invoices[0].paid,0);assert.equal(s.products[0].stock,6);assert.deepEqual(balanceFor(s),{cash:10500,bank:9500});
 assert.equal(s.invoiceRefundHistory.length,1);const r=s.invoiceRefundHistory[0];
 assert.equal(r.saleAmount,800);assert.equal(r.duesAmount,200);assert.equal(r.methodTotals.Cash,0);assert.equal(r.methodTotals.Bank,1000);
 assert.equal(receipts(s,id,'sale'),0);assert.equal(receipts(s,id,'dues'),0);assert.equal(s.paymentReversals.length,3);
 assert.equal(s.audit[0].action,'sale.refund');
 assert.throws(()=>apply(s,'sale.refund',{invoiceId:id,payoutMode:'Bank',reason:'Again',refundDisbursed:true}),/cancelled or deleted|Invoice is|refund/i);
 assert.throws(()=>apply(s,'sale.void',{invoiceId:id,payoutMode:'Cash',mode:'Cancel',reason:'Again',refundDisbursed:true}),/Invoice is|cancelled/i);
});
test('dues received via Bank 200 reverses Bank 700 and Cash 300',()=>{
 let s=newSale(fresh()),id=s.invoices[0].id;s=apply(s,'dues.receive',{invoiceId:id,cash:0,online:200,utr:'BANK10003'});
 s=apply(s,'sale.refund',{invoiceId:id,payoutMode:'Bank',reason:'Cancel and repay',refundDisbursed:true,returnedGoods:[]});
 assert.deepEqual(s.invoiceRefundHistory[0].methodTotals,{Cash:0,Bank:1000});
 assert.deepEqual(balanceFor(s),{cash:10300,bank:9700});
 assert.equal(s.products[0].stock,6); // Never delivered: no erroneous stock addition.
});
test('only actually received GOOD goods restore physical stock; damaged / not returned do not',()=>{
 let s=fresh();const pid=s.products[0].id;
 s=apply(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:pid,qty:3}],cash:1000});const id=s.invoices[0].id;
 s=apply(s,'delivery.confirm',{invoiceId:id,lines:[2],recipientName:'Rani'});
 assert.equal(s.products[0].stock,4);
 assert.throws(()=>apply(s,'sale.refund',{invoiceId:id,payoutMode:'Bank',reason:'Bad pieces',refundDisbursed:true,returnedGoods:[{productId:pid,good:3}]}),/exceed/);
 s=apply(s,'sale.refund',{invoiceId:id,payoutMode:'Bank',reason:'Bad pieces',refundDisbursed:true,returnedGoods:[{productId:pid,good:1,damaged:1}]});
 assert.equal(s.products[0].stock,5);assert.equal(s.invoiceRefundHistory[0].returnedGoods[0].damaged,1);
 assert.equal(s.invoiceRefundHistory[0].returnedGoods[0].good,1);
 assert.equal(s.invoices[0].items[0].delivered,2); // Original history preserved.
});
test('cancelled invoice returns zero payment dues, reversed payment original amounts, and duplicate cancel blocked',()=>{
 let s=newSale(fresh(),{cash:1000,online:0});const id=s.invoices[0].id;
 s=apply(s,'sale.void',{invoiceId:id,payoutMode:'Cash',mode:'Cancel',reason:'Wrong bill',refundDisbursed:true,returnedGoods:[]});
 assert.equal(s.invoices[0].status,'Cancelled');assert.equal(receipts(s,id),0);assert.equal(balanceFor(s).cash,10000);
 assert.throws(()=>apply(s,'sale.void',{invoiceId:id,payoutMode:'Cash',mode:'Cancel',reason:'Retry',refundDisbursed:true}),/Invoice is|cancelled/i);
});
test('refund of one delivered item changes dashboard net collection and exact original Cash/Bank, without double outflow',()=>{
 let s=fresh();const p=s.products[0].id;
 s=apply(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:p,qty:2}],cash:1200,online:800,utr:'BANK10004'});const id=s.invoices[0].id;
 s=apply(s,'delivery.confirm',{invoiceId:id,lines:[2],recipientName:'Rani'});
 assert.equal(s.products[0].stock,4);
 s=apply(s,'return.create',{invoiceId:id,type:'Refund',condition:'Good',refundDisbursed:true,lines:[{productId:p,qty:1}]});
 assert.equal(s.invoices[0].total,1000);assert.equal(s.invoices[0].paid,1000);
 assert.equal(s.products[0].stock,5);assert.equal(receipts(s,id),1000);
 assert.equal(sum(s.paymentReversals),1000);assert.equal(s.returns[0].reversalBacked,true);
 assert.equal(balanceFor(s).bank+balanceFor(s).cash,21000); // Opening 20k + net collection 1k.
 s=apply(s,'return.create',{invoiceId:id,type:'Refund',condition:'Good',refundDisbursed:true,lines:[{productId:p,qty:1}]});
 assert.equal(s.invoices[0].status,'Refunded');assert.equal(receipts(s,id),0);assert.equal(s.products[0].stock,6);
 assert.throws(()=>apply(s,'return.create',{invoiceId:id,type:'Refund',condition:'Good',refundDisbursed:true,lines:[{productId:p,qty:1}]}),/Invoice is/);
});
test('cash already moved away blocks refund, rather than creating negative balance',()=>{
 let s=fresh();s=apply(s,'sale.create',{customerName:'Rani',mobile:'9876543210',items:[{productId:s.products[0].id,qty:1}],cash:1000});const id=s.invoices[0].id;
 // All the money is now in bank, so original cash cannot be refunded from cash until replenished.
 s=apply(s,'cash.transfer',{amount:11000});
 assert.throws(()=>apply(s,'sale.refund',{invoiceId:id,payoutMode:'Cash',reason:'No cash available',refundDisbursed:true}),/Insufficient Cash/);
 assert.equal(s.invoices[0].status,'Active');assert.equal(s.paymentReversals?.length||0,0);
});
