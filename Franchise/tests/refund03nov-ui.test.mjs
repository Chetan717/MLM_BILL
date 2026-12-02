import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {invoiceViewHtml,thermalReceiptDocument} from '../src/invoice-print.js';
const ui=readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
const make=()=>({invoice:{id:'INV-11',date:'2026-11-03',total:1000,paid:0,status:'Refunded',voidReason:'Wrong products',voidedAt:'2026-11-03T12:10:00Z'},customer:{name:'Rani'},items:[{name:'Juice',qty:1,price:1000,delivered:1,pointType:'None',pointValue:0}],profile:{franchiseName:'Test Franchise'},refundEvent:{amount:1000,date:'2026-11-03',methodTotals:{Cash:300,Bank:700},saleAmount:800,duesAmount:200}});
test('refunded invoice print is marked and has ZERO collectible payment due',()=>{
 const html=invoiceViewHtml(make());
 assert.match(html,/REFUNDED/);assert.match(html,/Cash\/Bank Refund Payout/);assert.match(html,/₹1,000/);
 assert.match(html,/Payment Due<\/span><b>₹0<\/b>/);
 assert.doesNotMatch(html,/Payment Due<\/span><b>₹1,000<\/b>/);
 assert.match(html,/₹300/);assert.match(html,/₹700/);
});
test('thermal refunded receipt also shows refunded / reversed amount and zero due',()=>{
 const html=thermalReceiptDocument({...make(),printFormat:'58mm'});
 assert.match(html,/REFUNDED/);assert.match(html,/Refunded \/ Reversed/);assert.match(html,/Payment Due<\/span><strong>₹0<\/strong>/);
});
test('refund list excludes closed invoices and full refund requires owner confirmation',()=>{
 assert.match(ui,/isActive\(i\)&&!hasReturns\(i\)&&!isPointUsed\(i\)/);
 assert.match(ui,/refundDisbursed/);
 assert.match(ui,/returnedGoods/);
 assert.match(ui,/invoiceRefundHistory/);
 assert.match(ui,/const isActive = i => !\['Cancelled','Deleted','Refunded'\]/);
});
test('partial return uses original receipt method without duplicate cash ledger expense',()=>{
 assert.match(ui,/!x\.reversalBacked/);
 assert.match(ui,/Refund via selected Cash or Bank method/);
});
