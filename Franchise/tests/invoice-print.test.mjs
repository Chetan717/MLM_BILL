import test from 'node:test';
import assert from 'node:assert/strict';
import { invoiceViewHtml,invoicePrintableDocument,invoicePdfName } from '../src/invoice-print.js';
const sample = {
  franchiseName:'Adhishree',
  profile:{franchiseName:'ADHISHREE',gst:'27AAAAA0000A1Z5',mobile:'9888888888',address:'Main Road, Pune, Maharashtra'},
  invoice:{id:'INV-00125',date:'2026-10-30',total:1250,paid:1000,pointUsed:false},
  customer:{name:'Rahul Kumar',mobile:'9876543210',address:'Pune'},
  items:[{name:'Herbal Juice',qty:2,delivered:1,price:500,pointType:'SP',pointValue:10},{name:'Face Wash',qty:1,delivered:1,price:250,pointType:'None',pointValue:0}]
};
test('only invoice document is present',()=>{
  const d=invoicePrintableDocument(sample);
  for(const word of ['ADHISHREE','INV-00125','Rahul Kumar','Herbal Juice','Face Wash','2026-10-30','Payment Due','1 pcs pending'])assert.ok(d.includes(word),word);
  for(const word of ['SaaS Demo','Sign Out','Cloudflare D1','Dashboard','Recent Payments','workers.dev'])assert.ok(!d.includes(word),word);
  assert.ok(d.includes('<title>Invoice_INV-00125_Rahul-Kumar_Herbal-Juice_Face-Wash_2026-10-30</title>'));
});
test('correct billing totals, quantities, point and delivery',()=>{
  const html=invoiceViewHtml(sample);
  assert.ok(html.includes('₹1,250'));assert.ok(html.includes('₹1,000'));assert.ok(html.includes('₹250'));
  assert.ok(html.includes('SP: 20'));assert.ok(html.includes('1 pcs pending'));
});
test('escaped customer input cannot inject HTML',()=>{
  const html=invoiceViewHtml({...sample,customer:{...sample.customer,name:'<img src=x onerror=alert(1)>'}});
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!html.includes('<img src=x onerror'));
});
test('safe filename includes invoice, customer, purchased products and date',()=>{
  const name=invoicePdfName(sample);
  assert.equal(name,'Invoice_INV-00125_Rahul-Kumar_Herbal-Juice_Face-Wash_2026-10-30');
  assert.ok(!/[/\\:<>"?*|]/.test(name));
});
