import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker/index.js';
const db=new DatabaseSync(':memory:');
const dir=new URL('../migrations/',import.meta.url);
for(const f of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(new URL(f,dir),'utf8'));
db.prepare("INSERT INTO users(id,name,email,salt,password_hash,role) VALUES('root','Admin','root@example.com','salt','hash','superadmin')").run();
db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(createHash('sha256').update('root-token').digest('hex'),'root',Date.now()+3600000);
const env={DB:{prepare(sql){return {sql,values:[],bind(...v){this.values=v;return this},async first(){return db.prepare(this.sql).get(...this.values)||null},async all(){return {results:db.prepare(this.sql).all(...this.values)}},async run(){return {meta:{changes:db.prepare(this.sql).run(...this.values).changes}}}}},async batch(statements){db.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}}};
const origin='https://test.example';
const adminCookie='mlm_session=root-token';
async function call(path,method='GET',data,cookie=adminCookie,headers={}){const req=new Request(origin+path,{method,headers:{cookie,...(data?{'content-type':'application/json'}:{}),...headers},...(data?{body:JSON.stringify(data)}:{})});const r=await worker.fetch(req,env);return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
const ad=(p,m,d)=>call('/api/admin/marketing'+p,m,d);
const mk=(cookie,p,m,d)=>call('/api/marketing'+p,m,d,cookie);
const agent=(name,email,coupon,rate=15)=>({name,email,coupon,commissionPercent:rate,password:'ExamplePass!2026',active:true});
const lead=(i)=>({name:'Lead '+i,company:'Company '+i,mobile:'9'+String(i).padStart(9,'0'),address:'Test City',source_sr:String(i)});
let a,b,agentA,agentB,plan,lid,sale;
test('admin team setup, separate secure login and role boundary',async()=>{
 assert.equal((await call('/api/admin/marketing/agents','GET',null,'')).status,401);
 const aa=await ad('/agents','POST',agent('Agent A','a@example.com','AGENTA'));assert.equal(aa.status,201);agentA=aa.data.id;
 const bb=await ad('/agents','POST',agent('Agent B','b@example.com','AGENTB',20));assert.equal(bb.status,201);agentB=bb.data.id;
 assert.equal((await ad('/agents','POST',agent('Other','other@example.com','AGENTA'))).status,409);
 const login=async email=>mk('','/login','POST',{email,password:'ExamplePass!2026'});
 const ar=await login('a@example.com'),br=await login('b@example.com');assert.equal(ar.status,200);assert.equal(br.status,200);a=ar.cookie;b=br.cookie;assert.ok(a.startsWith('mlm_marketing='));assert.equal((await mk(a,'/me')).data.user.coupon,'AGENTA');assert.equal((await call('/api/admin/marketing/agents','GET',null,a)).status,401);assert.equal((await mk(adminCookie,'/leads')).status,401);assert.equal((await call('/api/me','GET',null,a)).status,401);
 assert.equal((await call('/api/marketing/login','POST',{email:'a@example.com',password:'ExamplePass!2026'},'',{origin:'https://evil.example'})).status,403);
});
test('lead import deduplicates, rejects invalid rows, pages, filters and isolates agents',async()=>{
 const r=await mk(a,'/leads','POST',lead(1));assert.equal(r.status,201);lid=r.data.id;
 const rows=Array.from({length:24},(_,i)=>lead(i+2));rows.push(lead(1),{name:'bad',company:'bad',mobile:'123'});const imp=await mk(a,'/leads/import','POST',{rows});assert.deepEqual([imp.data.imported,imp.data.duplicates,imp.data.invalid],[24,1,1]);
 assert.equal((await mk(b,'/leads','POST',lead(1))).status,409);assert.equal((await mk(b,'/leads/'+lid)).status,404);assert.equal((await mk(b,'/leads/'+lid,'PUT',{...lead(1),stage:'demo'})).status,404);assert.equal((await mk(b,'/leads')).data.items.length,0);
 const first=await mk(a,'/leads?limit=10');assert.equal(first.data.items.length,10);assert.equal(first.data.hasMore,true);const second=await mk(a,'/leads?limit=10&cursor='+first.data.nextCursor);const third=await mk(a,'/leads?limit=10&cursor='+second.data.nextCursor);assert.equal(third.data.items.length,5);assert.equal(new Set([...first.data.items,...second.data.items,...third.data.items].map(x=>x.id)).size,25);assert.equal((await mk(a,'/leads?cursor=bad')).status,400);
 assert.equal((await mk(a,'/leads?q=9000000001')).data.items.length,1);assert.equal((await mk(a,'/summary')).data.leads,25);
 const updated=await mk(a,'/leads/'+lid,'PUT',{...lead(1),stage:'demo',next_followup:'2026-01-01'});assert.equal(updated.status,200);assert.equal((await mk(a,'/leads?stage=demo&due=1')).data.items.length,1);
 assert.equal((await mk(a,'/leads/'+lid+'/notes','POST',{note:'Demo completed'})).status,201);assert.equal((await mk(a,'/leads/'+lid+'/notes')).data.items[0].note,'Demo completed');assert.equal((await mk(b,'/leads/'+lid+'/notes')).status,404);
});
test('plan and own coupon, pending approval, frozen data and duplicate sale protection',async()=>{
 assert.equal((await ad('/plans','POST',{name:'Annual',price:5000,durationDays:365})).status,200);plan=(await mk(a,'/plans')).data.items[0].id;
 const payload={planId:plan,coupon:'AGENTA',franchiseName:'Franchise 1',method:'UPI',reference:'UTR-SALE-0001'};
 assert.equal((await mk(a,'/leads/'+lid+'/convert','POST',{...payload,coupon:'AGENTB'})).status,400);
 assert.equal((await mk(b,'/leads/'+lid+'/convert','POST',{...payload,coupon:'AGENTB'})).status,404);
 const c=await mk(a,'/leads/'+lid+'/convert','POST',{...payload,amount:1,commissionPercent:100});assert.equal(c.status,201);sale=c.data.saleId;
 assert.equal((await mk(a,'/leads/'+lid+'/convert','POST',payload)).status,409);assert.equal((await mk(a,'/leads/'+lid,'PUT',{...lead(1),stage:'demo'})).status,409);
 const s=(await mk(a,'/sales')).data.items[0];assert.equal(s.amount_paise,500000);assert.equal(s.commission_paise,75000);assert.equal(s.status,'pending');assert.equal((await mk(a,'/summary')).data.commission_paise,0);assert.equal((await mk(b,'/sales')).data.items.length,0);assert.equal((await mk(a,'/sales/'+sale+'/approve','POST',{confirmPayment:true,password:'CustomerPass!2026'})).status,404);
 assert.equal((await ad('/sales/'+sale+'/approve','POST',{password:'CustomerPass!2026'})).status,400);
 // Change current rate and price: submitted sale must preserve original values.
 assert.equal((await ad('/plans/'+plan,'PUT',{name:'Annual',price:6000,durationDays:365,active:true})).status,200);
 assert.equal((await ad('/agents/'+agentA,'PUT',{name:'Agent A',email:'a@example.com',coupon:'AGENTA',commissionPercent:25,active:true})).status,200);
});
test('verified approval creates compatible real account, payment, global UTR and commission once',async()=>{
 const r=await ad('/sales/'+sale+'/approve','POST',{confirmPayment:true,password:'CustomerPass!2026'});assert.equal(r.status,200);const tenant=r.data.tenantId;
 assert.equal(db.prepare('SELECT plan FROM tenants WHERE id=?').get(tenant).plan,'Annual');assert.equal(db.prepare('SELECT amount_paise FROM manual_payments WHERE tenant_id=?').get(tenant).amount_paise,500000);assert.equal(db.prepare('SELECT tenant_id FROM payment_utr_registry WHERE normalized_utr=?').get('UTR-SALE-0001').tenant_id,tenant);
 assert.equal(db.prepare('SELECT stage FROM marketing_leads WHERE id=?').get(lid).stage,'paid');const m=(await mk(a,'/summary')).data;assert.deepEqual([m.paid,m.pending,m.revenue_paise,m.commission_paise],[1,0,500000,75000]);
 assert.equal((await ad('/sales/'+sale+'/approve','POST',{confirmPayment:true,password:'CustomerPass!2026'})).status,409);assert.equal(db.prepare('SELECT COUNT(*) n FROM manual_payments WHERE tenant_id=?').get(tenant).n,1);
 const login=await call('/api/login','POST',{mobile:lead(1).mobile,password:'CustomerPass!2026'},'');assert.equal(login.status,200);const me=await call('/api/me','GET',null,login.cookie);assert.equal(me.data.tenantId,tenant);assert.equal(me.data.licenseActive,true);assert.equal((await mk(login.cookie,'/leads')).status,401);
});
test('UTR duplicate, rejection, reassign and password revocation',async()=>{
 const lead2=(await mk(a,'/leads?q=9000000002')).data.items[0];const payload={planId:plan,coupon:'AGENTA',franchiseName:'Franchise 2',method:'UPI',reference:'UTR-SALE-0001'};assert.equal((await mk(a,'/leads/'+lead2.id+'/convert','POST',payload)).status,409);
 const created=await mk(a,'/leads/'+lead2.id+'/convert','POST',{...payload,reference:'UTR-SALE-0002'});assert.equal(created.status,201);const rejected=await ad('/sales/'+created.data.saleId+'/reject','POST',{reason:'Payment not received'});assert.equal(rejected.status,200);assert.equal((await mk(a,'/leads/'+lead2.id)).data.stage,'follow_up');assert.equal((await mk(a,'/summary')).data.commission_paise,75000);
 assert.equal((await ad('/leads/'+lead2.id+'/assign','POST',{agentId:agentB})).status,200);assert.equal((await mk(a,'/leads/'+lead2.id)).status,404);assert.equal((await mk(b,'/leads/'+lead2.id)).status,200);assert.equal((await mk(b,'/summary')).data.leads,1);
 assert.equal((await ad('/agents/'+agentB,'PUT',{name:'Agent B',email:'b@example.com',coupon:'AGENTB',commissionPercent:20,password:'ResetPassword!2026',active:true})).status,200);assert.equal((await mk(b,'/me')).status,401);
 assert.equal((await ad('/agents/'+agentA,'PUT',{name:'Agent A',email:'a@example.com',coupon:'AGENTA',commissionPercent:25,active:false})).status,200);assert.equal((await mk(a,'/me')).status,401);assert.equal((await mk('','/login','POST',{email:'a@example.com',password:'ExamplePass!2026'})).status,401);
});
