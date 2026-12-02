import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,balanceFor,reportSnapshot} from '../worker/business.js';
import {projectPublicInvoice} from '../worker/invoice-share.js';

const actor={id:'owner',name:'Franchise Owner',role:'owner'};
const at=Date.parse('2026-11-17T10:00:00+05:30');
const empty=()=>({customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],quotations:[],cashOpening:0,bankOpening:0,profiles:{fr1:{franchiseName:'Demo'}}});
const call=(s,action,payload={},time=at)=>executeCommand(s,action,payload,actor,time);
const add=(s,name='Herbal Juice',dp=700,mrp=1000,stock=10)=>call(s,'product.add',{name,sale:dp,mrp,purchase:300,stock,pointType:'SP',pointValue:50}).data;
const line=(pid,qty=1)=>({productId:pid,qty});
const delivery=(invoiceId,qty,{recipientName='Receiver',...opts}={})=>({invoiceId,lines:[{qty}],recipientName,proofConfirmed:true,...opts});

test('one point-use action creates one entry for multiple lines; same-day separate usage gets another entry',()=>{
 let s=add(empty(),'Product A',100,200);
 s=add(s,'Product B',200,300);
 s=add(s,'Product C',300,400);
 const ids=s.products.map(p=>p.id);
 s=call(s,'sale.create',{customerName:'GODSON',mobile:'9876543210',items:ids.map(id=>line(id)),cash:0}).data;
 const id=s.invoices[0].id;
 s=call(s,'points.mark',{invoiceId:id,pointId:'DIST-1',personName:'Raj',productIds:ids.slice(0,2)}).data;
 assert.equal(s.pointUsageEvents.length,1);
 assert.equal(s.pointUsageEvents[0].products.length,2);
 assert.equal(s.pointUsageEvents[0].amount,300);
 assert.equal(s.pointUsageEvents[0].points,100);
 s=call(s,'points.mark',{invoiceId:id,pointId:'DIST-1',personName:'Raj',productIds:[ids[2]]},at+6*3600_000).data;
 assert.equal(s.pointUsageEvents.length,2);
 assert.equal(s.pointUsageEvents[0].date,s.pointUsageEvents[1].date);
 assert.notEqual(s.pointUsageEvents[0].id,s.pointUsageEvents[1].id);
 const proj=projectPublicInvoice(s,id);
 assert.ok(proj.items.every(it=>it.pointUsageId));
 assert.equal(new Set(proj.items.map(it=>it.pointUsageId)).size,2);
});

test('server issues 4-digit code; no-code initial grant once; next and wrong-code deliveries never change stock',()=>{
 let s=add(empty()); const pid=s.products[0].id;
 const created=call(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:[line(pid,3)],cash:0});
 s=created.data;const id=s.invoices[0].id,code=s.invoices[0].deliveryCode;
 assert.match(code,/^\d{4}$/);assert.equal(s.products[0].stock,10);
 assert.throws(()=>call(s,'delivery.confirm',delivery(id,1)),/correct 4-digit/);
 const first=call(s,'delivery.confirm',delivery(id,1,{initialDeliveryGrant:created.result.initialDeliveryGrant}));
 s=first.data;assert.equal(s.products[0].stock,9);assert.equal(s.invoices[0].items[0].delivered,1);
 assert.throws(()=>call(s,'delivery.confirm',delivery(id,1,{initialDeliveryGrant:created.result.initialDeliveryGrant})),/correct 4-digit/);
 assert.throws(()=>call(s,'delivery.confirm',delivery(id,2,{deliveryCode:'wrong'})),/correct 4-digit/);
 assert.equal(s.products[0].stock,9);
 s=call(s,'delivery.confirm',delivery(id,2,{deliveryCode:code})).data;
 assert.equal(s.products[0].stock,7);assert.equal(s.invoices[0].items[0].delivered,3);
 assert.throws(()=>call(s,'delivery.confirm',delivery(id,1,{deliveryCode:code})),/exceeds pending/);
});

test('discarded instant-delivery privilege expires on server',()=>{
 let s=add(empty()); const pid=s.products[0].id;
 const c=call(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:[line(pid,2)]});s=c.data;
 const id=s.invoices[0].id;
 assert.throws(()=>call(s,'delivery.confirm',delivery(id,1,{initialDeliveryGrant:c.result.initialDeliveryGrant}),at+6*60*1000),/correct 4-digit/);
});

test('MRP→DP saves original customer bill, makes one DP sale and one cash return, preserves delivered units and code',()=>{
 let s=add(empty());const pid=s.products[0].id;
 const c=call(s,'mrp.create',{customerName:'Rahul',mobile:'9876543210',address:'Patna',distributorName:'Anita',distributorMobile:'9888888888',items:[line(pid,2)],discountPercent:10,cash:1800});
 s=c.data;const m=s.mrpBills[0];assert.equal(m.mrpTotal,2000);assert.equal(m.total,1800);assert.equal(m.dpTotal,1400);
 assert.equal(s.products[0].stock,10);assert.equal(s.invoices.length,0);assert.equal(balanceFor(s).cash,1800);
 s=call(s,'delivery.confirm',delivery(m.id,1,{initialDeliveryGrant:c.result.initialDeliveryGrant})).data;
 assert.equal(s.products[0].stock,9);assert.equal(s.mrpBills[0].items[0].delivered,1);
 const convert=call(s,'mrp.convert',{mrpBillId:m.id,returnMode:'Cash'},at+60_000);
 s=convert.data;
 assert.equal(convert.result.refundAmount,400);
 assert.equal(s.mrpBills[0].status,'Converted');assert.equal(s.mrpBills[0].total,1800);
 assert.equal(s.mrpBills[0].convertedInvoiceId,s.invoices[0].id);
 assert.equal(s.invoices[0].total,1400);assert.equal(s.invoices[0].deliveryCode,m.deliveryCode);
 assert.equal(s.invoices[0].items[0].delivered,1);assert.equal(s.products[0].stock,9);
 assert.equal(s.payments.length,1);assert.equal(s.payments[0].amount,1800);
 assert.equal(s.distributorReturns.length,1);assert.equal(s.distributorReturns[0].amount,400);
 assert.equal(balanceFor(s).cash,1400);
 assert.equal(reportSnapshot(s).newSalePayment,1400);
 assert.throws(()=>call(s,'mrp.convert',{mrpBillId:m.id,returnMode:'Cash'}),/already converted/);
 assert.throws(()=>call(s,'delivery.confirm',delivery(s.invoices[0].id,1,{deliveryCode:m.deliveryCode==='0000'?'0001':'0000'})),/correct 4-digit/);
 s=call(s,'delivery.confirm',delivery(s.invoices[0].id,1,{deliveryCode:m.deliveryCode}),at+86400000).data;
 assert.equal(s.invoices[0].items[0].delivered,2);assert.equal(s.products[0].stock,8);
 s=call(s,'points.mark',{invoiceId:s.invoices[0].id,pointId:'ID100',productIds:[pid],personName:'Raj'}).data;
 assert.equal(s.pointUsageEvents[0].amount,1400);assert.equal(s.pointUsageEvents[0].points,100);
});

test('failed MRP conversion (insufficient cash balance) has no partial mutation',()=>{
 let s=add(empty());const pid=s.products[0].id;
 s=call(s,'mrp.create',{customerName:'Rahul',mobile:'9876543210',items:[line(pid,2)],discountPercent:10,online:1800,utr:'BANKREF0001'}).data;
 const before=JSON.stringify(s);
 assert.throws(()=>call(s,'mrp.convert',{mrpBillId:s.mrpBills[0].id,returnMode:'Cash'}),/Insufficient Cash/);
 assert.equal(JSON.stringify(s),before);
 s=call(s,'mrp.convert',{mrpBillId:s.mrpBills[0].id,returnMode:'Bank'}).data;
 assert.equal(balanceFor(s).bank,1400);
 assert.equal(s.distributorReturns[0].mode,'Bank');
});
