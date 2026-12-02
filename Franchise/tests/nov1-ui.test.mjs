import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {unusedPointTotals} from '../src/points-summary.js';
import {orderPaymentSummary} from '../src/order-payment.js';
import {invoiceViewHtml} from '../src/invoice-print.js';
import {sharePhone,shareFilename} from '../src/share-pdf.js';
const file=name=>fs.readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
test('unused amount and remaining points exclude used products (PDF example)',()=>{
 const lines=[{qty:1,price:2000,pointType:'SP',pointValue:5,pointUsed:false},{qty:1,price:1500,pointType:'SP',pointValue:3,pointUsed:true},{qty:1,price:3000,pointType:'SP',pointValue:7,pointUsed:false}];
 assert.deepEqual(unusedPointTotals(lines),{amount:5000,points:12,count:2});
 assert.deepEqual(unusedPointTotals(lines.map(x=>({...x,pointUsed:true}))),{amount:0,points:0,count:0});
 assert.deepEqual(unusedPointTotals(lines,true),{amount:0,points:0,count:0});
});
test('printed invoice does not append USED to points column and prints bold pending totals',()=>{
 const invoice={id:'INV-55',date:'2026-11-01',total:6500,paid:6500};
 const items=[{name:'Product A',qty:1,price:2000,pointType:'SP',pointValue:5,pointUsed:false},{name:'Product B',qty:1,price:1500,pointType:'SP',pointValue:3,pointUsed:true},{name:'Product C',qty:1,price:3000,pointType:'SP',pointValue:7,pointUsed:false}];
 const html=invoiceViewHtml({invoice,items,customer:{name:'Rahul'},profile:{franchiseName:'Test'}});
 assert.ok(html.includes('₹5,000'));assert.ok(html.includes('12 Points'));assert.ok(!html.includes('(USED)'));assert.ok(html.includes('Point Used By')===false);
});
test('order payment auto-calc distinguishes old payment from new due',()=>{
 const info=orderPaymentSummary({id:'PO-1',payment:5000,items:[{productId:'a',price:1000}]},[{productId:'a',qty:5},{productId:'b',qty:1}],[{id:'b',purchase:2000}],[]);
 assert.deepEqual(info,{total:7000,alreadyPaid:5000,due:2000});
});
test('customer and supplier whatsapp phone normalization, safe filename',()=>{
 assert.equal(sharePhone('98765 43210'),'919876543210');assert.equal(sharePhone('+91 9876543210'),'919876543210');assert.equal(sharePhone('N/A'),'');
 assert.equal(shareFilename({type:'Sale Invoice',reference:'INV-1',contact:'Rahul Kumar'}),'Sale-Invoice_INV-1_Rahul-Kumar.pdf');
});
test('sale list has no product-name column; major lists have WhatsApp actions',()=>{
 const src=file('main-app.jsx');const sale=src.slice(src.indexOf("page === 'Sale List'"),src.indexOf("page === 'Customer History'"));
 assert.ok(!sale.includes("'Products','Amount'"));assert.ok(!sale.includes('saleProductRows'));
 for(const t of ['customerInvoiceShare(i)','orderShare(o)','purchaseShare(p)','quoteShare(q)','deliveryShare(i,page)']) assert.ok(src.includes('whatsAppButton('+t+')'),t);
});
test('both admin and franchise login screens offer default-hidden password toggle',()=>{
 const adminPath=new URL('../../admin-app/src/Admin.jsx',import.meta.url);
 const fran=file('Franchise.jsx');const examples=fs.existsSync(adminPath)?[fs.readFileSync(adminPath,'utf8'),fran]:[fran];for(const s of examples){assert.ok(s.includes('showPassword?"text":"password"'));assert.ok(s.includes('aria-label={showPassword?"Hide password":"Show password"}'));}
});
