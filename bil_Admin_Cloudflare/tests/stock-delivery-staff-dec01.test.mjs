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

const login=async(mobile,password)=>{const r=await call('/api/login','POST',{mobile,password},'');assert.equal(r.status,200,JSON.stringify(r.data));return r.cookie};
const workspace=async cookie=>{const r=await call('/api/workspace','GET',null,cookie);assert.equal(r.status,200);return r.data};
async function cmd(cookie,action,payload,expected=200,override={}){
 const w=await workspace(cookie);const body={revision:w.revision,operationId:crypto.randomUUID(),action,payload,...override};
 const r=await call('/api/command','POST',body,cookie);assert.equal(r.status,expected,action+': '+JSON.stringify(r.data));return {body,...r.data};
}
let owner,staff,staffId,apple,banana,inv,grant,code;
test('create owner, staff with newer grant catalog, products and invoice via real login',async()=>{
 const created=await call('/api/admin/accounts','POST',{name:'Test company',franchiseName:'Test franchise',mobile:'9876500001',ownerName:'Test owner',password:'OwnerPassword!2026',licenseUntil:'2099-12-31'});assert.equal(created.status,201);
 owner=await login('9876500001','OwnerPassword!2026');
 const s=await cmd(owner,'staff.create',{name:'Test staff',mobile:'9876500002',password:'StaffPassword!2026',role:'cashier',permissions:['sale.create','view.sale','delivery.confirm','stock.software.adjust','delivery.code.issue','mrp.create']});staffId=s.result.staffId;
 staff=await login('9876500002','StaffPassword!2026');
 apple=(await cmd(owner,'product.add',{name:'Apple',sale:100,purchase:60,stock:10,softwareStock:10,pointType:'PV',pointValue:5})).result.productId;
 banana=(await cmd(owner,'product.add',{name:'Banana',sale:40,purchase:20,stock:10,softwareStock:1,pointType:'SP',pointValue:2})).result.productId;
 const sale=await cmd(staff,'sale.create',{customerName:'Customer',mobile:'9876500003',items:[{productId:apple,qty:5},{productId:banana,qty:3}]});inv=sale.result.invoiceId;grant=sale.result.initialDeliveryGrant;code=sale.data.invoices[0].deliveryCode;
 assert.match(code,/^\d{4}$/);assert.ok(grant);assert.equal(sale.data.invoices[0].initialDeliveryGrant,undefined);assert.equal((await workspace(owner)).data.invoices[0].initialDeliveryGrant,undefined);assert.equal(sale.data.products.find(x=>x.id===apple).stock,10);
});
test('staff permissions off immediately block save; no admin escalation',async()=>{
 await cmd(owner,'staff.permissions',{staffId,permissions:['view.sale','delivery.confirm']});
 await cmd(staff,'sale.create',{customerName:'Blocked',mobile:'9876500004',items:[{productId:apple,qty:1}]},403);
 await cmd(staff,'staff.permissions',{staffId,permissions:['sale.create']},403);
 assert.equal((await workspace(owner)).data.invoices.length,1);
 await cmd(owner,'staff.permissions',{staffId,permissions:['sale.create','view.sale','delivery.confirm']});
});
test('partial point approval and insufficient stock atomic rollback',async()=>{
 const p={invoiceId:inv,pointId:'D001',personName:'Test',quantities:[{productId:apple,qty:2},{productId:banana,qty:2}]};
 await cmd(owner,'points.mark',p,409);let w=(await workspace(owner)).data;assert.equal(w.products.find(x=>x.id===apple).softwareStock,10);assert.equal((w.pointUsageEvents||[]).length,0);
 await cmd(owner,'points.mark',{...p,quantities:[]},400);
 const approved=await cmd(owner,'points.mark',{...p,quantities:[{productId:apple,qty:2}]});w=approved.data;assert.equal(w.products.find(x=>x.id===apple).softwareStock,8);assert.equal(w.products.find(x=>x.id===apple).stock,10);assert.equal(w.invoices[0].items[0].pointUsedQty,2);assert.equal(w.invoices[0].items[0].pointUsed,false);assert.equal(w.pointUsageEvents[0].products[0].qty,2);assert.equal(w.pointUsageEvents[0].points,10);
 await cmd(owner,'points.mark',{...p,quantities:[{productId:apple,qty:4}]},409);
 const retry=await call('/api/command','POST',approved.body,owner);assert.equal(retry.status,409);assert.equal((await workspace(owner)).data.products.find(x=>x.id===apple).softwareStock,8);
 await cmd(owner,'sale.edit',{invoiceId:inv,items:[{productId:apple,qty:1}]},409);
});
test('new order increases software stock once; receive physical only',async()=>{
 const o=await cmd(owner,'order.create',{companyName:'Supplier',companyMobile:'9876500005',items:[{productId:apple,qty:5}]});assert.equal(o.data.products.find(x=>x.id===apple).softwareStock,13);
 assert.equal((await call('/api/command','POST',o.body,owner)).status,409);
 const received=await cmd(owner,'purchase.receive',{orderId:o.result.orderId,companyInvoice:'C001',lines:[{productId:apple,good:5,leak:0}]});assert.equal(received.data.products.find(x=>x.id===apple).softwareStock,13);assert.equal(received.data.products.find(x=>x.id===apple).stock,15);
});
test('later delivery rejects blank/wrong or another actor token; instant token single-use',async()=>{
 const payload={invoiceId:inv,recipientName:'Customer',proofConfirmed:true,lines:[{qty:1},{qty:0}]};
 await cmd(staff,'delivery.confirm',payload,403);await cmd(staff,'delivery.confirm',{...payload,deliveryCode:code==='0000'?'9999':'0000'},403);await cmd(owner,'delivery.confirm',{...payload,initialDeliveryGrant:grant},403);
 const delivered=await cmd(staff,'delivery.confirm',{...payload,initialDeliveryGrant:grant});assert.equal(delivered.data.invoices[0].items[0].delivered,1);
 await cmd(staff,'delivery.confirm',{...payload,initialDeliveryGrant:grant},403);
 const later=await cmd(staff,'delivery.confirm',{...payload,deliveryCode:code});assert.equal(later.data.invoices[0].items[0].delivered,2);
 assert.equal(later.data.products.find(x=>x.id===apple).softwareStock,13);
});
test('full points approval uses only remaining quantity; permission isolated',async()=>{
 await cmd(staff,'points.mark',{invoiceId:inv,pointId:'D001',quantities:[{productId:apple,qty:3}]},403);
 const a=await cmd(owner,'points.mark',{invoiceId:inv,pointId:'D002',quantities:[{productId:apple,qty:3}]});assert.equal(a.data.invoices[0].items[0].pointUsed,true);assert.equal(a.data.products.find(x=>x.id===apple).softwareStock,10);assert.equal(a.data.pointUsageEvents.length,2);
 await cmd(owner,'points.mark',{invoiceId:inv,pointId:'D002',quantities:[{productId:apple,qty:1}]},409);
});
test('public invoice projection includes code without the private delivery grant',async()=>{
 const {projectPublicInvoice}=await import('../worker/invoice-share.js');
 const data=(await workspace(owner)).data;const projection=projectPublicInvoice(data,inv);
 assert.equal(projection.invoice.deliveryCode,code);assert.equal(projection.invoice.initialDeliveryGrant,undefined);assert.equal(projection.pointUsageEvents.length,2);
});
test('legacy code issue and expired instant token are guarded',async()=>{
 const {executeCommand}=await import('../worker/business.js');const a={id:'test',name:'Owner',role:'owner'};
 const data=(await workspace(owner)).data;const time=Date.now();
 const result=executeCommand(data,'sale.create',{customerName:'Test',mobile:'9876500006',items:[{productId:apple,qty:1}]},a,time);
 const i=result.data.invoices[0];const p={invoiceId:i.id,recipientName:'Test',proofConfirmed:true,lines:[{qty:1}]};
 assert.throws(()=>executeCommand(result.data,'delivery.confirm',{...p,initialDeliveryGrant:result.result.initialDeliveryGrant},a,time+300001),/delivery code/);
 delete i.deliveryCode;delete i.initialDeliveryGrant;
 assert.throws(()=>executeCommand(result.data,'delivery.confirm',p,a,time),/delivery code/);
 const issued=executeCommand(result.data,'delivery.code.issue',{invoiceId:i.id},a,time);assert.match(issued.data.invoices[0].deliveryCode,/^\d{4}$/);
 assert.throws(()=>executeCommand(issued.data,'delivery.code.issue',{invoiceId:i.id},a,time),/already exists/);
});
