import test from 'node:test';import assert from 'node:assert/strict';import {listExportData} from '../src/list-exports.js';import {unusedPointTotals} from '../src/points-summary.js';
test('one pending invoice, product-wise residual quantities and points',()=>{
 const db={customers:[{id:'c',name:'Rahul'}],products:[{id:'a',name:'Apple'},{id:'b',name:'Ball'}],invoices:[{id:'INV-001',date:'2026-11-18',customerId:'c',status:'Active',items:[{productId:'a',qty:2,pointUsedQty:1,price:1000,pointType:'SP',pointValue:10},{productId:'b',qty:2,pointUsedQty:1,price:1000,pointType:'SP',pointValue:5}]}]};
 assert.deepEqual(unusedPointTotals(db.invoices[0].items),{amount:2000,points:15,count:2});
 const report=listExportData('Pending Point',db);
 assert.equal(report.rows.length,1);assert.match(report.rows[0][3],/Apple \(1 pcs\)/);assert.match(report.rows[0][3],/Ball \(1 pcs\)/);
 assert.equal(report.rows[0][4],'2');assert.equal(report.rows[0][6],'15');
});
