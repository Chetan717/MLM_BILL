import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {invoicePrintableDocument,groupInvoicePoints} from '../src/invoice-print.js';
import {listExportData} from '../src/list-exports.js';
const input={invoice:{id:'INV-1',date:'2026-11-17',createdAt:'2026-11-17T10:00:00.000+05:30',total:1800,paid:1800,deliveryCode:'0482',mrpTotal:2000,discountPercent:10,discountAmount:200},customer:{name:'Rahul',mobile:'9876543210',address:'Patna'},profile:{franchiseName:'DEMO FRANCHISE',address:'Main Road',mobile:'9000000000'},items:[{productId:'A',name:'Herbal Juice',qty:2,price:1000,delivered:1,pointType:'SP',pointValue:60}],invoicePayments:[{mode:'Cash',type:'sale',amount:1800}]};
test('all three A4 formats and three thermal variants render the same invoice and four-digit delivery code',()=>{
 for(const format of ['A4 Standard','A4 Detailed','A4 Minimal','Thermal Compact 58mm','Thermal Compact 80mm','Thermal Detailed 80mm']){
  const out=invoicePrintableDocument({...input,printFormat:format});
  assert.match(out,/0482/,format);assert.match(out,/INV-1/);assert.match(out,/Herbal Juice/);assert.match(out,/Rahul/);
  assert.match(out,/1,800/);
  if(format.includes('Thermal'))assert.match(out,/receipt-paper/);
  else assert.match(out,/inv-sheet/);
 }
});
test('point usage groups products per action, never per calendar date',()=>{
 const items=[{name:'A',qty:1,pointUsed:true,pointUsedAt:'2026-11-17T10:00:00+05:30',pointUsageId:'ev1',pointType:'SP',pointValue:12},
 {name:'B',qty:1,pointUsed:true,pointUsedAt:'2026-11-17T10:00:00+05:30',pointUsageId:'ev1',pointType:'SP',pointValue:15},
 {name:'C',qty:1,pointUsed:true,pointUsedAt:'2026-11-17T16:00:00+05:30',pointUsageId:'ev2',pointType:'SP',pointValue:18}];
 const grouped=groupInvoicePoints(items);assert.equal(grouped.length,2);assert.equal(grouped[0].products.length,2);assert.equal(grouped[1].products.length,1);
});
test('approved point list has two rows for two actions on same invoice and date',()=>{
 const db={invoices:[{id:'INV-1',date:'2026-11-17',customerId:'cu1',items:[]}],customers:[{id:'cu1',name:'Rahul'}],products:[],pointUsageEvents:[
 {id:'EV1',invoiceId:'INV-1',date:'2026-11-17',at:'2026-11-17T10:00:00+05:30',personName:'Raj',products:[{productName:'A',qty:1,amount:100,points:10},{productName:'B',qty:2,amount:200,points:20}],amount:300,points:30},
 {id:'EV2',invoiceId:'INV-1',date:'2026-11-17',at:'2026-11-17T16:00:00+05:30',personName:'Raj',products:[{productName:'C',qty:1,amount:300,points:30}],amount:300,points:30}
 ]};
 const r=listExportData('Approved Point List',db,{from:'2026-11-17',to:'2026-11-17'});
 assert.equal(r.rows.length,2);assert.equal(r.rows[0][2],'16:00:00');assert.equal(r.rows[0][4],'1');assert.equal(r.rows[1][2],'10:00:00');assert.equal(r.rows[1][4],'3');assert.ok(!r.heads.includes('Products'));assert.match(JSON.stringify(r.totals),/600/);assert.match(JSON.stringify(r.totals),/60/);
});
test('Franchise offers 3 MRP views and DP price/MRP price and delivery code entry',()=>{
 const source=fs.readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
 for(const token of ['New Sale MRP','MRP Bill List','Return & Convert to Sale','DP Price','MRP Price','4-digit Delivery Code'])assert.ok(source.includes(token),token);
 assert.match(source,/distributorReturns/);
});
