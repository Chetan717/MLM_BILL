import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,allowed} from '../worker/business.js';
import {STAFF_GRANTABLE_ACTIONS,pageGrants} from '../worker/permissions.js';
const owner={id:'owner',name:'Owner',role:'owner'};
const now=Date.parse('2026-11-16T11:00:00+05:30');
const empty=()=>({customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],quotations:[],cashOpening:0,bankOpening:0,profiles:{fr1:{franchiseName:'Demo'}}});
const cmd=(s,a,p,actor=owner)=>executeCommand(s,a,p,actor,now).data;

test('Edit product keeps ID/stock, changes prices/name, and never creates a duplicate',()=>{
 let s=cmd(empty(),'product.add',{name:'Herbal Juce',sale:500,purchase:300,stock:8,min:2,pointType:'SP',pointValue:20});
 const before=s.products[0];
 s=cmd(s,'sale.create',{customerName:'Customer',mobile:'9876543210',items:[{productId:before.id,qty:1}],cash:0,online:0});
 const oldPrice=s.invoices[0].items[0].price;
 s=cmd(s,'product.update',{productId:before.id,name:'Herbal Juice',sale:550,purchase:320,min:3,pointType:'SP',pointValue:22,stock:9999});
 assert.equal(s.products.length,1);
 assert.equal(s.products[0].id,before.id);
 assert.equal(s.products[0].name,'Herbal Juice');
 assert.equal(s.products[0].sale,550);
 assert.equal(s.products[0].stock,8);
 assert.equal(s.invoices[0].items[0].price,oldPrice);
 assert.equal(s.invoices[0].total,500);
 assert.equal(s.audit[0].action,'product.update');
});
test('Product edit rejects invalid amounts and nonexistent product',()=>{
 let s=cmd(empty(),'product.add',{name:'Juice',sale:100});
 assert.throws(()=>cmd(s,'product.update',{productId:'bad',name:'New',sale:100}),/Product not found/);
 assert.throws(()=>cmd(s,'product.update',{productId:s.products[0].id,name:'New',sale:-1}),/Invalid numeric/);
});
test('Quotation Edit and Delete are auditable and never erase converted quotes',()=>{
 let s=cmd(empty(),'product.add',{name:'A',sale:100});const id=s.products[0].id;
 s=cmd(s,'quotation.create',{customerName:'Amit',mobile:'9876543210',items:[{productId:id,qty:2}]});
 const q=s.quotations[0];
 s=cmd(s,'quotation.update',{quotationId:q.id,customerName:'Amit New',mobile:'9876543210',items:[{productId:id,qty:1}]});
 assert.equal(s.quotations[0].amount,100);
 s=cmd(s,'quotation.delete',{quotationId:q.id});
 assert.equal(s.quotations[0].status,'Deleted');assert.equal(s.audit[0].action,'quotation.delete');
 assert.throws(()=>cmd(s,'quotation.delete',{quotationId:q.id}),/already deleted/);
 assert.throws(()=>cmd(s,'sale.create',{customerName:'Amit',mobile:'9876543210',items:[{productId:id,qty:1}],quotationId:q.id}),/Deleted quotation/);
 s=cmd(s,'quotation.create',{customerName:'Other',mobile:'9888888888',items:[{productId:id,qty:1}]});
 const q2=s.quotations[0];s=cmd(s,'sale.create',{customerName:'Other',mobile:'9888888888',items:[{productId:id,qty:1}],quotationId:q2.id});
 assert.throws(()=>cmd(s,'quotation.delete',{quotationId:q2.id}),/converted/);
});
test('Worker permissions expose edits, quotation delete and split point pages',()=>{
 assert.ok(STAFF_GRANTABLE_ACTIONS.includes('product.update'));
 assert.ok(STAFF_GRANTABLE_ACTIONS.includes('quotation.delete'));
 assert.ok(pageGrants('Approved Point List').includes('view.points'));
 assert.ok(pageGrants('Pending Point').includes('points.mark'));
 assert.equal(allowed('cashier','quotation.delete'),false);
 assert.equal(allowed('owner','product.update'),true);
});
