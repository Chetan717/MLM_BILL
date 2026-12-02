import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {invoiceViewHtml,groupInvoiceDeliveries} from '../src/invoice-print.js';
const app=readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
test('one delivery operation prints one grouped receiver statement, separate dates remain separate',()=>{
 const items=[{productId:'a',name:'Apple',qty:2,delivered:2,price:100},{productId:'b',name:'Banana',qty:2,delivered:2,price:100}];
 const events=[{invoiceId:'INV-1',deliveryOperationId:'DOP-2',at:'2026-11-01T07:00:00.000Z',recipientName:'Shyam',productId:'a',qty:1},
 {invoiceId:'INV-1',deliveryOperationId:'DOP-1',at:'2026-10-31T07:00:00.000Z',recipientName:'Ram',productId:'a',qty:1},
 {invoiceId:'INV-1',deliveryOperationId:'DOP-1',at:'2026-10-31T07:00:00.000Z',recipientName:'Ram',productId:'b',qty:1}];
 assert.equal(groupInvoiceDeliveries(events,items).length,2);
 const h=invoiceViewHtml({invoice:{id:'INV-1',date:'2026-10-31',total:400,paid:400},items,deliveryHistory:events});
 assert.match(h,/Apple 1 pcs, Banana 1 pcs delivered to Ram/);
 assert.match(h,/Apple 1 pcs delivered to Shyam/);
 assert.equal((h.match(/class="inv-delivery-event"/g)||[]).length,2);
 assert.ok(h.indexOf('Ram')!==h.indexOf('Shyam'));
});
test('date-adjacent search is available without duplicate top search on date list pages',()=>{
 assert.match(app,/DATE_FILTER_PAGES\.has\(page\)&&<label className="date-range-search">Search/);
 assert.match(app,/!DATE_FILTER_PAGES\.has\(page\)&&<div className="topsearch">/);
});
test('action menu auto-closes outside click, Escape and item selection',()=>{
 assert.match(app,/document\.addEventListener\('pointerdown',outside\)/);
 assert.match(app,/!el\.contains\(e\.target\)/);
 assert.match(app,/e\.key==='Escape'/);
 assert.match(app,/closest\('details'\)\.open=false;fn\(\)/);
});
test('editing order keeps previous paid balance and auto-fills only the outstanding additional payment',()=>{
 assert.match(app,/orderPaymentSummary\(o,oldCart,db\.products/);
 assert.match(app,/additionalPayment:info\.due/);
 assert.match(app,/Previously Paid \(protected\)/);
 assert.match(app,/Additional Company Payment/);
});
test('product delivery uses a single receiver input and unused points show combined dues',()=>{
 assert.match(app,/aria-label="Received By \/ Person Name"/);
 assert.doesNotMatch(app,/deliveryRecipients\[/);
 assert.match(app,/recipientName:deliveryRecipient\.trim\(\)/);
 assert.match(app,/Combined Outstanding Point Dues/);
 assert.match(app,/pointSummary\(i\)\.points/);
});
