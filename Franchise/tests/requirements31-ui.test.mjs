import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {invoiceViewHtml,groupInvoicePoints} from '../src/invoice-print.js';
const app=readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
test('invoice watermark visible for cancelled and deleted while preserving invoice details',()=>{
 const input={invoice:{id:'INV-12',date:'2026-10-31',status:'Cancelled',total:100,paid:0},customer:{name:'A'},items:[{name:'Apple',qty:1,price:100,pointType:'SP',pointValue:1,delivered:0}]};
 let html=invoiceViewHtml(input);assert.match(html,/inv-void-watermark/);assert.match(html,/CANCELLED/);assert.match(html,/Apple/);
 html=invoiceViewHtml({...input,invoice:{...input.invoice,status:'Deleted'}});assert.match(html,/DELETED/);
});
test('every product delivery shows actual receiver and time; point summary grouped per person and local day',()=>{
 const items=[{productId:'a',name:'Apple',qty:1,pointType:'SP',pointValue:1,pointUsed:true,pointPerson:'Ram',pointUsedAt:'2026-10-31T08:00:00Z',pointId:'ID-1'},
 {productId:'b',name:'Banana',qty:1,pointType:'SP',pointValue:2,pointUsed:true,pointPerson:'Ram',pointUsedAt:'2026-10-31T09:00:00Z',pointId:'ID-1'},
 {productId:'c',name:'Mango',qty:1,pointType:'SP',pointValue:3,pointUsed:true,pointPerson:'Ram',pointUsedAt:'2026-11-01T09:00:00Z',pointId:'ID-1'}];
 assert.equal(groupInvoicePoints(items).length,2);
 const html=invoiceViewHtml({invoice:{id:'INV-1',date:'2026-10-31',total:0,paid:0},items,deliveryHistory:[{invoiceId:'INV-1',productId:'a',qty:1,recipientName:'Ram',at:'2026-10-31T09:00:00Z'},{invoiceId:'INV-1',productId:'b',qty:1,recipientName:'Shyam',at:'2026-10-31T10:00:00Z'}]});
 assert.match(html,/Apple 1SP, Banana 2SP/);assert.match(html,/delivered to Ram/);assert.match(html,/delivered to Shyam/);
});
test('UI has separate company dues, one row per pending invoice, no sale list date column and action menus',()=>{
 assert.match(app,/Company Dues/);assert.match(app,/company\.dues\.receive/);assert.match(app,/pendingInvoices\.filter/);assert.match(app,/View \{i\.items\.length\} Products/);
 assert.match(app,/actionMenu/);assert.doesNotMatch(app,/\['Invoice','Customer \/ Mobile','Date & Time'/);
 assert.match(app,/Received By \/ Person Name/);assert.match(app,/Selected Product/);
});
