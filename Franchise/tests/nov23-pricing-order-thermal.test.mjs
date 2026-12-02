import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DISPLAY_PLANS, planEnquiryUrl} from '../src/pricing-plans.js';
import {orderPaidAmount,purchaseReceivedAmount} from '../src/order-payment.js';
import {listExportData} from '../src/list-exports.js';
import {thermalReceiptDocument} from '../src/invoice-print.js';
const main=fs.readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
const landing=fs.readFileSync(new URL('../src/LandingPage.jsx',import.meta.url),'utf8');
test('only two public fixed-price plans, WhatsApp enquiry without checkout or activation',()=>{
  assert.deepEqual(DISPLAY_PLANS.map(x=>[x.months,x.price]),[[6,6000],[12,8000]]);
  for(const p of DISPLAY_PLANS){const u=new URL(planEnquiryUrl(p));assert.equal(u.hostname,'wa.me');assert.equal(u.pathname,'/918789703395');assert.match(u.searchParams.get('text'),new RegExp(`${p.months} Months`));assert.match(u.searchParams.get('text'),/manual activation/);}
  assert.match(landing,/id="pricing"/);assert.match(landing,/Buy Now/);assert.match(landing,/href=\{planEnquiryUrl\(plan\)\}/);
  assert.doesNotMatch(landing,/createOrder|razorpay|paymentGateway|autoActivate/i);
});
test('Order List totals include later company-dues payments but not other orders',()=>{
  const order={id:'O1',payment:0};const receipts=[{orderId:'O1',amount:4000},{orderId:'O1',amount:6000},{orderId:'O2',amount:700}];
  assert.equal(orderPaidAmount(order,receipts),10000);
  assert.equal(orderPaidAmount({...order,payment:500},[{orderId:'O1',amount:250}]),750);
  assert.equal(orderPaidAmount(order,[{orderId:'O1',amount:999,status:'Cancelled'}]),0);
  assert.match(main,/money\(orderPaidAmount\(o,db.companyDuesPayments\|\|\[\]\)\)/);
});
test('Received invoice amount equals its own received qty x rate',()=>{
  const p={items:[{productId:'P1',good:2,leakage:1,price:180},{productId:'P2',good:1,leakage:0,price:40}]};
  assert.equal(purchaseReceivedAmount(p),580);
  assert.equal(purchaseReceivedAmount({items:[{productId:'P3',good:3,leakage:0}]},[{id:'P3',purchase:25}]),75);
  assert.match(main,/title\('Order Received List'/);assert.match(main,/money\(purchaseReceivedAmount\(p,db.products\)\)/);
});
test('Export matches payment totals and renamed received-list columns',()=>{
 const db={products:[],orders:[{id:'O1',date:'2026-11-21',companyName:'Vendor',items:[{ordered:3,good:0,leakage:0,missing:3}],orderTotal:1000,payment:200},{id:'O2',date:'2026-11-10',companyName:'Old',items:[{ordered:1,good:0,leakage:0,missing:1}],orderTotal:100,payment:0}],companyDuesPayments:[{orderId:'O1',amount:300}],purchases:[{id:'R1',date:'2026-11-21',orderId:'O1',companyInvoice:'A',items:[{price:100,good:2,leakage:1}]}]};
 const f={from:'2026-11-20',to:'2026-11-23',search:''};
 const o=listExportData('Order List',db,f);
 assert.equal(o.rows.length,1);assert.match(o.rows[0].join('|'),/INR 500/);assert.deepEqual(o.totals.find(x=>x[0]==='Total Amount'),['Total Amount','INR 1,000']);
 const p=listExportData('Purchase List',db,f);
 assert.equal(p.title,'Order Received List');assert.equal(p.rows[0].at(-1),'300');assert.deepEqual(p.totals.find(x=>x[0]==='Total Amount'),['Total Amount','INR 300']);
});
test('Thermal product row is table-aligned across 58mm and 80mm without hiding amount',()=>{
 for(const width of ['58mm','80mm']){
 const h=thermalReceiptDocument({printFormat:width,invoice:{id:'S1',total:2819,paid:2819},profile:{franchiseName:'Shop'},customer:{name:'A'},items:[{name:'SHAKTISHRI',qty:1,price:2819,pointType:'SP',pointValue:19}]});
 assert.match(h,/<table class="receipt-lines receipt-items"/);assert.match(h,/<th>Product<\/th><th>SP<\/th><th>Qty × Rate<\/th><th>Amount<\/th>/);
 assert.match(h,/<tr class="receipt-item"><td class="receipt-item-name"/);assert.match(h,/SHAKTISHRI/);assert.match(h,/SP: 19/);assert.match(h,/1 × ₹2,819/);assert.match(h,/<td class="receipt-item-value">₹2,819<\/td>/);
 assert.doesNotMatch(h,/item-amount"><\/div>/);
 }
});
