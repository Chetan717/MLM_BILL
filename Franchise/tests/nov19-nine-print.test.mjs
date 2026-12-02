import test from 'node:test';import assert from 'node:assert/strict';
import {invoicePrintableDocument} from '../src/invoice-print.js';
const common={invoice:{id:'ORD-1',date:'2026-11-19',total:1000,paid:500},profile:{franchiseName:'Franchise'},customer:{name:'Vendor'},items:[{name:'Apple',qty:2,price:500,pointType:'SP',pointValue:10,delivered:0}],nonSaleDocument:true,documentType:'PURCHASE ORDER',printFormat:'A4 Detailed'};
test('quotation and purchase order invoice includes product-wise point column',()=>{
 const doc=invoicePrintableDocument(common);
 assert.match(doc,/>Points<\/th>/);assert.match(doc,/SP: 20/);
 assert.doesNotMatch(doc,/nth-child\(5\),.inv-table td:nth-child\(5\),.inv-table th:nth-child\(7\)/);
});
test('non-sale invoice includes Cash Bank and Dues payment summary',()=>{
 const doc=invoicePrintableDocument({...common,paymentBreakdown:{cash:200,bank:300,paid:500,dues:500}});
 assert.match(doc,/Cash Received/);assert.match(doc,/Bank Received/);assert.match(doc,/Dues/);
});
test('returned advance receipt shows RETURN watermark and normal receipt does not',()=>{
 const returned=invoicePrintableDocument({...common,documentType:'ADVANCE RETURN RECEIPT',watermark:'RETURN'});
 const normal=invoicePrintableDocument({...common,documentType:'ADVANCE RECEIPT'});
 assert.match(returned,/inv-void-watermark.*RETURN/);assert.doesNotMatch(normal,/inv-void-watermark.*RETURN/);
});
