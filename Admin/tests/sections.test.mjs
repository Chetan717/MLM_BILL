import test from 'node:test';import assert from 'node:assert/strict';
import {explodeWorkspace,assembleWorkspace,changedSections} from '../worker/sections.js';
test('shards 240 invoices into 3 bounded D1 rows and preserves exact data',()=>{
 const ws={invoices:Array.from({length:240},(_,i)=>({id:'INV-'+i,amount:i*1.25})),audit:[],cashOpening:0,profiles:{fr1:{franchiseName:'Test'}}};
 const parts=explodeWorkspace(ws);assert.equal(Object.keys(parts).filter(k=>k.startsWith('invoices:')).length,3);
 assert.deepEqual(assembleWorkspace(Object.entries(parts).map(([section_key,data])=>({section_key,data}))),ws);
 const updated={...ws,invoices:[...ws.invoices,{id:'INV-240',amount:50}]};
 const delta=changedSections(parts,explodeWorkspace(updated));assert.equal(delta.writes.length,1);assert.match(delta.writes[0].key,/invoices:000002/);
});
