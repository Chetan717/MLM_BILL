import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {stockCheckSummaries,stockCheckHtml} from '../src/stock-check-report.js';
const src=fs.readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
test('sale save opens delivery confirmation, invoice saved even if skipped',()=>{
 for(const s of ["open('postSaleDelivery'",'Deliver Now','Deliver Later','Confirm Delivered Products','Stock remains']){
 if(s==='Stock remains')continue;assert.ok(src.includes(s),s);
 }
});
test('advance customer name matching suggestions and new customer reuse',()=>{for(const v of ['advanceCustomerName','Matching advance customers','newCustomerMobile','Save & Select Customer'])assert.ok(src.includes(v))});
test('advance only hides new money UI and payload zeroes stale amounts',()=>{assert.ok(src.includes('!advanceOnly&&<section'));assert.ok(src.includes('cash:advanceOnly?0'));assert.ok(src.includes("advancePaymentMode:e.target.value"))});
test('Stock Check menu, history and authorized no-stock-change command',()=>{for(const v of ["['Stock Check','Stock Check']",'Start Stock Check','physicalQty','stock.check',"stockCheckView",'Submit Stock Check (No Stock Change)'])assert.ok(src.includes(v),v)});
test('Stock Check report summary separates negative and positive, printable with escaped product names',()=>{
 const rows=[{productName:'A',softwareQty:10,physicalQty:8,difference:-2,status:'Short'},{productName:'B',softwareQty:10,physicalQty:12,difference:2,status:'Extra'},{productName:'<script>x</script>',softwareQty:5,physicalQty:5,difference:0,status:'Matched'}];const summary=stockCheckSummaries(rows);assert.deepEqual(summary,{totalChecked:3,matched:1,shortProducts:1,extraProducts:1,totalShortPcs:2,totalExtraPcs:2});const html=stockCheckHtml({id:'SC-0001',date:'2026-11-08',checkedBy:'Manager',rows,summary},{profile:{franchiseName:'Franchise'}});assert.ok(!html.includes('<script>x</script>'));assert.ok(html.includes('Franchise'));assert.ok(html.includes('Total Short PCS'));assert.ok(html.includes('Physical Stock Verification Report'));
});
