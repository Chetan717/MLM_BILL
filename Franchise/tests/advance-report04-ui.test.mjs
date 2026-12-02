import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {reportSummary,advanceReceiptAvailable,activeAdvanceForInvoice} from '../src/report-summary.js';
import {invoiceViewHtml,thermalReceiptDocument} from '../src/invoice-print.js';
const source=fs.readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
const state=()=>({advanceReceipts:[{id:'ADV-1',customerId:'cu1',mode:'Bank',date:'2026-11-04',amount:1000}],advanceAllocations:[{id:'a1',receiptId:'ADV-1',invoiceId:'INV-1',date:'2026-11-04',amount:500,released:0,refunded:0}],advanceReturns:[],payments:[{id:'p1',invoiceId:'INV-1',type:'sale',date:'2026-11-04',mode:'Cash',amount:200}],paymentReversals:[],invoices:[{id:'INV-1',date:'2026-11-04',status:'Active',total:1000,paid:700,items:[{qty:1,delivered:0}]}]});
test('advance receipt Available excludes allocated, and report cards count advance only once',()=>{
 const s=state();assert.equal(advanceReceiptAvailable(s,s.advanceReceipts[0]),500);assert.equal(activeAdvanceForInvoice(s,'INV-1'),500);
 const rep=reportSummary(s);assert.equal(rep.advancePaymentReceived,1000);assert.equal(rep.newSalePayment,200);assert.equal(rep.totalPaymentReceived,1200);assert.equal(rep.customerDues,300);assert.equal(rep.pendingDelivery,1);
 s.advanceReturns.push({receiptId:'ADV-1',date:'2026-11-04',amount:200,mode:'Cash'});assert.equal(advanceReceiptAvailable(s,s.advanceReceipts[0]),300);assert.equal(reportSummary(s).totalPaymentReceived,1000);
});
test('cancel/reverse syncs four report cards and avoids double money count',()=>{
 const s=state();s.invoices[0].status='Cancelled';s.invoices[0].paid=0;
 s.paymentReversals.push({paymentId:'p1',invoiceId:'INV-1',type:'sale',date:'2026-11-04',amount:200,payoutId:'R1'});
 s.advanceReturns.push({receiptId:'ADV-1',date:'2026-11-04',amount:500,kind:'INVOICE_REFUND'});s.advanceAllocations[0].refunded=500;
 const r=reportSummary(s);assert.equal(r.totalSale,0);assert.equal(r.newSalePayment,0);assert.equal(r.advancePaymentReceived,500);assert.equal(r.totalPaymentReceived,500);assert.equal(r.customerDues,0);assert.equal(r.pendingDelivery,0);
});
test('Franchise UI includes complete linked advance menus and selectable refund payout',()=>{
 for(const phrase of ['Advance Payment Received','advance.receive','advance.return','advanceReceiptId','advanceDisposition','payoutMode','reportSummary(db,dateFrom,dateTo)','Low Alert Stock']) assert.ok(source.includes(phrase),phrase);
 assert.ok(source.includes('Print / Save Receipt'));
});
test('A4 invoice shows advance cash bank breakdown and no application shell',()=>{
 const t={invoice:{id:'INV-1',date:'2026-11-04',status:'Active',total:1000,paid:700},customer:{name:'Rani'},profile:{franchiseName:'My Store'},items:[{name:'Herbal',qty:1,price:1000,delivered:0,pointType:'None'}],invoiceAdvances:[{amount:500}],invoicePayments:[{type:'sale',mode:'Cash',amount:200}]};
 const page=invoiceViewHtml(t);assert.match(page,/Advance Adjusted/);assert.match(page,/New Cash/);assert.match(page,/New Bank/);assert.match(page,/Total Paid \(incl\. Advance\)/);assert.doesNotMatch(page,/Sign Out|Cloudflare D1/);
 const receipt=thermalReceiptDocument({...t,printFormat:'58mm'});assert.match(receipt,/incl\. Advance/);
});
