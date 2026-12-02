import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,reportSnapshot} from '../worker/business.js';
const owner={id:'owner',name:'Owner',role:'owner'};
const date=Date.parse('2026-11-18T16:00:00+05:30');
const call=(s,a,p,actor=owner)=>executeCommand(s,a,p,actor,date).data;
const initial=()=>({franchises:[{id:'fr1',name:'Test'}],profiles:{fr1:{franchiseName:'Test',mobile:'9876543210',address:'Shop',gst:'10ABCDE1234F1Z5'}},customers:[],products:[],invoices:[],mrpBills:[],payments:[],distributorReturns:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:10000,bankOpening:10000});
const seed=()=>{let s=initial();s=call(s,'product.add',{name:'Apple',sale:1000,mrp:1200,purchase:500,stock:10,pointType:'SP',pointValue:10});s=call(s,'product.add',{name:'Ball',sale:1000,mrp:1200,purchase:500,stock:10,pointType:'SP',pointValue:5});return s;};
test('one DP invoice accepts three bank UTRs, records 3 rows, and rejects repeated UTR',()=>{
 let s=seed();s=call(s,'sale.create',{customerName:'Ram',mobile:'9876543211',items:[{productId:s.products[0].id,qty:5}],bankPayments:[{amount:2000,utr:'UTR-ABC1'},{amount:1000,utr:'UTR-ABC2'},{amount:2000,utr:'UTR-ABC3'}]});
 assert.equal(s.invoices[0].paid,5000);assert.equal(s.payments.length,3);assert.equal(s.payments.reduce((t,p)=>t+p.amount,0),5000);assert.equal(reportSnapshot(s).newSalePayment,5000);
 assert.throws(()=>call(s,'sale.create',{customerName:'Ravi',mobile:'9876543212',items:[{productId:s.products[0].id,qty:1}],bankPayments:[{amount:10,utr:'UTR-ABC1'}]}),/UTR Already Used/);
 assert.throws(()=>call(s,'sale.create',{customerName:'Ravi',mobile:'9876543212',items:[{productId:s.products[0].id,qty:1}],bankPayments:[{amount:500,utr:'UTR-ABC4'},{amount:100,utr:'UTR-ABC4'}]}),/UTR Already Used/);
});
test('MRP and dues can receive bank payment arrays',()=>{
 let s=seed();s=call(s,'mrp.create',{customerName:'Ram',mobile:'9876543211',items:[{productId:s.products[0].id,qty:2}],bankPayments:[{amount:1000,utr:'MRP-UTR1'},{amount:500,utr:'MRP-UTR2'}]});
 assert.equal(s.mrpBills[0].paid,1500);s=call(s,'mrp.receive',{mrpBillId:s.mrpBills[0].id,bankPayments:[{amount:900,utr:'MRP-UTR3'}]});assert.equal(s.mrpBills[0].paid,2400);
 s=call(s,'sale.create',{customerName:'Raj',mobile:'9876543212',items:[{productId:s.products[1].id,qty:2}],cash:500});s=call(s,'dues.receive',{invoiceId:s.invoices[0].id,bankPayments:[{amount:700,utr:'DUE-UTR1'},{amount:800,utr:'DUE-UTR2'}]});assert.equal(s.invoices[0].paid,2000);assert.equal(s.payments.filter(x=>x.invoiceId===s.invoices[0].id).length,3);
});
test('partial point use keeps remaining qty and company stock increments on order creation',()=>{
 let s=seed();s=call(s,'sale.create',{customerName:'Ram',mobile:'9876543211',items:s.products.map(p=>({productId:p.id,qty:2})),cash:4000});
 const inv=s.invoices[0].id;
 s=call(s,'company.stock.set',{balance:10000});
 s=call(s,'points.mark',{invoiceId:inv,pointId:'D001',personName:'Distributor',quantities:s.products.map(p=>({productId:p.id,qty:1}))});
 assert.equal(s.pointUsageEvents[0].points,15);assert.equal(s.pointUsageEvents[0].amount,2000);assert.equal(s.companyStock.balance,8000);
 assert.deepEqual(s.invoices[0].items.map(x=>x.pointUsedQty),[1,1]);assert.ok(s.invoices[0].items.every(x=>!x.pointUsed));
 assert.throws(()=>call(s,'points.mark',{invoiceId:inv,pointId:'D001',personName:'Distributor',quantities:[{productId:s.products[0].id,qty:2}]}),/Use Qty/);
 s=call(s,'order.create',{companyName:'Company',companyMobile:'9876543211',items:[{productId:s.products[0].id,qty:10}],payment:0});
 assert.equal(s.companyStock.balance,13000);
 s=call(s,'points.mark',{invoiceId:inv,pointId:'D002',personName:'Distributor',quantities:s.products.map(p=>({productId:p.id,qty:1}))});
 assert.equal(s.companyStock.balance,11000);assert.equal(s.invoices[0].pointUsed,true);
 s=call(s,'company.stock.set',{balance:20000});assert.equal(s.companyStock.balance,20000);
 assert.throws(()=>call(s,'points.mark',{invoiceId:inv,pointId:'D003',personName:'Distributor',quantities:[{productId:s.products[0].id,qty:1}]}),/Use Qty/);
});
test('company stock edit is owner-only',()=>{const s=initial();assert.throws(()=>call(s,'company.stock.set',{balance:10000},{id:'mgr',name:'Manager',role:'manager'}),/permission/i);});

test('sale edit can add separately auditable bank payments and does not re-count earlier payments',()=>{
 let s=seed();s=call(s,'sale.create',{customerName:'Mohan',mobile:'9876543211',items:[{productId:s.products[0].id,qty:2}],cash:400});
 const invoiceId=s.invoices[0].id;
 s=call(s,'sale.edit',{invoiceId,items:[{productId:s.products[0].id,qty:2}],cash:0,bankPayments:[{amount:600,utr:'EDIT-UTR1'},{amount:1000,utr:'EDIT-UTR2'}]});
 assert.equal(s.invoices[0].paid,2000);assert.equal(s.payments.length,3);
 assert.equal(s.payments.filter(x=>x.mode==='Bank').reduce((n,p)=>n+p.amount,0),1600);
 assert.equal(reportSnapshot(s).newSalePayment,2000);
});
