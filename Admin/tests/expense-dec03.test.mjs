import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker/index.js';
import {balanceFor} from '../worker/business.js';
const db=new DatabaseSync(':memory:');
const dir=new URL('../migrations/',import.meta.url);
for(const f of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(new URL(f,dir),'utf8'));
db.prepare("INSERT INTO users(id,name,email,salt,password_hash,role) VALUES('root','Admin','root@example.com','salt','hash','superadmin')").run();
db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(createHash('sha256').update('root-token').digest('hex'),'root',Date.now()+3600000);
const env={DB:{prepare(sql){return {sql,values:[],bind(...v){this.values=v;return this},async first(){return db.prepare(this.sql).get(...this.values)||null},async all(){return {results:db.prepare(this.sql).all(...this.values)}},async run(){return {meta:{changes:db.prepare(this.sql).run(...this.values).changes}}}}},async batch(statements){db.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}}};
const origin='https://test.example';
const adminCookie='mlm_session=root-token';
async function call(path,method='GET',data,cookie=adminCookie,headers={}){const req=new Request(origin+path,{method,headers:{cookie,...(data?{'content-type':'application/json'}:{}),...headers},...(data?{body:JSON.stringify(data)}:{})});const r=await worker.fetch(req,env);return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};

const login=async(mobile,password)=>{const r=await call('/api/login','POST',{mobile,password},'');assert.equal(r.status,200,JSON.stringify(r.data));return r.cookie};
const workspace=async cookie=>{const r=await call('/api/workspace','GET',null,cookie);assert.equal(r.status,200);return r.data};
async function cmd(cookie,action,payload,expected=200,override={}){
 const w=await workspace(cookie);const body={revision:w.revision,operationId:crypto.randomUUID(),action,payload,...override};
 const r=await call('/api/command','POST',body,cookie);assert.equal(r.status,expected,action+': '+JSON.stringify(r.data));return {body,...r.data};
}

let owner,staff,staffId,expenseId;
const expense=(mode,amount,requestId=crypto.randomUUID())=>({name:'Office',reason:'Test expense',mode,amount,requestId});
test('create workspace and save Bank ₹1 and Cash ₹5 exactly once',async()=>{
 const created=await call('/api/admin/accounts','POST',{name:'Test company',franchiseName:'Test franchise',mobile:'9876500001',ownerName:'Test owner',password:'OwnerPassword!2026',licenseUntil:'2099-12-31'});assert.equal(created.status,201);
 owner=await login('9876500001','OwnerPassword!2026');
 await cmd(owner,'finance.opening',{cash:100,bank:100});
 const p=expense('Bank',1);const r=await cmd(owner,'expense.add',p);expenseId=r.result.expenseId;
 assert.equal(r.data.expenses[0].mode,'Bank');assert.equal(r.data.expenses[0].amount,1);assert.deepEqual(balanceFor(r.data),{cash:100,bank:99});
 await cmd(owner,'expense.add',p,409,{revision:r.body.revision,operationId:r.body.operationId});
 const retry=await cmd(owner,'expense.add',p);assert.equal(retry.result.alreadySaved,true);assert.equal(retry.data.expenses.length,1);assert.deepEqual(balanceFor(retry.data),{cash:100,bank:99});
 await cmd(owner,'expense.add',{...p,amount:2},409);
 const cash=await cmd(owner,'expense.add',expense('Cash',5));assert.equal(cash.data.expenses.length,2);assert.equal(cash.data.manualEntries.length,0);assert.deepEqual(balanceFor(cash.data),{cash:95,bank:99});
 const w=await workspace(owner);assert.deepEqual(balanceFor(w.data),{cash:95,bank:99});
});
test('invalid data, insufficient funds, opening-balance rewrite and forced D1 failure leave workspace unchanged',async()=>{
 const before=await workspace(owner);
 for(const [mode,amount] of [['Bank',100],['Cash',96],['UPI',1],['Cash',0],['Bank',-1],['Bank',0.001]])await cmd(owner,'expense.add',expense(mode,amount),400);
 await cmd(owner,'finance.opening',{cash:999,bank:999},400);
 db.exec("CREATE TRIGGER reject_expense_audit BEFORE INSERT ON app_audit WHEN NEW.action='expense.add' BEGIN SELECT RAISE(ABORT,'forced test rollback'); END;");
 try{await cmd(owner,'expense.add',expense('Bank',2),500)}finally{db.exec('DROP TRIGGER reject_expense_audit')}
 assert.deepEqual(await workspace(owner),before);
});
test('expense debit is enforced on later financial actions and daily cash closing',async()=>{
 await cmd(owner,'cash.transfer',{amount:96},400);
 const r=await cmd(owner,'closing.create',{actual:95});assert.equal(r.data.closings[0].expected,95);
});
test('expense return credits chosen account once and preserves audit',async()=>{
 const p={expenseId,mode:'Cash',returnType:'Manual',amount:0.5,requestId:crypto.randomUUID()};
 let r=await cmd(owner,'expense.return',p);assert.deepEqual(balanceFor(r.data),{cash:95.5,bank:99});
 r=await cmd(owner,'expense.return',p);assert.equal(r.result.alreadySaved,true);assert.deepEqual(balanceFor(r.data),{cash:95.5,bank:99});
 r=await cmd(owner,'expense.return',{expenseId,mode:'Bank',returnType:'All',requestId:crypto.randomUUID()});assert.equal(r.data.expenses.find(e=>e.id===expenseId).status,'Returned');assert.deepEqual(balanceFor(r.data),{cash:95.5,bank:99.5});
 await cmd(owner,'expense.return',{expenseId,mode:'Bank',returnType:'All'},409);
});
test('staff permissions and expense read projection are enforced',async()=>{
 const r=await cmd(owner,'staff.create',{name:'Staff',mobile:'9876500002',password:'StaffPassword!2026',role:'cashier',permissions:['expense.add','view.expense']});staffId=r.result.staffId;staff=await login('9876500002','StaffPassword!2026');
 await cmd(staff,'expense.add',expense('Bank',1));assert.equal((await workspace(staff)).data.expenses.length,3);
 await cmd(staff,'expense.return',{expenseId,mode:'Bank'},403);
 await cmd(owner,'staff.permissions',{staffId,permissions:['view.points']});
 assert.deepEqual((await workspace(staff)).data.expenses,[]);await cmd(staff,'expense.add',expense('Bank',1),403);
 assert.deepEqual(balanceFor((await workspace(owner)).data),{cash:95.5,bank:98.5});
});
