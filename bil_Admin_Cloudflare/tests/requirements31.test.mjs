import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,balanceFor} from '../worker/business.js';
const actor={id:'owner',name:'Owner',role:'owner'};
const at=Date.parse('2026-10-31T10:30:00+05:30');
function fresh(){return {franchises:[{id:'fr1',name:'A'}],profiles:{fr1:{}},customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:1000,bankOpening:2000,quotations:[]};}
function op(s,action,payload,time=at){return executeCommand(s,action,payload,actor,time).data;}
function init(){let s=fresh();s=op(s,'product.add',{name:'Apple',sale:100,purchase:80,stock:20,pointType:'SP',pointValue:1});s=op(s,'product.add',{name:'Banana',sale:200,purchase:120,stock:30,pointType:'SP',pointValue:2});return s;}
function order(s,{qty=10,payment=0,mode='Bank'}={}){return op(s,'order.create',{companyName:'Example',companyMobile:'9876543210',items:[{productId:s.products[0].id,qty}],payment,mode});}
function sale(s){return op(s,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:s.products.map(p=>({productId:p.id,qty:2})),cash:0,online:0});}

test('receivers are mandatory per delivered product and each delivery records separate names, date and time',()=>{
 let s=sale(init());const inv=s.invoices[0],before=s.products.map(p=>p.stock);
 assert.throws(()=>op(s,'delivery.confirm',{invoiceId:inv.id,deliveryCode:s.invoices.find(i=>i.id===inv.id)?.deliveryCode,lines:[{qty:1,recipientName:''},{qty:1,recipientName:'Shyam'}]}),/Invalid text/);
 s=op(s,'delivery.confirm',{invoiceId:inv.id,deliveryCode:s.invoices.find(i=>i.id===inv.id)?.deliveryCode,lines:[{qty:1,recipientName:'Ram'},{qty:2,recipientName:'Shyam'}]});
 assert.equal(s.deliveryHistory.length,2);assert.deepEqual(new Set(s.deliveryHistory.map(x=>x.recipientName)),new Set(['Ram','Shyam']));
 assert.ok(s.deliveryHistory.every(x=>x.at&&x.date==='2026-10-31'));
 assert.equal(s.products[0].stock,before[0]-1);assert.equal(s.products[1].stock,before[1]-2);
});

test('company dues support no initial payment, partial Cash/Bank receipts, and refuse excess or insufficient balance',()=>{
 let s=order(init());const id=s.orders[0].id;
 assert.equal(s.orders[0].payment,0);
 s=op(s,'company.dues.receive',{orderId:id,mode:'Cash',amount:250,reference:'UPI'});
 s=op(s,'company.dues.receive',{orderId:id,mode:'Bank',amount:300,reference:'bank statement'});
 assert.equal(s.companyDuesPayments.length,2);
 assert.equal(balanceFor(s).cash,750);assert.equal(balanceFor(s).bank,1700);
 assert.throws(()=>op(s,'company.dues.receive',{orderId:id,mode:'Cash',amount:251}),/exceeds outstanding/);
 s=op(s,'company.dues.receive',{orderId:id,mode:'Bank',amount:250});
 assert.throws(()=>op(s,'company.dues.receive',{orderId:id,mode:'Bank',amount:1}),/exceeds outstanding/);
});

test('order edit prefilled payment can be corrected with explicit confirmation; all payments counted in dues',()=>{
 let s=order(init(),{payment:100});const id=s.orders[0].id,pid=s.products[0].id;
 assert.throws(()=>op(s,'order.edit',{orderId:id,items:[{productId:pid,qty:10}],payment:50,mode:'Bank'}),/Confirm supplier/);
 s=op(s,'order.edit',{orderId:id,items:[{productId:pid,qty:10}],payment:50,mode:'Bank',paymentCorrectionConfirmed:true});
 assert.equal(balanceFor(s).bank,1950);
 s=op(s,'company.dues.receive',{orderId:id,amount:100,mode:'Cash'});
 assert.throws(()=>op(s,'order.edit',{orderId:id,items:[{productId:pid,qty:1}],payment:50}),/below payments/);
 s=op(s,'order.edit',{orderId:id,items:[{productId:pid,qty:10}],payment:150,mode:'Bank'});
 assert.equal(balanceFor(s).bank,1850);
});

test('received leakage products can be edited and purchase cancelled, while stock and claims reconcile',()=>{
 let s=order(init());const id=s.orders[0].id,pid=s.products[0].id;
 s=op(s,'purchase.receive',{orderId:id,companyInvoice:'COM-44',lines:[{productId:pid,good:4,leak:4}]});
 const purchaseId=s.purchases[0].id;
 assert.equal(s.products[0].stock,24);assert.equal(s.leakage[0].qty,4);
 s=op(s,'purchase.edit',{purchaseId,companyInvoice:'COM-44',lines:[{productId:pid,good:3,leakage:5}]});
 assert.equal(s.products[0].stock,23);assert.equal(s.purchases[0].leakageQty,5);assert.equal(s.leakage.filter(x=>x.status!=='Void').length,1);
 s=op(s,'purchase.void',{purchaseId,mode:'Delete'});
 assert.equal(s.products[0].stock,20);assert.equal(s.leakage.filter(x=>x.status!=='Void').length,0);assert.equal(s.purchases[0].status,'Deleted');
});

test('leakage replacement is accounted when correcting purchase; stock cannot be reversed if already delivered',()=>{
 let s=order(init());const id=s.orders[0].id,pid=s.products[0].id;
 s=op(s,'purchase.receive',{orderId:id,companyInvoice:'COM-45',lines:[{productId:pid,good:4,leak:4}]});
 const purchaseId=s.purchases[0].id,claim=s.leakage[0];
 s=op(s,'leakage.replace',{lines:[{id:claim.id,qty:2}]});assert.equal(s.products[0].stock,26);
 s=op(s,'purchase.edit',{purchaseId,companyInvoice:'COM-45',lines:[{productId:pid,good:4,leakage:1}]});
 assert.equal(s.products[0].stock,25);assert.equal(s.leakage.find(c=>c.status!=='Void').replaced,1);
 s=op(s,'purchase.void',{purchaseId,mode:'Cancel'});assert.equal(s.products[0].stock,20);
});

test('cancel supplier order reconciles initial and later dues payments back to their original sources',()=>{
 let s=order(init(),{payment:100,mode:'Bank'});const id=s.orders[0].id;
 s=op(s,'company.dues.receive',{orderId:id,amount:200,mode:'Cash'});
 assert.deepEqual(balanceFor(s),{cash:800,bank:1900});
 assert.throws(()=>op(s,'order.void',{orderId:id,mode:'Cancel'}),/refund actually received/);
 s=op(s,'order.void',{orderId:id,mode:'Cancel',refundReceived:true});
 assert.deepEqual(balanceFor(s),{cash:1000,bank:2000});
 assert.equal(s.orderRefunds.length,2);
});
