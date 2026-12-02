import {test} from 'node:test';import assert from 'node:assert/strict';
import {recordPrintableDocument,recordPrintFormat} from '../src/record-print.js';
test('quotation respects 80mm preset and escaped content',()=>{
 const html=recordPrintableDocument({type:'Quotation',title:'Quote INV-2',reference:'Q-2',date:'2026-11-02',contact:'A&B',mobile:'9999999999',lines:[{label:'Item <one>',detail:'2 pcs'}]}, {printing:{quotationFormat:'80mm',showMobile:false},profile:{franchiseName:'Test Store'}});
 assert.match(html,/data-print-paper="80mm"/);assert.match(html,/width:72mm/);assert.match(html,/Item &lt;one&gt;/);assert.match(html,/A&amp;B/);assert.doesNotMatch(html,/9999999999/);
});
test('purchase has A4 format and no App navigation',()=>{
 const html=recordPrintableDocument({type:'Purchase Order',title:'PO 1',reference:'PO-1',contact:'Company',fields:[['Qty','5']]},{printing:{purchaseFormat:'A4'}});
 assert.match(html,/@page\{size:A4 portrait/);assert.match(html,/PO-1/);assert.doesNotMatch(html,/Cloudflare D1|Sign Out|Dashboard/);
});
