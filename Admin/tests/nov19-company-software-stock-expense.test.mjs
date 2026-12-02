import test from 'node:test';import assert from 'node:assert/strict';
import {executeCommand,balanceFor} from '../worker/business.js';
const owner={id:'owner',name:'Owner',role:'owner'};
const date=Date.parse('2026-11-19T10:00:00+05:30');
const call=(s,a,p,who=owner)=>executeCommand(s,a,p,who,date).data;
const blank=()=>({franchises:[{id:'fr1',name:'Franchise'}],profiles:{fr1:{franchiseName:'Franchise',address:'Shop',gst:'10ABCDE1234F1Z5',mobile:'9876543210'}},products:[],customers:[],invoices:[],payments:[],mrpBills:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:10000,bankOpening:10000});
test('physical and software stock are independent; points subtract software qty; orders add on creation',()=>{
 let s=blank();s=call(s,'product.add',{name:'Apple',sale:1000,mrp:1200,purchase:500,stock:7,softwareStock:10,pointType:'SP',pointValue:10});
 s=call(s,'product.add',{name:'Ball',sale:1000,mrp:1200,purchase:400,stock:8,softwareStock:10,pointType:'SP',pointValue:5});
 const [a,b]=s.products;s=call(s,'sale.create',{customerName:'Ram',mobile:'9876543211',items:[{productId:a.id,qty:2},{productId:b.id,qty:2}],cash:4000});
 const id=s.invoices[0].id;s=call(s,'points.mark',{invoiceId:id,pointId:'PT1',personName:'ABC',quantities:[{productId:a.id,qty:2},{productId:b.id,qty:1}]});
 assert.equal(s.products[0].softwareStock,8);assert.equal(s.products[1].softwareStock,9);
 assert.equal(s.products[0].stock,7);assert.equal(s.products[1].stock,8);
 assert.equal(s.invoices[0].items.find(x=>x.productId===b.id).pointUsedQty,1);
 s=call(s,'order.create',{companyName:'Co',companyMobile:'9876543211',items:[{productId:a.id,qty:5},{productId:b.id,qty:3}],payment:0});
 assert.equal(s.products[0].softwareStock,13);assert.equal(s.products[1].softwareStock,12);
 assert.throws(()=>call(s,'company.stock.set',{balance:100}),/retired/);
});
test('uninitialized old product can set software qty once including zero',()=>{
 let s=blank();s.products.push({id:'legacy',name:'Old',stock:5,sale:100,mrp:120,purchase:50,pointType:'None',pointValue:0,min:0});
 s=call(s,'product.update',{productId:'legacy',name:'Old',sale:100,mrp:120,purchase:50,min:0,softwareStock:0});assert.equal(s.products[0].softwareStock,0);assert.equal(s.products[0].softwareStockInitialized,true);
 assert.throws(()=>call(s,'product.update',{productId:'legacy',name:'Old',sale:100,mrp:120,purchase:50,min:0,softwareStock:2}),/already initialized/);
});
test('expense paid from Cash and returned to Bank adjusts separate balances once',()=>{
 let s=blank();s=call(s,'expense.add',{name:'Trip',reason:'Office transport',amount:1000,mode:'Cash'});
 assert.deepEqual(balanceFor(s),{cash:9000,bank:10000});assert.equal(s.expenses[0].status,'Pending');
 s=call(s,'expense.return',{expenseId:s.expenses[0].id,mode:'Bank'});
 assert.deepEqual(balanceFor(s),{cash:9000,bank:11000});assert.equal(s.expenses[0].status,'Returned');
 assert.throws(()=>call(s,'expense.return',{expenseId:s.expenses[0].id,mode:'Cash'}),/already been returned/);
});
test('stock adjustment acts on selected stock only and respects separate permissions',()=>{
 let s=blank();s=call(s,'product.add',{name:'Apple',sale:100,mrp:120,purchase:40,stock:5,softwareStock:12});const pid=s.products[0].id;
 const staff={id:'staff',name:'Staff',role:'manager',permissions:['stock.software.adjust']};
 s=call(s,'stock.adjust',{productId:pid,count:20,reason:'Count corrected',stockType:'software'},staff);
 assert.equal(s.products[0].softwareStock,20);assert.equal(s.products[0].stock,5);
 assert.throws(()=>call(s,'stock.adjust',{productId:pid,count:1,reason:'Physical count',stockType:'physical'},staff),/permission/i);
});
