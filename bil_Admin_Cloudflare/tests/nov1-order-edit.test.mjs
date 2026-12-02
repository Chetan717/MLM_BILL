import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,balanceFor} from '../worker/business.js';
const actor={id:'owner',name:'Owner',role:'owner'};
const at=Date.parse('2026-11-01T14:00:00+05:30');
function blank(){return {franchises:[{id:'fr1',name:'Franchise'}],profiles:{fr1:{}},customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:10000,bankOpening:20000,quotations:[]};}
const exec=(s,cmd,payload)=>executeCommand(s,cmd,payload,actor,at).data;
function setup(){let s=blank();s=exec(s,'product.add',{name:'Product A',purchase:1000,sale:1300,stock:20});s=exec(s,'product.add',{name:'Product B',purchase:2000,sale:2500,stock:20});return s;}
test('Edit Purchase Order: 5000 paid, add 2000; only extra 2000 debited, payment history retained',()=>{
 let s=setup();const a=s.products.find(x=>x.name==='Product A'),b=s.products.find(x=>x.name==='Product B');
 s=exec(s,'order.create',{companyName:'Company ABC',companyMobile:'9876543210',items:[{productId:a.id,qty:5}],payment:5000,mode:'Bank'});
 const id=s.orders[0].id,initialBank=balanceFor(s).bank;
 assert.equal(initialBank,15000);
 s=exec(s,'order.edit',{orderId:id,items:[{productId:a.id,qty:5},{productId:b.id,qty:1}],additionalPayment:2000,mode:'Bank'});
 const o=s.orders[0];assert.equal(o.orderTotal,7000);assert.equal(o.payment,5000);assert.equal(o.paymentMode,'Bank');assert.equal(s.companyDuesPayments.length,1);assert.equal(s.companyDuesPayments[0].amount,2000);assert.equal(s.companyDuesPayments[0].source,'order-edit');assert.equal(balanceFor(s).bank,13000);
 assert.equal(balanceFor(s).cash,10000);
 assert.throws(()=>exec(s,'order.edit',{orderId:id,items:[{productId:a.id,qty:5},{productId:b.id,qty:1}],additionalPayment:2000,mode:'Bank'}),/exceeds remaining supplier dues/);
});
test('order edit with no extra payment leaves original payment untouched',()=>{
 let s=setup();const a=s.products.find(x=>x.name==='Product A'),b=s.products.find(x=>x.name==='Product B');
 s=exec(s,'order.create',{companyName:'Company ABC',companyMobile:'9876543210',items:[{productId:a.id,qty:5}],payment:5000,mode:'Cash'});const id=s.orders[0].id;
 s=exec(s,'order.edit',{orderId:id,items:[{productId:a.id,qty:5},{productId:b.id,qty:1}],additionalPayment:0,mode:'Bank'});
 assert.equal(s.orders[0].orderTotal,7000);assert.equal(s.orders[0].payment,5000);assert.equal(s.companyDuesPayments.length,0);assert.equal(balanceFor(s).cash,5000);assert.equal(balanceFor(s).bank,20000);
});
test('cannot make invalid additional payment, or reduce order below previously paid',()=>{
 let s=setup();const a=s.products.find(x=>x.name==='Product A');
 s=exec(s,'order.create',{companyName:'Company ABC',companyMobile:'9876543210',items:[{productId:a.id,qty:5}],payment:5000,mode:'Bank'});const id=s.orders[0].id;
 assert.throws(()=>exec(s,'order.edit',{orderId:id,items:[{productId:a.id,qty:4}],additionalPayment:0,mode:'Bank'}),/below existing supplier payments/);
 assert.throws(()=>exec(s,'order.edit',{orderId:id,items:[{productId:a.id,qty:5}],additionalPayment:0.001,mode:'Bank'}),/two decimal places/);
});
