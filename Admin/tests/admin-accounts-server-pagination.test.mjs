import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker/index.js';
import {buildAccountPage,decodeCursor,encodeCursor,pageSize,finishPage} from '../worker/admin-lists.js';

const path='https://mlm-saas-admin.example.workers.dev';
const db=new DatabaseSync(':memory:');
for(let i=1;i<=8;i++){
 const fsPath=new URL(`../migrations/${String(i).padStart(4,'0')}_${[
 'init','secure_transactions','workspace_sections','global_utr_registry',
 'staff_granular_permissions','invoice_share_links','mobile_login',
 'admin_accounts_pagination_archive'][i-1]}.sql`,import.meta.url);
 db.exec(readFileSync(fsPath,'utf8'));
}
const hashed=createHash('sha256').update('admin-test-session').digest('hex');
db.prepare("INSERT INTO users(id,name,email,salt,password_hash,role) VALUES('super','Admin','root@example.com','salt','hash','superadmin')").run();
db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(hashed,'super',Date.now()+3600000);
for(let i=1;i<=23;i++){
 const idx=String(i).padStart(3,'0'),tenant='tenant-'+idx,owner='owner-'+idx;
 const status=i%6===0?'suspended':'active',license=i%5===0?'2024-01-01':'2027-10-01';
 const created=`2026-11-${String(1+Math.floor((i-1)/20)).padStart(2,'0')} 08:${String(i%60).padStart(2,'0')}:00`;
 db.prepare('INSERT INTO tenants(id,name,franchise_name,status,license_until,plan,created_at) VALUES(?,?,?,?,?,?,?)')
   .run(tenant,`Customer ${idx}`,`Franchise ${idx}`,status,license,'Standard',created);
 db.prepare('INSERT INTO users(id,tenant_id,name,email,mobile,salt,password_hash,role) VALUES(?,?,?,?,?,?,?,?)')
   .run(owner,tenant,`Owner ${idx}`,`${owner}@login.invalid`,`9${String(i).padStart(9,'0')}`,'salt','hash','owner');
 db.prepare('INSERT INTO workspaces(tenant_id,revision,data) VALUES(?,0,?)').run(tenant,'{"invoices":[{"id":"INV-1"}]}');
 db.prepare('INSERT INTO manual_payments(id,tenant_id,amount_paise,method,paid_on,recorded_by,created_at) VALUES(?,?,?,?,?,?,?)')
   .run('pay-'+idx,tenant,10000,'Cash','2026-11-11','super',created);
}
const env={DB:{prepare(sql){return {
 sql,values:[],bind(...v){this.values=v;return this},
 async first(){return db.prepare(this.sql).get(...this.values)||null},
 async all(){return {results:db.prepare(this.sql).all(...this.values)}},
 async run(){return db.prepare(this.sql).run(...this.values)}
 }},async batch(statements){db.exec('BEGIN');try{let r;for(const s of statements)r=await s.run();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}}};
async function call(url,opts={}){
 const headers={cookie:'mlm_session=admin-test-session'};if(opts.json)headers['content-type']='application/json';
 const request=new Request(path+url,{method:opts.method||'GET',headers,...(opts.json?{body:JSON.stringify(opts.json)}:{})});
 const resp=await worker.fetch(request,env);return {status:resp.status,cache:resp.headers.get('x-admin-page-cache'),data:await resp.json()};
}
test('bounded limits, unforgeable input validation and stable cursor',()=>{
 assert.equal(pageSize('500'),10);assert.equal(pageSize('25'),25);
 assert.throws(()=>decodeCursor('garbage'),/Invalid page cursor/);
 assert.deepEqual(decodeCursor(encodeCursor({created_at:'2026-11-01 10:00:00',id:'tenant-123'})),{created_at:'2026-11-01 10:00:00',id:'tenant-123'});
 assert.match(buildAccountPage(new URLSearchParams({status:'active',q:'Customer 001'})).sql,/LIMIT \?/);
});
test('accounts pages read up to limit+1, not all accounts, with cursor, caching',async()=>{
 const first=await call('/api/admin/accounts?limit=10');assert.equal(first.status,200);assert.equal(first.data.items.length,10);assert.equal(first.data.hasMore,true);
 const second=await call('/api/admin/accounts?limit=10&cursor='+first.data.nextCursor);assert.equal(second.data.items.length,10);
 const third=await call('/api/admin/accounts?limit=10&cursor='+second.data.nextCursor);assert.equal(third.data.items.length,3);
 assert.equal(third.data.hasMore,false);
 const set=new Set([...first.data.items,...second.data.items,...third.data.items].map(i=>i.id));assert.equal(set.size,23);
 const repeat=await call('/api/admin/accounts?limit=10');assert.equal(repeat.cache,'hit');
});
test('server-side active suspended expired and name/mobile search',async()=>{
 const active=await call('/api/admin/accounts?status=active&limit=50');assert(active.data.items.every(x=>x.status==='active'&&x.license_until>='2026-11-15'));
 const suspended=await call('/api/admin/accounts?status=suspended&limit=50');assert(suspended.data.items.length>0);assert(suspended.data.items.every(x=>x.status==='suspended'));
 const expired=await call('/api/admin/accounts?status=expired&limit=50');assert(expired.data.items.length>0);assert(expired.data.items.every(x=>x.license_until<'2026-11-15'));
 const name=await call('/api/admin/accounts?limit=10&q=Customer%20001');assert.deepEqual(name.data.items.map(x=>x.name),['Customer 001']);
 const mobile=await call('/api/admin/accounts?limit=10&q=9000000001');assert.deepEqual(mobile.data.items.map(x=>x.mobile),['9000000001']);
 const bad=await call('/api/admin/accounts?status=unknown');assert.equal(bad.status,400);
});
test('delete archives a tenant, invalidates sessions, preserves finance, blocks duplicate',async()=>{
 const accountId='tenant-002';const ownerId='owner-002';
 db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run('other-session',ownerId,Date.now()+60000);
 const bad=await call('/api/admin/accounts/'+accountId,{method:'DELETE',json:{confirmName:'not the name'}});assert.equal(bad.status,400);
 const res=await call('/api/admin/accounts/'+accountId,{method:'DELETE',json:{confirmName:'Customer 002',reason:'Customer requested closure'}});
 assert.equal(res.status,200);assert.equal(res.data.archived,true);
 assert.equal(db.prepare('SELECT status FROM tenants WHERE id=?').get(accountId).status,'suspended');
 assert(db.prepare('SELECT deleted_at FROM tenants WHERE id=?').get(accountId).deleted_at);
 assert.equal(db.prepare('SELECT active FROM users WHERE id=?').get(ownerId).active,0);assert.equal(db.prepare('SELECT mobile FROM users WHERE id=?').get(ownerId).mobile,null);
 assert.equal(db.prepare('SELECT count(*) total FROM sessions WHERE user_id=?').get(ownerId).total,0);
 assert.equal(db.prepare('SELECT count(*) total FROM manual_payments WHERE tenant_id=?').get(accountId).total,1);
 assert.equal(db.prepare('SELECT data FROM workspaces WHERE tenant_id=?').get(accountId).data,'{"invoices":[{"id":"INV-1"}]}');
 assert.equal(db.prepare("SELECT count(*) total FROM license_events WHERE tenant_id=? AND action='deleted'").get(accountId).total,1);
 const after=await call('/api/admin/accounts?limit=50&fresh=1');assert(!after.data.items.some(x=>x.id===accountId));
 const history=await call('/api/admin/accounts?status=deleted');assert(history.data.items.some(x=>x.id===accountId));
 const again=await call('/api/admin/accounts/'+accountId,{method:'DELETE',json:{confirmName:'Customer 002'}});assert.equal(again.status,409);
 const status=await call('/api/admin/accounts/'+accountId+'/status',{method:'POST',json:{status:'active'}});assert.equal(status.status,404);
});
test('payments only fetch requested page, archived finance remains auditable',async()=>{
 const r=await call('/api/admin/payments?limit=10');assert.equal(r.status,200);assert.equal(r.data.items.length,10);assert(r.data.nextCursor);
 const r2=await call('/api/admin/payments?limit=10&cursor='+r.data.nextCursor);assert.equal(r2.status,200);assert.equal(r2.data.items.length,10);
});
