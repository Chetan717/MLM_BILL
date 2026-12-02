import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {listExportData,listCsv,downloadListPdf} from '../src/list-exports.js';
const event=(id,at,date,qty=1)=>({id,invoiceId:'INV-'+id,at,date,pointId:'MEM-'+id,personName:'Asha',products:[{productName:'Apple',qty,amount:qty*100,points:qty*10}]});
const events=[event('nov','2026-11-30T18:29:59Z','2026-11-30'),event('year','2027-01-01T00:00:00+05:30','2026-12-31',2),event('dec','2026-11-30T18:30:00.100Z','2026-11-30',3),event('dec2','2026-12-01T00:00:00.200+05:30','2026-12-01',4)];
const db={pointUsageEvents:events,invoices:events.map(e=>({id:e.invoiceId,date:'2026-01-01',customerId:'c',items:[]})),customers:[{id:'c',name:'Rahul'}],products:[]};
const report=(filters={},data=db)=>listExportData('Approved Point List',data,filters);
const ids=r=>r.rows.map(x=>x[0]);
test('all dates includes different years and months, newest actual approval first including milliseconds',()=>{
 assert.deepEqual(ids(report()),['INV-year','INV-dec2','INV-dec','INV-nov']);
 assert.deepEqual(report().rows.map(r=>r.slice(1,3)),[['2027-01-01','00:00:00'],['2026-12-01','00:00:00'],['2026-12-01','00:00:00'],['2026-11-30','23:59:59']]);
 assert.deepEqual(report().totals,[['Entries',4],['Total Amount','INR 1,000'],['Total Point','100']]);
});
test('December filter includes UTC November approvals after IST midnight; inclusive end and clear',()=>{
 const r=report({from:'2026-12-01',to:'2026-12-01'});
 assert.deepEqual(ids(r),['INV-dec2','INV-dec']);
 assert.deepEqual(r.totals,[['Entries',2],['Total Amount','INR 700'],['Total Point','70']]);
 assert.deepEqual(ids(report({from:'2026-12-01'})),['INV-year','INV-dec2','INV-dec']);
 assert.deepEqual(ids(report({to:'2026-11-30'})),['INV-nov']);
 assert.deepEqual(ids(report({from:'',to:''})),ids(report()));
});
test('legacy per-item approval timestamp takes priority over invoice creation; unknown date kept only in All Dates',()=>{
 const item={pointUsed:true,productId:'p',qty:1,price:30,pointType:'SP',pointValue:2};
 const legacy={invoices:[{id:'old',date:'2024-01-01',items:[{...item,pointUsedAt:'2026-11-30T20:30:00Z'}]},{id:'unknown',date:'2025-01-01',items:[item]}]};
 const r=report({},legacy);
 assert.deepEqual(r.rows.map(x=>x.slice(0,3)),[['old','2026-12-01','02:00:00'],['unknown','Unknown','—']]);
 assert.deepEqual(ids(report({from:'2026-12-01',to:'2026-12-01'},legacy)),['old']);
 assert.deepEqual(ids(report({to:'2026-12-01'},legacy)),['old']);
});
test('date-only and zone-less historic approvals retain known dates, no false time',()=>{
 const rows=[event('day','','2026-12-01'),event('local','2026-12-01T10:30:00','')];
 const r=report({}, {pointUsageEvents:rows});
 assert.deepEqual(r.rows.map(x=>x.slice(0,3)),[['INV-local','2026-12-01','10:30:00'],['INV-day','2026-12-01','—']]);
});
test('no products column or product values in CSV; Approved Qty and product search remain',()=>{
 const r=report({search:'Apple',from:'2026-12-01',to:'2026-12-01'});
 assert.deepEqual(r.heads,['Invoice','Used Date','Used Time','Customer','Approved Qty','Amount','Points','Used ID','Used By']);
 assert.deepEqual(r.rows.map(x=>x[4]),['4','3']);
 assert.ok(r.rows.every(row=>row.length===r.heads.length));
 const csv=listCsv(r);assert.doesNotMatch(csv,/Products|Apple|INV-nov|INV-year/);assert.match(csv,/INV-dec2/);assert.match(csv,/Total Point,70/);
});
test('PDF drawing uses the same filtered report and excludes Products',()=>{
 const r=report({from:'2026-12-01',to:'2026-12-01'}),drawn=[];
 const ctx={fillText(v){drawn.push(String(v));},fillRect(){},measureText(v){return {width:String(v).length*4}}};
 const doc={body:{appendChild(){}},createElement(tag){return tag==='canvas'?{getContext:()=>ctx,toDataURL:()=> 'data:image/jpeg;base64,/9j/2Q=='}:{click(){},remove(){}}}};
 const saved={document:globalThis.document,setTimeout:globalThis.setTimeout};
 const timer=globalThis.setTimeout;globalThis.document=doc;globalThis.setTimeout=(fn)=>{fn();};
 try{downloadListPdf(r);}finally{if(saved.document===undefined)delete globalThis.document;else globalThis.document=saved.document;globalThis.setTimeout=timer;}
 assert.ok(drawn.includes('Approved Qty'));assert.ok(drawn.includes('INV-dec2'));assert.ok(drawn.includes('INV-dec'));assert.ok(drawn.includes('Total Point: 70'));
 assert.ok(!drawn.some(s=>/Products|Apple|INV-nov|INV-year/.test(s)));
});
test('no duplicates for replayed event, partial approvals stay separate',()=>{
 const a=event('one','2026-12-01T10:00:00Z','2026-12-01'),b={...event('two','2026-12-01T11:00:00Z','2026-12-01'),invoiceId:a.invoiceId};
 const r=report({}, {pointUsageEvents:[a,b,a]});
 assert.equal(r.rows.length,2);assert.deepEqual(r.rows.map(x=>x[7]),['MEM-two','MEM-one']);
});
test('UI starts with empty dates, clears both on All Dates and shares report with exports and totals',()=>{
 const src=readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
 assert.match(src,/\[dateFrom, setDateFrom\] = useState\(''\)/);assert.match(src,/\[dateTo, setDateTo\] = useState\(''\)/);
 assert.match(src,/setPage\(p\); setFilter\(''\); setDateFrom\(''\); setDateTo\(''\)/);
 assert.match(src,/setDateFrom\(''\); setDateTo\(''\); \}\}>All Dates/);
 assert.match(src,/table\(approved.heads,approved.rows,approved\)/);assert.match(src,/totals\(approved.totals/);
 assert.match(src,/downloadListCsv\(exportReport\(\)\)/);assert.match(src,/downloadListPdf\(exportReport\(\)\)/);
});
