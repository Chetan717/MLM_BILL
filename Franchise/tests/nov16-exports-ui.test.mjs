import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {listExportData,listCsv,pdfFromJpegPages,EXPORT_PAGES} from '../src/list-exports.js';
const source=readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
const date='2026-11-16';
function data(){
 const pt=(id,pointUsed,pointUsedAt)=>({productId:'p1',qty:2,price:500,pointType:'SP',pointValue:25,pointUsed,pointUsedAt,pointId:'ID-123',pointPerson:'Ram'});
 return {customers:[{id:'c1',name:'Rahul',mobile:'9876543210'}],products:[{id:'p1',name:'Herbal Juice',sale:550,purchase:300,stock:10,min:2,pointType:'SP',pointValue:25}],
  invoices:[{id:'INV-1',date,customerId:'c1',status:'Active',total:1000,paid:200,items:[pt('p1',false,'')]},{id:'INV-2',date:'2026-11-14',customerId:'c1',status:'Active',total:1000,paid:1000,items:[pt('p1',true,'2026-11-16T10:00:00Z')]}],orders:[],purchases:[]};
}
test('All requested export types are available',()=>{
 for(const p of ['Sale List','Order List','Purchase List','Stock','Customer Dues','Approved Point List','Pending Point'])assert.ok(EXPORT_PAGES.includes(p));
});
test('Approval date filter uses actual date points were used, with full sums',()=>{
 const approved=listExportData('Approved Point List',data(),{from:date,to:date});
 assert.equal(approved.rows.length,1);assert.equal(approved.rows[0][0],'INV-2');
 assert.equal(approved.totals[1][1],'INR 1,000');assert.equal(approved.totals[2][1],'50');
 const pending=listExportData('Pending Point',data(),{from:date,to:date});
 assert.equal(pending.rows.length,1);assert.equal(pending.rows[0][0],'INV-1');
});
test('CSV exports whole filtered list, UTF-8 BOM, safe spreadsheet cells',()=>{
 const full=listExportData('Sale List',data(),{});assert.equal(full.rows.length,2);
 const csv=listCsv(full);assert.ok(csv.startsWith('\ufeff'));assert.equal(csv.split('\r\n').length,full.rows.length+full.totals.length+1);
 assert.equal(listExportData('Sale List',data(),{search:'INV-2'}).rows.length,1);
 const inj=listCsv({heads:['A'],rows:[['=SUM(1,2)'],['-10'],['@risk'],['+10']],totals:[]});
 assert.match(inj,/^\ufeffA\r\n"'=SUM\(1,2\)"/);
 assert.ok(inj.includes("'-10"));
});
test('PDF output uses valid PDF structure without a CDN',async()=>{
 const fake=new Uint8Array([0xff,0xd8,0xff,0xd9]);const blob=pdfFromJpegPages([{width:100,height:100,bytes:fake}]);const bytes=new Uint8Array(await blob.arrayBuffer());const str=new TextDecoder().decode(bytes);
 assert.ok(str.startsWith('%PDF-1.4'));assert.match(str,/\/Type \/Catalog/);assert.match(str,/\/Count 1/);assert.match(str,/%%EOF/);
});
test('UI exposes product Edit, hidden book stock entry, quotation actions, support and point menus',()=>{
 assert.match(source,/openEditProduct/);assert.match(source,/product\.update/);
 assert.match(source,/Download CSV/);assert.match(source,/Download PDF/);
 assert.match(source,/quotation\.delete/);assert.match(source,/View \/ Print/);
 assert.match(source,/24\/7 Customer Support/);assert.match(source,/8789703395/);
 assert.match(source,/Approved Point List/);assert.match(source,/Pending Point/);
 assert.doesNotMatch(source,/Difference \(Preview\)/);
 assert.doesNotMatch(source,/<th>Book Qty<\/th>/);
});
