import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {saleProductRows} from '../src/sale-products.js';
const app=readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');

test('Sale List displays catalog product name after partial and complete delivery, never internal ID',()=>{
 const master=[{id:'p-mo8p1ds1-abc1',name:'Herbal Juice'},{id:'p-0123456789',name:'Face Wash'}];
 const inv={items:[{productId:'p-mo8p1ds1-abc1',qty:5,delivered:4},{productId:'p-0123456789',qty:2,delivered:2}]};
 const lines=saleProductRows(inv,master);
 assert.deepEqual(lines.map(x=>x.name),['Herbal Juice','Face Wash']);
 assert.deepEqual(lines.map(x=>[x.qty,x.delivered,x.pending]),[[5,4,1],[2,2,0]]);
 assert.ok(lines.every(x=>!x.name.startsWith('p-')));
});
test('Old product snapshots remain readable; missing names never expose database codes',()=>{
 const rows=saleProductRows({items:[{productId:'p-legacy00001',name:'Nutrition Powder',qty:1,delivered:1},{productId:'p-unknown1234',name:'p-unknown1234',qty:1,delivered:0}]},[]);
 assert.equal(rows[0].name,'Nutrition Powder');
 assert.equal(rows[1].name,'Product name unavailable');
});
test('Sale List has human-readable Products column and delivery quantities',()=>{
 assert.match(app,/\['Invoice','Customer \/ Mobile','Products','Amount'/);
 assert.match(app,/saleProductRows\(i,db\.products\)/);
 assert.match(app,/sale-product-name/);
 assert.match(app,/Delivered \$\{line\.delivered\}/);
});
