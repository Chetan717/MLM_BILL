import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,balanceFor} from '../worker/business.js';
const owner={id:'owner',name:'Owner',role:'owner'};
const time=Date.parse('2026-11-19T12:00:00+05:30');
const call=(s,a,p)=>executeCommand(s,a,p,owner,time).data;
const blank=()=>({franchises:[{id:'fr1',name:'Shop'}],profiles:{fr1:{franchiseName:'Shop',address:'Shop Lane',gst:'10ABCDE1234F1Z5',mobile:'9876543210'}},products:[],customers:[],invoices:[],payments:[],mrpBills:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:5000,bankOpening:5000});
test('expense partial return across Cash and Bank adjusts correct amounts, blocks over-return and negative',()=>{
 let s=blank();s=call(s,'expense.add',{name:'Travel',reason:'Office trip',amount:1000,mode:'Cash'});const id=s.expenses[0].id;
 s=call(s,'expense.return',{expenseId:id,mode:'Bank',returnType:'Manual',amount:400});
 assert.equal(s.expenses[0].status,'Pending');assert.equal(s.expenses[0].returnAmount,400);assert.equal(s.expenses[0].returns.length,1);
 assert.deepEqual(balanceFor(s),{cash:4000,bank:5400});
 assert.throws(()=>call(s,'expense.return',{expenseId:id,mode:'Bank',returnType:'Manual',amount:601}),/no more than remaining/);
 assert.throws(()=>call(s,'expense.return',{expenseId:id,mode:'Bank',returnType:'Manual',amount:0}),/above zero/);
 s=call(s,'expense.return',{expenseId:id,mode:'Cash',returnType:'All'});
 assert.equal(s.expenses[0].status,'Returned');assert.equal(s.expenses[0].returnAmount,1000);
 assert.equal(s.expenses[0].returns.length,2);assert.deepEqual(balanceFor(s),{cash:4600,bank:5400});
 assert.throws(()=>call(s,'expense.return',{expenseId:id,mode:'Bank',returnType:'All'}),/already been returned/);
});
test('point use rejects zero or insufficient company software stock with no persistent changes',()=>{
 let s=blank();s=call(s,'product.add',{name:'Apple',sale:100,mrp:130,purchase:50,stock:6,softwareStock:1,pointType:'SP',pointValue:10});
 const pid=s.products[0].id;s=call(s,'sale.create',{customerName:'Ram',mobile:'9876543211',items:[{productId:pid,qty:2}],cash:200});
 const before=structuredClone(s);
 assert.throws(()=>call(s,'points.mark',{invoiceId:s.invoices[0].id,pointId:'P1',personName:'D',quantities:[{productId:pid,qty:2}]}),/Apple.*Available: 1 pcs/);
 assert.deepEqual(s,before);
 s=call(s,'points.mark',{invoiceId:s.invoices[0].id,pointId:'P1',personName:'D',quantities:[{productId:pid,qty:1}]});
 assert.equal(s.products[0].softwareStock,0);assert.equal(s.products[0].stock,6);
 assert.throws(()=>call(s,'points.mark',{invoiceId:s.invoices[0].id,pointId:'P1',personName:'D',quantities:[{productId:pid,qty:1}]}),/Available: 0 pcs/);
});
test('MRP edit retains existing paid receipts; refund closes exactly once',()=>{
 let s=blank();s=call(s,'product.add',{name:'Apple',sale:100,mrp:150,purchase:50,stock:4,softwareStock:3});const id=s.products[0].id;
 s=call(s,'mrp.create',{customerName:'Sita',mobile:'9876543212',items:[{productId:id,qty:2}],cash:150});const m=s.mrpBills[0];
 s=call(s,'mrp.edit',{mrpBillId:m.id,items:[{productId:id,qty:3}],discountPercent:0});
 assert.equal(s.mrpBills[0].total,450);assert.equal(s.mrpBills[0].paid,150);assert.equal(s.payments.length,1);
 s=call(s,'mrp.refund',{mrpBillId:m.id,payoutMode:'Cash',refundDisbursed:true,reason:'Customer return'});
 assert.equal(s.mrpBills[0].status,'Refunded');assert.equal(s.mrpBills[0].paid,0);
 assert.equal(s.invoiceRefundHistory.length,1);assert.equal(s.refundPayouts.length,1);
 assert.throws(()=>call(s,'mrp.refund',{mrpBillId:m.id,payoutMode:'Cash',refundDisbursed:true,reason:'Repeat'}),/previously refunded/);
});
