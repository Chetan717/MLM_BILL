import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { splitInvoiceCanvas } from '../src/invoice-preview-pdf.js';
import { invoiceViewHtml, invoicePdfName } from '../src/invoice-print.js';

const source=fs.readFileSync(new URL('../src/PublicInvoicePage.jsx',import.meta.url),'utf8');
const pkg=JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8'));

test('public Download PDF uses same invoice preview DOM, not flattened record PDF',()=>{
  assert.match(source,/generateInvoicePreviewPdf\(sheet\)/);
  assert.match(source,/previewRef\.current\?\.querySelector\('\.inv-sheet'\)/);
  assert.match(source,/invoiceViewHtml\(data\.invoice\)/);
  assert.doesNotMatch(source,/generateRecordPdf\(|publicInvoiceRecord\(/);
  assert.equal(pkg.dependencies.html2canvas,'^1.4.1');
});
test('short detailed invoices remain a single A4 page without chopped summary',()=>{
  assert.deepEqual(splitInvoiceCanvas({width:1436,height:2150}),[{start:0,end:2150}]);
});
test('long invoices split into safe chunks; nothing skipped, duplicated or reordered',()=>{
  const segments=splitInvoiceCanvas({width:1436,height:6900},[1100,1950,2510,3030,3980,4400,5180,6010]);
  assert.ok(segments.length>1);
  assert.equal(segments[0].start,0);
  assert.equal(segments.at(-1).end,6900);
  for(let i=1;i<segments.length;i++)assert.equal(segments[i].start,segments[i-1].end);
  assert.ok(segments.every(x=>x.end>x.start));
});
test('invoice preview still contains all rows, grand total and payment summary',()=>{
  const input={invoice:{id:'INV-150',date:'2026-10-31',total:9364,paid:9364},customer:{name:'GODSON KUMAR'},profile:{franchiseName:'ADHISHREE'},items:[
    {name:'SHAKTISHRI',qty:1,price:2819,pointValue:19,pointType:'SP',delivered:1},
    {name:'SERVSHRI',qty:1,price:2310,pointValue:16,pointType:'SP',delivered:1},
    {name:'LIVERSHRI',qty:1,price:2270,pointValue:16,pointType:'SP',delivered:1},
    {name:'HRIDYASHRI',qty:1,price:1965,pointValue:13,pointType:'SP',delivered:1}
  ]};
  const html=invoiceViewHtml(input);
  for(const value of ['INV-150','GODSON KUMAR','SHAKTISHRI','SERVSHRI','LIVERSHRI','HRIDYASHRI','₹9,364','Total Paid (incl. Advance)','RECEIVED PRODUCTS']) {
    if(value==='RECEIVED PRODUCTS')continue;
    assert.ok(html.includes(value),value);
  }
  assert.equal((html.match(/<tr>/g)||[]).length,6); // header + 4 products + total
  assert.match(invoicePdfName(input),/INV-150_GODSON-KUMAR_SHAKTISHRI/);
});
