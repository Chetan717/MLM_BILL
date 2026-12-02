import {test} from 'node:test';
import assert from 'node:assert/strict';
import {invoicePrintableDocument,thermalReceiptDocument} from '../src/invoice-print.js';
const input={invoice:{id:'INV-1',date:'2026-11-02',total:1500,paid:1000,items:[]},customer:{name:'Rahul & Sons',mobile:'9876543210'},profile:{franchiseName:'Demo & Shop',address:'Patna',gst:'GSTIN-123',mobile:'01234'},items:[{name:'Herbal <Juice>',qty:2,price:750,pointType:'SP',pointValue:2,delivered:0}]};
test('58mm receipt prints invoice data only and escapes user-supplied strings',()=>{
 const doc=thermalReceiptDocument({...input,printFormat:'58mm',printSettings:{showGST:true,receiptFooter:'Thank you'}});
 assert.match(doc,/data-paper=\"58mm\"/);assert.match(doc,/@page\{size:auto/);assert.match(doc,/width:48mm/);assert.match(doc,/Herbal &lt;Juice&gt;/);assert.match(doc,/Rahul &amp; Sons/);assert.match(doc,/₹1,500/);
 assert.doesNotMatch(doc,/Sign Out|Cloudflare D1|Franchise Portal|Dashboard/);
});
test('80mm receipt has correct width and A4 remains available',()=>{
 const thermal=invoicePrintableDocument({...input,printSettings:{saleFormat:'80mm'}});
 assert.match(thermal,/data-paper=\"80mm\"/);assert.match(thermal,/width:72mm/);
 const a4=invoicePrintableDocument({...input,printSettings:{saleFormat:'A4'}});
 assert.match(a4,/@page\{size:A4 portrait/);assert.match(a4,/SALES INVOICE/);
});
test('print visibility settings hide optional GST and logo without changing totals',()=>{
 const a4=invoicePrintableDocument({...input,printSettings:{saleFormat:'A4',showGST:false,showMobile:false,showPoints:false,showFooter:false}});
 assert.doesNotMatch(a4,/GSTIN-123/);assert.match(a4,/₹1,500/);assert.match(a4,/\.inv-footer\{display:none!important\}/);
});
