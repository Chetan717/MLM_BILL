import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCommand,balanceFor,reportSnapshot} from '../worker/business.js';
const when=Date.parse('2026-11-08T12:00:00+05:30');
const owner={id:'u1',name:'Owner',role:'owner'},manager={id:'u2',name:'Manager',role:'manager'},cashier={id:'u3',name:'Cashier',role:'cashier'};
const empty=()=>({customers:[],products:[],invoices:[],payments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],staff:[],audit:[],cashOpening:500,bankOpening:100,manualEntries:[],quotations:[],profiles:{fr1:{franchiseName:'Store'}}});
const cmd=(s,act,p,who=owner)=>executeCommand(s,act,p,who,when).data;
const set=()=>{let s=empty();s=cmd(s,'product.add',{name:'A',sale:100,purchase:50,stock:10});s=cmd(s,'product.add',{name:'B',sale:100,purchase:50,stock:10});s=cmd(s,'product.add',{name:'C',sale:100,purchase:50,stock:5});s=cmd(s,'product.add',{name:'Zero',sale:100,purchase:50,stock:0});s=cmd(s,'customer.add',{name:'Ram',mobile:'9876543210',address:'Bihar'});return s;};
test('physical stock check captures short, extra, match; zero counted; no stock adjustment',()=>{
 const s=set(),before=s.products.map(p=>p.stock),balances=balanceFor(s);
 const result=executeCommand(s,'stock.check',{lines:s.products.filter(p=>p.stock>0).map((p,i)=>({productId:p.id,softwareQty:p.stock,physicalQty:[8,12,5][i]}))},owner,when);
 const ch=result.data.stockChecks[0];assert.equal(ch.id,'SC-0001');assert.deepEqual(ch.summary,{totalChecked:3,matched:1,shortProducts:1,extraProducts:1,totalShortPcs:2,totalExtraPcs:2});assert.deepEqual(result.data.products.map(p=>p.stock),before);assert.deepEqual(balanceFor(result.data),balances);assert.equal(result.data.audit[0].action,'stock.check');
});
test('zero physically counted allowed but missing count rejected',()=>{
 const s=set(),rows=s.products.filter(p=>p.stock>0).map(p=>({productId:p.id,softwareQty:p.stock,physicalQty:0}));
 assert.equal(cmd(s,'stock.check',{lines:rows}).stockChecks[0].summary.totalShortPcs,25);
 assert.throws(()=>cmd(s,'stock.check',{lines:rows.map((x,i)=>i?x:{...x,physicalQty:''})}),/Invalid numeric|whole|quantity is required/);
});
test('changed book stock or another new stock product requires recount; tenant-scope data only',()=>{
 const s=set(),rows=s.products.filter(p=>p.stock>0).map(p=>({productId:p.id,softwareQty:p.stock,physicalQty:p.stock}));
 s.products[0].stock=9;assert.throws(()=>cmd(s,'stock.check',{lines:rows}),/Stock changed/);
 assert.throws(()=>cmd(s,'stock.check',{lines:rows.slice(1)}),/Stock list has changed/);
 const rows2=s.products.filter(p=>p.stock>0).map(p=>({productId:p.id,softwareQty:p.stock,physicalQty:p.stock}));
 assert.throws(()=>cmd(s,'stock.check',{lines:rows2},cashier),/permission/);
 assert.ok(cmd(s,'stock.check',{lines:rows2},manager).stockChecks[0].id);
});
test('bank sale, advance and dues save only once and reject duplicate UTR',()=>{
 let s=set();const c=s.customers[0],p=s.products[0];
 s=cmd(s,'advance.receive',{customerId:c.id,amount:50,mode:'Bank',utr:'UTRNEW08001'});
 s=cmd(s,'sale.create',{customerName:c.name,mobile:c.mobile,items:[{productId:p.id,qty:2}],online:100,utr:'UTRNEW08002',paymentMode:'New Payment'});
 const id=s.invoices[0].id;
 s=cmd(s,'dues.receive',{invoiceId:id,online:50,utr:'UTRNEW08003'});
 assert.equal(balanceFor(s).bank,300);assert.equal(reportSnapshot(s).totalPaymentReceived,200);
 assert.throws(()=>cmd(s,'dues.receive',{invoiceId:id,online:30,utr:'UTRNEW08003'}),/UTR Already Used/);
 assert.equal(s.payments.length,2);
});
test('Advance-only rejects hidden stale new bank payment, mode rules are server-enforced',()=>{
 let s=set();let c=s.customers[0],p=s.products[0];s=cmd(s,'advance.receive',{customerId:c.id,amount:150,mode:'Cash'});
 const adv=s.advanceReceipts[0].id;
 const payment={customerName:c.name,mobile:c.mobile,items:[{productId:p.id,qty:1}],advances:[{receiptId:adv,amount:80}]};
 assert.throws(()=>cmd(s,'sale.create',{...payment,paymentMode:'Advance Payment',online:20,utr:'UTRNEW08004'}),/Advance-only/);
 assert.throws(()=>cmd(s,'sale.create',{...payment,paymentMode:'New Payment'}),/cannot allocate/);
 s=cmd(s,'sale.create',{...payment,paymentMode:'Advance Payment'});
 assert.equal(balanceFor(s).cash,650);assert.equal(reportSnapshot(s).totalPaymentReceived,150);
});
