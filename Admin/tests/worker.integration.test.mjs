import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';
import handler from '../worker/index.js';
const migrations=['0001_init.sql','0002_secure_transactions.sql','0003_workspace_sections.sql','0004_global_utr_registry.sql','0005_staff_granular_permissions.sql','0006_invoice_share_links.sql','0007_mobile_login.sql'];
const makeDB=()=>{
 const db=new DatabaseSync(':memory:');
 for(const m of migrations)db.exec(readFileSync(new URL('../migrations/'+m,import.meta.url),'utf8'));
 function statement(sql){return {sql,args:[],bind(...args){this.args=args;return this},async first(){return db.prepare(this.sql).get(...this.args)??null},async all(){return {results:db.prepare(this.sql).all(...this.args)}},async run(){const r=db.prepare(this.sql).run(...this.args);return {meta:{changes:r.changes},results:[]}}}}
 return {prepare:sql=>statement(sql),async batch(stmts){db.exec('BEGIN IMMEDIATE');try{let out=[];for(const s of stmts)out.push(await s.run());db.exec('COMMIT');return out}catch(err){db.exec('ROLLBACK');throw err}},raw:db};
};
function makeEnv(){const DB=makeDB();const map=new Map();return {DB,BOOTSTRAP_TOKEN:'ULTRA_SUPER_SECRET_SETUP_TOKEN_123',ASSETS:{fetch:async()=>new Response('static')},FILES:{async put(k,buffer,meta){map.set(k,{buffer,meta})},async get(k){const item=map.get(k);return item?{body:new Blob([item.buffer]).stream(),httpMetadata:item.meta.httpMetadata}:null}},map}}
async function call(env,path,{method='GET',cookie='',body,headers={}}={}){
 const url='https://saas.test'+path;const h={'origin':'https://saas.test',...headers};if(cookie)h.cookie=cookie;if(body!==undefined&&!(body instanceof ArrayBuffer))h['content-type']='application/json';
 const request=new Request(url,{method,headers:h,body:body===undefined?undefined:body instanceof ArrayBuffer?body:JSON.stringify(body)});
 const res=await handler.fetch(request,env);let data;try{data=await res.clone().json()}catch{data=await res.text()}return {res,data,cookie:res.headers.get('set-cookie')?.split(';')[0]};
}
const password='CorrectHorseBattery-SaaS-2026';
const adminEmail='admin@company.test';
async function boot(env){let r=await call(env,'/api/bootstrap',{method:'POST',headers:{'x-bootstrap-token':env.BOOTSTRAP_TOKEN},body:{name:'Super Admin',email:adminEmail,password}});assert.equal(r.res.status,201,JSON.stringify(r.data));
 r=await call(env,'/api/login',{method:'POST',body:{email:adminEmail,password}});assert.equal(r.res.status,200);return r.cookie;}
async function tenant(env,adminCookie,mobile='9876500001'){
 const until=new Date(Date.now()+365*24*3600_000).toISOString().slice(0,10);
 let r=await call(env,'/api/admin/accounts',{method:'POST',cookie:adminCookie,body:{name:'Demo Company',franchiseName:'Patna',ownerName:'Owner',mobile,password,plan:'Annual',licenseUntil:until}});
 assert.equal(r.res.status,201,JSON.stringify(r.data));const tenantId=r.data.tenantId;
 r=await call(env,'/api/login',{method:'POST',body:{mobile,password}});assert.equal(r.res.status,200,JSON.stringify(r.data));return {tenantId,cookie:r.cookie,mobile};
}
async function cmd(env,cookie,revision,action,payload){return await call(env,'/api/command',{method:'POST',cookie,body:{revision,operationId:crypto.randomUUID(),action,payload}})}
test('Cloudflare Worker authorization, tenant isolation, ledger writes and CAS are server enforced',async()=>{
 const env=makeEnv();assert.equal((await call(env,'/api/workspace')).res.status,401);
 const admin=await boot(env);const one=await tenant(env,admin);
 const two=await tenant(env,admin,'9876500002');
 let r=await call(env,'/api/workspace',{cookie:one.cookie});assert.equal(r.data.revision,0);assert.equal(r.data.data.invoices.length,0);
 r=await cmd(env,one.cookie,0,'product.add',{name:'Juice',sale:600,purchase:300,stock:10,min:2,pointType:'SP',pointValue:25});assert.equal(r.res.status,200,JSON.stringify(r.data));const product=r.data.data.products[0].id;
 let rev=r.data.revision;
 r=await cmd(env,one.cookie,rev,'sale.create',{customerName:'Rahul',mobile:'9876543210',items:[{productId:product,qty:2}],cash:500,online:300,utr:'UTR000999'});assert.equal(r.res.status,200,JSON.stringify(r.data));
 assert.equal(r.data.data.products[0].stock,10);assert.equal(r.data.data.invoices[0].paid,800);const invoiceId=r.data.result.invoiceId, initialDeliveryGrant=r.data.result.initialDeliveryGrant;rev=r.data.revision;
 r=await cmd(env,one.cookie,rev,'dues.receive',{invoiceId,cash:0,online:100,utr:'utr000999'});assert.equal(r.res.status,409);assert.match(r.data.error,/UTR/);
 r=await cmd(env,one.cookie,rev,'delivery.confirm',{invoiceId,lines:[1],recipientName:'Customer',proofConfirmed:true,initialDeliveryGrant});assert.equal(r.res.status,200);assert.equal(r.data.data.products[0].stock,9);
 r=await cmd(env,one.cookie,0,'product.add',{name:'Stale',sale:1,stock:1});assert.equal(r.res.status,409);
 r=await call(env,'/api/workspace',{cookie:two.cookie});assert.equal(r.data.data.products.length,0);assert.equal(r.data.data.invoices.length,0);
 r=await call(env,'/api/admin/accounts',{cookie:one.cookie});assert.equal(r.res.status,403);
 // check no stale op inserted by trigger
 const entries=env.DB.raw.prepare('SELECT COUNT(*) as n FROM operation_log WHERE tenant_id=?').get(one.tenantId).n;assert.equal(entries,3);
});
test('staff sign-ins use isolated permissions and suspended license revokes access',async()=>{
 const env=makeEnv(),admin=await boot(env),one=await tenant(env,admin);
 let r=await cmd(env,one.cookie,0,'staff.create',{name:'Cashier',mobile:'9876500011',password:'VerySecureStaffPass123',role:'cashier'});assert.equal(r.res.status,200,JSON.stringify(r.data));
 const staff=await call(env,'/api/login',{method:'POST',body:{mobile:'9876500011',password:'VerySecureStaffPass123'}});assert.equal(staff.res.status,200);
 r=await call(env,'/api/me',{cookie:staff.cookie});assert.equal(r.data.role,'cashier');
 r=await cmd(env,staff.cookie,1,'stock.adjust',{productId:'fake',count:1,reason:'test'});assert.equal(r.res.status,403);
 r=await call(env,`/api/admin/accounts/${one.tenantId}/status`,{method:'POST',cookie:admin,body:{status:'suspended'}});assert.equal(r.res.status,200);
 r=await call(env,'/api/workspace',{cookie:one.cookie});assert.equal(r.res.status,403);
 r=await call(env,'/api/workspace',{cookie:staff.cookie});assert.equal(r.res.status,403);
});
test('R2 uploads are private to the authenticated tenant',async()=>{
 const env=makeEnv(),admin=await boot(env),one=await tenant(env,admin),two=await tenant(env,admin,'9876500003');
 const png=new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
 let r=await call(env,'/api/files',{method:'POST',cookie:one.cookie,body:png.buffer,headers:{'content-type':'image/png','x-file-purpose':'logo'}});
 assert.equal(r.res.status,201,JSON.stringify(r.data));const path=r.data.url;
 r=await call(env,path,{cookie:one.cookie});assert.equal(r.res.status,200);
 r=await call(env,path,{cookie:two.cookie});assert.equal(r.res.status,404);
});
test('admin can reset owner credentials and previous sessions are revoked',async()=>{
 const env=makeEnv(),admin=await boot(env),one=await tenant(env,admin);
 const next='FreshLongResetPassword_1234';
 let r=await call(env,`/api/admin/accounts/${one.tenantId}/password`,{method:'POST',cookie:admin,body:{password:next}});assert.equal(r.res.status,200,JSON.stringify(r.data));
 r=await call(env,'/api/workspace',{cookie:one.cookie});assert.equal(r.res.status,401);
 r=await call(env,'/api/login',{method:'POST',body:{mobile:one.mobile,password:next}});assert.equal(r.res.status,200);assert.ok(r.cookie);
});

test('legacy 210000-round Super Admin can sign in and is automatically upgraded to 100000-round versioned hash', async()=>{
 const {pbkdf2Sync,randomBytes,randomUUID}=await import('node:crypto');
 const env=makeEnv();
 const legacyPassword='OneTimeLegacyAdminPassword_2026';
 const salt=randomBytes(16).toString('base64');
 const digest=pbkdf2Sync(legacyPassword,Buffer.from(salt,'base64'),210000,32,'sha256').toString('hex');
 env.DB.raw.prepare('INSERT INTO users(id,tenant_id,name,email,salt,password_hash,role,active) VALUES(?,?,?,?,?,?,?,?)')
 .run(randomUUID(),null,'Super Admin','legacy@example.test',salt,digest,'superadmin',1);
 let response=await call(env,'/api/login',{method:'POST',body:{email:'legacy@example.test',password:legacyPassword}});
 assert.equal(response.res.status,200,JSON.stringify(response.data));
 assert.ok(response.cookie?.startsWith('mlm_session='));
 const migrated=env.DB.raw.prepare('SELECT password_hash,salt FROM users WHERE email=?').get('legacy@example.test');
 assert.match(migrated.password_hash,/^pbkdf2-sha256\$100000\$[0-9a-f]{64}$/);
 assert.notEqual(migrated.salt,salt);
 response=await call(env,'/api/logout',{method:'POST',cookie:response.cookie});
 assert.equal(response.res.status,200);
 response=await call(env,'/api/login',{method:'POST',body:{email:'legacy@example.test',password:legacyPassword}});
 assert.equal(response.res.status,200,JSON.stringify(response.data));
 response=await call(env,'/api/account/change-password',{method:'POST',cookie:response.cookie,body:{oldPassword:legacyPassword,newPassword:'UpdatedStrongerAdminPassword_2026!'}});
 assert.equal(response.res.status,200,JSON.stringify(response.data));
 response=await call(env,'/api/login',{method:'POST',body:{email:'legacy@example.test',password:'UpdatedStrongerAdminPassword_2026!'}});
 assert.equal(response.res.status,200,JSON.stringify(response.data));
});
