import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker/index.js';
import {randomUUID} from 'node:crypto';
const migrationFiles=['0001_init.sql','0002_secure_transactions.sql','0003_workspace_sections.sql','0004_global_utr_registry.sql','0005_staff_granular_permissions.sql','0006_invoice_share_links.sql','0007_mobile_login.sql'];
function env(){
 const sqlite=new DatabaseSync(':memory:');for(const file of migrationFiles)sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const prepare=sql=>({sql,args:[],bind(...a){this.args=a;return this},async first(){return sqlite.prepare(this.sql).get(...this.args)||null},async all(){return {results:sqlite.prepare(this.sql).all(...this.args)}},async run(){const out=sqlite.prepare(this.sql).run(...this.args);return {meta:{changes:out.changes},results:[]}}});
 const DB={prepare,async batch(stmts){sqlite.exec('BEGIN IMMEDIATE');try{for(const s of stmts)await s.run();sqlite.exec('COMMIT')}catch(err){sqlite.exec('ROLLBACK');throw err}},raw:sqlite};
 return {DB,BOOTSTRAP_TOKEN:'secretforlocaltests',ASSETS:{fetch:async()=>new Response('static')}};
}
async function call(e,path,body,session='',extra={}){
 const headers={origin:'https://example.test',...(session?{cookie:session}:{}),...extra};
 const res=await worker.fetch(new Request('https://example.test'+path,{method:body===undefined?'GET':'POST',headers:{...headers,...(body===undefined?{}:{'content-type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}),e);
 return {status:res.status,value:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};
}
const pw='LongPasswordForMobileLogin123!';
async function bootstrap(e){const r=await call(e,'/api/bootstrap',{name:'Admin',email:'admin@example.test',password:pw},'',{'x-bootstrap-token':e.BOOTSTRAP_TOKEN});assert.equal(r.status,201);const login=await call(e,'/api/login',{email:'admin@example.test',password:pw});assert.equal(login.status,200);return login.cookie;}
async function owner(e,session,mobile='9876543210'){
 const licenseUntil=new Date(Date.now()+86400000*365).toISOString().slice(0,10);
 return call(e,'/api/admin/accounts',{name:'ABC',franchiseName:'ABC Franchise',ownerName:'Owner',mobile,password:pw,licenseUntil},session);
}
test('mobile account create/login; duplicate and invalid mobiles blocked; no email login for owner',async()=>{
 const e=env(),admin=await bootstrap(e);let r=await owner(e,admin);assert.equal(r.status,201,JSON.stringify(r.value));
 for(const mobile of ['1234567890','987654321','987654321a','+919876543210',' 9876543210']){r=await owner(e,admin,mobile);assert.equal(r.status,400,mobile)}
 r=await owner(e,admin,'9876543210');assert.equal(r.status,409);
 r=await call(e,'/api/login',{mobile:'9876543210',password:pw});assert.equal(r.status,200,JSON.stringify(r.value));assert.ok(r.cookie);
 const who=await call(e,'/api/me',undefined,r.cookie);assert.equal(who.value.mobile,'9876543210');assert.equal(who.value.email,undefined);
 const legacyEmail=e.DB.raw.prepare('SELECT email FROM users WHERE mobile=?').get('9876543210').email;
 assert.match(legacyEmail,/@login\.invalid$/);
 assert.equal((await call(e,'/api/login',{email:legacyEmail,password:pw})).status,401);
});
test('Existing owner mobile can be set by admin without resetting password; sessions revoked',async()=>{
 const e=env(),admin=await bootstrap(e),newAccount=await owner(e,admin);assert.equal(newAccount.status,201);
 const oldSession=await call(e,'/api/login',{mobile:'9876543210',password:pw});assert.equal(oldSession.status,200);
 const result=await call(e,`/api/admin/accounts/${newAccount.value.tenantId}/mobile`,{mobile:'9123456789'},admin);assert.equal(result.status,200,JSON.stringify(result.value));
 assert.equal((await call(e,'/api/me',undefined,oldSession.cookie)).status,401);
 assert.equal((await call(e,'/api/login',{mobile:'9876543210',password:pw})).status,401);
 assert.equal((await call(e,'/api/login',{mobile:'9123456789',password:pw})).status,200);
 assert.equal((await call(e,`/api/admin/accounts/${newAccount.value.tenantId}/mobile`,{mobile:'1111111111'},admin)).status,400);
});
test('staff mobile login + cross-tenant duplicate blocked',async()=>{
 const e=env(),admin=await bootstrap(e),r=await owner(e,admin);assert.equal(r.status,201);
 const ownerLogin=await call(e,'/api/login',{mobile:'9876543210',password:pw});assert.equal(ownerLogin.status,200);
 const payload={revision:0,operationId:randomUUID(),action:'staff.create',payload:{name:'Cashier',mobile:'9876543201',password:pw,role:'cashier',permissions:['view.sale']}};
 const result=await call(e,'/api/command',payload,ownerLogin.cookie);assert.equal(result.status,200,JSON.stringify(result.value));
 const staffLogin=await call(e,'/api/login',{mobile:'9876543201',password:pw});assert.equal(staffLogin.status,200);
 const change=await call(e,'/api/command',{revision:1,operationId:randomUUID(),action:'staff.mobile',payload:{staffId:result.value.result.staffId,mobile:'9876543211'}},ownerLogin.cookie);
 assert.equal(change.status,200,JSON.stringify(change.value));
 assert.equal((await call(e,'/api/me',undefined,staffLogin.cookie)).status,401);
 assert.equal((await call(e,'/api/login',{mobile:'9876543211',password:pw})).status,200);

 const duplicate=await call(e,'/api/admin/accounts',{name:'XYZ',franchiseName:'XYZ',ownerName:'XYZ',mobile:'9876543211',password:pw,licenseUntil:new Date(Date.now()+86400000*365).toISOString().slice(0,10)},admin);assert.equal(duplicate.status,409);
});
