import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand} from '../worker/business.js';
const actor={id:'owner',name:'Owner',role:'owner'};
function fresh(){return {franchises:[{id:'fr1',name:'A'}],profiles:{fr1:{}},customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:5000,bankOpening:5000,quotations:[]};}
function send(s,action,payload,at=Date.parse('2026-10-31T10:30:00+05:30')){return executeCommand(s,action,payload,actor,at).data;}
test('delivery operation applies one explicit received-by name to all selected products',()=>{
 let s=fresh();s=send(s,'product.add',{name:'Apple',sale:100,purchase:60,stock:10});s=send(s,'product.add',{name:'Banana',sale:200,purchase:110,stock:10});
 s=send(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:s.products.map(p=>({productId:p.id,qty:2})),cash:0,online:0});
 const id=s.invoices[0].id;
 assert.throws(()=>send(s,'delivery.confirm',{invoiceId:id,deliveryCode:s.invoices.find(i=>i.id===id)?.deliveryCode,lines:[{qty:1},{qty:1}]}),/Invalid text/);
 s=send(s,'delivery.confirm',{invoiceId:id,deliveryCode:s.invoices.find(i=>i.id===id)?.deliveryCode,recipientName:'Ram',lines:[{qty:1},{qty:1}]});
 assert.equal(s.deliveryHistory.length,2);
 assert.deepEqual(new Set(s.deliveryHistory.map(x=>x.recipientName)),new Set(['Ram']));
 assert.equal(new Set(s.deliveryHistory.map(x=>x.deliveryOperationId)).size,1);
 assert.deepEqual(s.products.map(x=>x.stock),[9,9]);
 s=send(s,'delivery.confirm',{invoiceId:id,deliveryCode:s.invoices.find(i=>i.id===id)?.deliveryCode,recipientName:'Shyam',lines:[{qty:1},{qty:1}]},Date.parse('2026-11-01T10:30:00+05:30'));
 assert.equal(new Set(s.deliveryHistory.map(x=>x.deliveryOperationId)).size,2);
 assert.deepEqual(s.products.map(x=>x.stock),[8,8]);
});
