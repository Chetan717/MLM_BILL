import test from 'node:test';
import assert from 'node:assert/strict';
import {invoiceUrl,invoiceShareMessage} from '../src/invoice-link.js';
import {publicInvoiceRecord} from '../src/public-invoice-record.js';
import {invoiceViewHtml,invoicePdfName} from '../src/invoice-print.js';
const token='X'.repeat(43);
const record={reference:'INV-12',contact:'Ramesh',date:'2026-11-12',
 fields:[['Invoice Total','₹1,000'],['Received','₹800'],['Payment Dues','₹200']],lines:[{label:'Juice',detail:'Qty 2 · Amount ₹1,000'}]};
test('Link uses current Franchise app origin and never puts customer PII in URL',()=>{
 assert.equal(invoiceUrl('https://franchise.example',token),'https://franchise.example/invoice/'+token);
 assert.throws(()=>invoiceUrl('https://franchise.example','INV-12'));
});
test('WhatsApp message includes invoice, products, paid/due and app download URL',()=>{
 const text=invoiceShareMessage(record,invoiceUrl('https://franchise.example',token),'Adhishree');
 for(const field of ['INV-12','Ramesh','Adhishree','Juice','₹1,000','₹800','₹200','/invoice/'+token,'PDF download'])assert.ok(text.includes(field),field);
});
test('Public invoice generates full invoice-only HTML and downloadable PDF record',()=>{
 const view={invoice:{id:'INV-12',date:'2026-11-12',total:1000,paid:800,status:'Active'},
  customer:{name:'Ramesh',mobile:'9988776655',address:'Patna'},profile:{franchiseName:'Adhishree',mobile:'9876543210',address:'Main Road',gst:''},franchiseName:'Adhishree',
  items:[{productId:'p1',name:'Juice',qty:2,price:500,delivered:1,pointType:'SP',pointValue:10,pointUsed:false}],
  invoicePayments:[{type:'sale',mode:'Cash',amount:800,date:'2026-11-12'}],
  invoiceAdvances:[],deliveryHistory:[{deliveryOperationId:'del1',recipientName:'Ram',productId:'p1',qty:1,at:'2026-11-12T08:00:00Z'}],refundEvent:null};
 const html=invoiceViewHtml(view);assert.match(html,/Adhishree/);assert.match(html,/INV-12/);assert.match(html,/Juice/);
 assert.doesNotMatch(html,/Cloudflare|Sign Out|SaaS Demo/);
 const pdf=publicInvoiceRecord(view);assert.equal(pdf.lines.length,1);assert.equal(pdf.totals.find(x=>x[0]==='Payment Due')[1],'₹200');
 assert.match(pdf.filename, /INV-12_Ramesh_Juice_2026-11-12\.pdf/);
 assert.equal(pdf.businessName,'Adhishree');
});
