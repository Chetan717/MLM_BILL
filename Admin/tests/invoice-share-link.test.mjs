import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import worker from '../worker/index.js';
import {explodeWorkspace} from '../worker/sections.js';
import {projectPublicInvoice,validInvoiceToken,PUBLIC_INVOICE_TTL_MS} from '../worker/invoice-share.js';
const hash=s=>createHash('sha256').update(s).digest('hex');
const today='2026-11-12';
const sample=(client='Rahul',sensitive='DONT_LEAK')=>({
 invoices:[{id:'INV-1',customerId:'c1',date:today,createdAt:today+'T12:30:00+05:30',total:1500,paid:1200,status:'Active',
   items:[{productId:'p1',qty:2,price:600,delivered:1,pointType:'SP',pointValue:30},{productId:'p2',qty:1,price:300,delivered:1,pointType:'BV',pointValue:10}]}],
 customers:[{id:'c1',name:client,mobile:'9876543210',address:'Patna, Bihar'},{id:'private',name:sensitive,mobile:'7654321234'}],
 products:[{id:'p1',name:'Herbal Juice',sale:600},{id:'p2',name:'Face Wash',sale:300}],
 payments:[{id:'pay1',invoiceId:'INV-1',type:'sale',amount:1200,mode:'Bank',utr:'PRIVATEUTR12345',date:today}],
 deliveryHistory:[{invoiceId:'INV-1',productId:'p1',qty:1,recipientName:'Ram',at:today+'T12:35:00+05:30',deliveryOperationId:'d1'}],
 profiles:{fr1:{franchiseName:'Adhishree',ownerName:'A.K.',mobile:'9999999999',address:'Store Address',gst:'GSTTEST123',logo:'/api/files/private-logo'}},
 franchises:[{id:'fr1',name:'Adhishree'}],settings:{},advanceAllocations:[],invoiceRefundHistory:[],audit:[{note:sensitive}],staff:[{secret:sensitive}]
});
function setup(){
 const sqlite=new DatabaseSync(':memory:');
 for(const f of ['0001_init.sql','0002_secure_transactions.sql','0003_workspace_sections.sql','0004_global_utr_registry.sql','0005_staff_granular_permissions.sql','0006_invoice_share_links.sql']){
   sqlite.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 }
 const insertTenant=(tenant,name)=>{
  sqlite.prepare("INSERT INTO tenants(id,name,franchise_name,status,license_until) VALUES(?,?,?,'active','2030-01-01')").run(tenant,name,name);
  sqlite.prepare("INSERT INTO workspaces(tenant_id,revision,data) VALUES(?,0,'{}')").run(tenant);
  const pieces=explodeWorkspace(sample(name, 'DONT_LEAK'));
  for(const [key,value] of Object.entries(pieces))sqlite.prepare('INSERT INTO workspace_sections(tenant_id,section_key,data) VALUES(?,?,?)').run(tenant,key,value);
 };
 insertTenant('tenant1','Rahul');insertTenant('tenant2','OTHER_TENANT');
 sqlite.prepare('INSERT INTO users(id,tenant_id,name,email,salt,password_hash,role) VALUES(?,?,?,?,?,?,?)')
  .run('owner1','tenant1','Owner','owner@test.com','salt','fake','owner');
 sqlite.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(hash('sessionsecret'),'owner1',Date.now()+60000);
 const db={prepare(sql){return {bind(...args){const statement=sqlite.prepare(sql);return {
   first:async()=>statement.get(...args),all:async()=>({results:statement.all(...args)}),
   run:async()=>({meta:{changes:statement.run(...args).changes}})
 }}}},async batch(statements){return Promise.all(statements.map(x=>x.run()))}};
 const env={DB:db,ASSETS:{fetch:async()=>new Response('SPA')}};
 return {sqlite,env};
}
const makeReq=(route,options={})=>new Request('https://mlm-saas-franchise.example'+route,options);
const getPublic=(env,token)=>worker.fetch(makeReq('/api/public/invoice/'+token),env);
test('Secure invoice token validation and expiration duration',()=>{
 assert.equal(validInvoiceToken('a'.repeat(43)),true);assert.equal(validInvoiceToken('INV-1'),false);
 assert.equal(PUBLIC_INVOICE_TTL_MS,2592000000);
});
test('Public projection never exposes other customers, staff or bank UTR',()=>{
 const projection=projectPublicInvoice(sample(),'INV-1');
 assert.equal(projection.items[0].name,'Herbal Juice');assert.equal(projection.items[0].delivered,1);
 assert.equal(projection.profile.franchiseName,'Adhishree');assert.equal(projection.profile.logo,'');
 assert.equal(projection.invoicePayments[0].amount,1200);
 const text=JSON.stringify(projection);assert.doesNotMatch(text,/PRIVATEUTR12345|DONT_LEAK|7654321234|private-logo/);
 assert.equal(projectPublicInvoice(sample(),'INV-INVALID'),null);
});
test('Authentication required to create; authenticated owner gets unique 256-bit link; guest sees just its invoice',async()=>{
 const {env,sqlite}=setup();
 const request=(cookie)=>makeReq('/api/invoice-shares',{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie:'mlm_session=sessionsecret'}:{})},body:JSON.stringify({invoiceId:'INV-1'})});
 assert.equal((await worker.fetch(request(false),env)).status,401);
 assert.equal((await worker.fetch(makeReq('/api/invoice-shares',{method:'POST',headers:{cookie:'mlm_session=sessionsecret','content-type':'application/json'},body:JSON.stringify({invoiceId:'INV-OTHER'})}),env)).status,404);
 const resp=await worker.fetch(request(true),env);assert.equal(resp.status,201);
 const created=await resp.json();assert.equal(validInvoiceToken(created.token),true);
 const row=sqlite.prepare('SELECT * FROM invoice_share_links WHERE tenant_id=?').get('tenant1');
 assert.equal(row.token_hash,hash(created.token));assert.notEqual(row.token_hash,created.token);
 const guest=await getPublic(env,created.token);assert.equal(guest.status,200);
 const data=await guest.json();assert.equal(data.invoice.customer.name,'Rahul');
 assert.equal(data.invoice.invoice.id,'INV-1');
 assert.equal(data.invoice.items[1].name,'Face Wash');
 assert.equal(data.invoice.items[0].delivered,1);
 assert.doesNotMatch(JSON.stringify(data),/OTHER_TENANT|PRIVATEUTR12345|DONT_LEAK/);
 assert.equal(guest.headers.get('cache-control'),'no-store');
 assert.equal((await getPublic(env,'z'.repeat(43))).status,404);
 const revoked=await worker.fetch(makeReq('/api/invoice-shares/revoke',{method:'POST',headers:{cookie:'mlm_session=sessionsecret','content-type':'application/json'},body:JSON.stringify({token:created.token})}),env);
 assert.equal(revoked.status,200);
 assert.equal((await revoked.json()).revoked,true);
 assert.equal((await getPublic(env,created.token)).status,410);
});
test('Expired, revoked, and suspended invoice links are rejected and cannot reveal customer information',async()=>{
 const {env,sqlite}=setup();const token='r'.repeat(43);
 const insert=()=>sqlite.prepare('INSERT INTO invoice_share_links(token_hash,tenant_id,invoice_id,created_by,expires_at) VALUES(?,?,?,?,?)').run(hash(token),'tenant1','INV-1','owner1',Date.now()+60000);
 insert();
 sqlite.prepare('UPDATE invoice_share_links SET expires_at=? WHERE token_hash=?').run(Date.now()-1,hash(token));
 assert.equal((await getPublic(env,token)).status,410);
 sqlite.prepare('UPDATE invoice_share_links SET expires_at=?,revoked_at=CURRENT_TIMESTAMP WHERE token_hash=?').run(Date.now()+60000,hash(token));
 assert.equal((await getPublic(env,token)).status,410);
 sqlite.prepare('UPDATE invoice_share_links SET revoked_at=NULL WHERE token_hash=?').run(hash(token));
 sqlite.prepare("UPDATE tenants SET status='suspended' WHERE id='tenant1'").run();
 assert.equal((await getPublic(env,token)).status,403);
});
