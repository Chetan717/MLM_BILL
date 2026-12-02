// Cloudflare Worker + D1. Never expose D1 bindings or credentials to the browser.
import {executeCommand,BusinessError,allowed,utrEntries} from './business.js';
import {pbkdf2 as legacyPbkdf2, timingSafeEqual} from 'node:crypto';
import {assembleWorkspace,explodeWorkspace,changedSections} from './sections.js';
import {normalizeStaffGrants} from './permissions.js';
import {buildAccountPage,buildPaymentPage,finishPage} from './admin-lists.js';
import {projectPublicInvoice,PUBLIC_INVOICE_TTL_MS,validInvoiceToken} from './invoice-share.js';
const json=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers}});
const fail=(message,status=400)=>json({error:message},status);
// Per-isolate microcache: admin-only, bounded, no browser/CDN caching. Invalidate on writes.
// Other isolates may retain results for at most eight seconds; ?fresh=1 bypasses them.
const adminPageCache=new Map();
function pageCacheGet(key){const item=adminPageCache.get(key);if(!item)return null;if(item.until<Date.now()){adminPageCache.delete(key);return null;}return item.value;}
function pageCacheSet(key,value){if(adminPageCache.size>=80)adminPageCache.clear();adminPageCache.set(key,{value,until:Date.now()+8000});}
function clearAdminPageCache(){adminPageCache.clear();}

const id=()=>crypto.randomUUID();
const b64=bytes=>btoa(String.fromCharCode(...bytes));
const unb64=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0));
const hex=buffer=>Array.from(new Uint8Array(buffer)).map(x=>x.toString(16).padStart(2,'0')).join('');
// Cloudflare Workers WebCrypto rejects PBKDF2 counts above 100,000.
// New passwords are versioned to distinguish them from the original 210,000-iteration records.
const PASSWORD_ITERATIONS=100000;
const PASSWORD_VERSION='pbkdf2-sha256';
async function passwordDigest(password,salt,iterations=PASSWORD_ITERATIONS){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:unb64(salt),iterations,hash:'SHA-256'},key,256));
}
async function hashPassword(password,salt){return `${PASSWORD_VERSION}$${PASSWORD_ITERATIONS}$${await passwordDigest(password,salt)}`;}
function hexEquals(a,b){
 if(!/^[0-9a-f]{64}$/.test(a)||!/^[0-9a-f]{64}$/.test(b))return false;
 return timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
}
async function verifyPassword(password,salt,stored){
 if(typeof stored!=='string')return false;
 const modern=/^pbkdf2-sha256\$(\d+)\$([0-9a-f]{64})$/.exec(stored);
 if(modern){
   const iterations=Number(modern[1]);
   if(!Number.isInteger(iterations)||iterations<10000||iterations>PASSWORD_ITERATIONS)return false;
   return hexEquals(await passwordDigest(password,salt,iterations),modern[2]);
 }
 // Legacy passwords were stored as unversioned SHA-256 hex with 210,000 PBKDF2 rounds.
 // Use Node crypto for a one-time verification; successful login upgrades the hash.
 if(/^[0-9a-f]{64}$/.test(stored)){
   const derived=await new Promise((resolve,reject)=>legacyPbkdf2(password,Buffer.from(salt,'base64'),210000,32,'sha256',(err,key)=>err?reject(err):resolve(key)));
   return hexEquals(derived.toString('hex'),stored);
 }
 return false;
}

async function sha256(s){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));}
function cookie(req){return (req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('mlm_session='))?.slice(12)||'';}
function originOK(req){const origin=req.headers.get('origin');return !origin||origin===new URL(req.url).origin;}
const isLicensed=t=>t&&t.status==='active'&&t.license_until>=new Date().toISOString().slice(0,10);
const security={'referrer-policy':'same-origin','x-frame-options':'DENY','x-content-type-options':'nosniff','permissions-policy':'camera=(),microphone=(),geolocation=()','content-security-policy':"default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'self'"};
async function readBody(req){const str=await req.text();if(str.length>1_500_000)throw new Error('Request too large');return JSON.parse(str||'{}');}
const validEmail=v=>typeof v==='string'&&v.length<=190&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
// Only Indian 10-digit mobile numbers. No country code, spaces or leading zero.
const validMobile=v=>typeof v==='string'&&/^[6-9][0-9]{9}$/.test(v);
// Legacy users.email is NOT NULL: new mobile-only logins use a non-deliverable internal key.
const internalEmail=uid=>`${uid}@login.invalid`;
const validDate=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'));
const small=(v,max=200)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
function emptyWorkspace(name){return {
 companies:[],expenses:[],franchises:[{id:'fr1',companyId:'',name,city:'',manager:'Owner'}],customers:[],products:[],invoices:[],payments:[],advanceReceipts:[],advanceAllocations:[],advanceReturns:[],refundPayouts:[],companyDuesPayments:[],orders:[],purchases:[],leakage:[],transfers:[],returns:[],adjustments:[],closings:[],deliveryHistory:[],stockChecks:[],staff:[],audit:[],cashOpening:0,bankOpening:0,manualEntries:[],settings:{},whatsapp:false,quotations:[],mrpBills:[],pointUsageEvents:[],distributorReturns:[],profiles:{fr1:{franchiseName:name,address:'',gst:'',mobile:'',email:'',logo:''}}
};}
async function loadWorkspace(db,tenantId){
 const [meta,parts]=await Promise.all([
   db.prepare('SELECT data,revision FROM workspaces WHERE tenant_id=?').bind(tenantId).first(),
   db.prepare('SELECT section_key,data FROM workspace_sections WHERE tenant_id=? ORDER BY section_key').bind(tenantId).all()
 ]);
 if(!meta)return null;
 const hasSections=parts.results.length>0;
 return {revision:meta.revision,data:hasSections?assembleWorkspace(parts.results):JSON.parse(meta.data),parts:hasSections?Object.fromEntries(parts.results.map(x=>[x.section_key,x.data])):{},hasSections};
}
async function makeUser(db,{tenantId=null,name,email,password,role}){const salt=b64(crypto.getRandomValues(new Uint8Array(16)));const pass=await hashPassword(password,salt);const uid=id();await db.prepare('INSERT INTO users(id,tenant_id,name,email,salt,password_hash,role) VALUES(?,?,?,?,?,?,?)').bind(uid,tenantId,name,email.toLowerCase(),salt,pass,role).run();return uid;}
async function authenticate(req,env){const token=cookie(req);if(!token||token.length>150)return null;const t=await sha256(token);const user=await env.DB.prepare(`SELECT u.id,u.tenant_id,u.name,u.email,u.mobile,u.recovery_email,COALESCE(sr.role,u.role) role,sr.permissions_json,u.active,s.expires_at, t.name tenant_name,t.franchise_name,t.status,t.license_until,t.plan FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN tenants t ON t.id=u.tenant_id LEFT JOIN staff_roles sr ON sr.user_id=u.id WHERE s.token_hash=?`).bind(t).first();if(!user||!user.active||user.expires_at<Date.now())return null;return user;}
function publicUser(u){const grants=u.permissions_json==null?null:JSON.parse(u.permissions_json);return {name:u.name,mobile:u.mobile||null,recoveryEmail:u.recovery_email||'',...(u.role==='superadmin'?{email:u.email}:{}),role:u.role,permissions:grants,tenantId:u.tenant_id||null,tenantName:u.tenant_name||null,franchiseName:u.franchise_name||null,licenseUntil:u.license_until||null,plan:u.plan||null,licenseActive:u.role==='superadmin'||isLicensed(u)};}
// Do not deliver hidden business sections to a staff browser. Command permissions are
// separately checked before writes; this projection protects the read-only workspace API.
function workspaceForStaff(raw,user){
 const safe=structuredClone(raw);for(const doc of [...(safe.invoices||[]),...(safe.mrpBills||[])]){delete doc.initialDeliveryGrant;delete doc.initialDeliveryUntil;}
 if(user.role==='owner')return safe;
 const grants=user.permissions_json==null?null:JSON.parse(user.permissions_json);
 const can=act=>allowed(user.role,act,grants);
 const has=(...actions)=>actions.some(can);
 const data=safe;
 const blank=(...keys)=>{for(const key of keys)data[key]=[];};
 if(!has('view.sale','sale.create','sale.edit','sale.refund','view.return','view.customer','view.dues','dues.receive','view.delivery','delivery.confirm','view.points','points.mark','view.reports'))
   blank('invoices','returns','deliveryHistory','invoiceRefundHistory');
 if(!has('view.sale','sale.create','mrp.create','mrp.receive','mrp.convert'))blank('mrpBills','distributorReturns');
 if(!has('view.finance','view.sale','sale.create','sale.edit','sale.refund','view.customer','view.dues','dues.receive','view.reports'))
   blank('payments','paymentReversals','refundPayouts');
 if(!has('view.customer','customer.add','sale.create','view.sale','view.dues','dues.receive','advance.receive','view.advance','view.quotation','quotation.create'))blank('customers');
 if(!has('view.stock','product.add','product.update','sale.create','view.sale','view.delivery','delivery.confirm','view.purchase','order.create','view.order','purchase.receive','stock.check','view.refund','view.quotation','quotation.create','view.points','view.reports'))
   blank('products');
 if(!has('view.order','order.create','order.edit','order.delete','view.purchase','purchase.receive','purchase.edit','view.companydue','company.dues.receive'))
   blank('orders','purchases','companyDuesPayments','orderRefunds');
 if(!has('view.leakage','leakage.replace','view.purchase','purchase.receive'))blank('leakage');
 if(!has('view.advance','advance.receive','advance.return','sale.create'))blank('advanceReceipts','advanceAllocations','advanceReturns');
 if(!has('view.finance','finance.addCash','finance.addBank','finance.adjustCash','finance.adjustBank','cash.transfer','view.closing','closing.create')){
   blank('transfers','manualEntries','closings');data.cashOpening=0;data.bankOpening=0;
 }
 if(!has('view.quotation','quotation.create','quotation.update','quotation.delete','sale.create'))blank('quotations');
 if(!has('view.points','points.mark')){data.pointCorrections=[];}
 if(!has('view.expense','expense.add','expense.return'))blank('expenses');
 if(!has('view.audit'))blank('audit');
 blank('staff');
 return data;
}

async function respond(request,env){const url=new URL(request.url);const path=url.pathname;const method=request.method;
 if(!path.startsWith('/api/'))return env.ASSETS.fetch(request);
 if(method!=='GET'&&method!=='HEAD'&&!originOK(request))return fail('Invalid request origin',403);
 if(path==='/api/health')return json({ok:true});

 // Public customer invoice endpoint: only a hard-to-guess, expiring token allows read access.
 // This route intentionally runs BEFORE session authentication.
 const publicMatch=path.match(/^\/api\/public\/invoice\/([A-Za-z0-9_-]+)$/);
 if(publicMatch&&method==='GET'){
   const raw=publicMatch[1];if(!validInvoiceToken(raw))return fail('Invalid invoice link',404);
   let link;
   try{link=await env.DB.prepare(`SELECT s.tenant_id,s.invoice_id,s.expires_at,s.revoked_at,t.status,t.license_until
     FROM invoice_share_links s JOIN tenants t ON t.id=s.tenant_id WHERE s.token_hash=?`)
     .bind(await sha256(raw)).first();}
   catch(e){if(/no such table.*invoice_share_links/i.test(String(e)))return fail('Invoice sharing needs D1 migration 0006',503);throw e}
   if(!link)return fail('Invoice link not found',404);
   if(link.revoked_at||link.expires_at<=Date.now())return fail('This invoice link has expired or been revoked. Ask the franchise for a new link.',410);
   if(!isLicensed(link))return fail('Invoice currently unavailable. Contact the franchise.',403);
   // Read only sections needed to display this invoice, not the entire workspace.
   const sectionKeys=['invoices','customers','products','profiles','franchises','settings','payments','advanceAllocations','deliveryHistory','invoiceRefundHistory'];
   const patterns=sectionKeys.map(()=>'(section_key=? OR section_key LIKE ?)').join(' OR ');
   const binds=sectionKeys.flatMap(k=>[k,k+':%']);
   const parts=await env.DB.prepare('SELECT section_key,data FROM workspace_sections WHERE tenant_id=? AND ('+patterns+') ORDER BY section_key')
     .bind(link.tenant_id,...binds).all();
   let workspace=parts.results.length?assembleWorkspace(parts.results):null;
   if(!workspace){const legacy=await env.DB.prepare('SELECT data FROM workspaces WHERE tenant_id=?').bind(link.tenant_id).first();workspace=legacy?.data?JSON.parse(legacy.data):null;}
   const invoice=workspace?projectPublicInvoice(workspace,link.invoice_id):null;
   if(!invoice)return fail('Invoice unavailable',404);
   return json({invoice,expiresAt:new Date(link.expires_at).toISOString()},200,{'referrer-policy':'no-referrer'});
 }
 if(path==='/api/bootstrap'&&method==='POST'){
   if(!env.BOOTSTRAP_TOKEN)return fail('Bootstrap disabled',403);
   if(request.headers.get('x-bootstrap-token')!==env.BOOTSTRAP_TOKEN)return fail('Unauthorized',403);
   const exists=await env.DB.prepare("SELECT id FROM users WHERE role='superadmin' LIMIT 1").first();if(exists)return fail('Admin already exists',409);
   const b=await readBody(request);if(!validEmail(b.email)||!small(b.name)||typeof b.password!=='string'||b.password.length<14||b.password.length>128)return fail('Admin name, email and password (14+ characters) required');
   await makeUser(env.DB,{name:b.name.trim(),email:b.email.trim(),password:b.password,role:'superadmin'});return json({ok:true,detail:'Super Admin created. Remove BOOTSTRAP_TOKEN after setup.'},201);
 }
 if(path==='/api/login'&&method==='POST'){
   const b=await readBody(request);const mobile=validMobile(b.mobile)?b.mobile:null;const adminEmail=!mobile&&validEmail(b.email)?b.email.trim().toLowerCase():null;
   if((!mobile&&!adminEmail)||typeof b.password!=='string'||b.password.length>256)return fail('Invalid credentials',401);
   // Basic database-backed throttling in addition to recommended Cloudflare WAF limits.
   const ip=request.headers.get('CF-Connecting-IP')||'local';const ipHash=await sha256(ip);
   const limit=await env.DB.prepare('SELECT * FROM login_throttle WHERE ip_hash=?').bind(ipHash).first();
   if(limit?.blocked_until>Date.now())return fail('Too many login attempts. Try later.',429);
   // Email login remains ONLY for existing Super Admin; owners and staff must use mobile.
   const u=mobile?await env.DB.prepare('SELECT * FROM users WHERE mobile=?').bind(mobile).first():await env.DB.prepare("SELECT * FROM users WHERE email=? AND role='superadmin'").bind(adminEmail).first();
   // Always run PBKDF2, including unknown users, to reduce account enumeration.
   const salt=u?.salt||b64(new Uint8Array(16));
   let matches=false;
   if(u)matches=await verifyPassword(b.password,salt,u.password_hash);
   else await passwordDigest(b.password,salt); // maintain similar work for unknown mobile numbers
   if(!u||!u.active||!matches){
     const attempts=limit&&Date.now()-limit.window_start<15*60000?limit.attempts+1:1;
     await env.DB.prepare('INSERT INTO login_throttle(ip_hash,attempts,window_start,blocked_until) VALUES(?,?,?,?) ON CONFLICT(ip_hash) DO UPDATE SET attempts=excluded.attempts,window_start=excluded.window_start,blocked_until=excluded.blocked_until').bind(ipHash,attempts,limit&&Date.now()-limit.window_start<15*60000?limit.window_start:Date.now(),attempts>=8?Date.now()+15*60000:0).run();
     return fail('Invalid credentials',401);
   }
   if(limit)await env.DB.prepare('DELETE FROM login_throttle WHERE ip_hash=?').bind(ipHash).run();
   // One-time legacy hash upgrade after successful verification, without changing the password.
   if(/^[0-9a-f]{64}$/.test(u.password_hash)){
     const upgradedSalt=b64(crypto.getRandomValues(new Uint8Array(16)));
     const upgradedHash=await hashPassword(b.password,upgradedSalt);
     await env.DB.prepare('UPDATE users SET salt=?,password_hash=? WHERE id=? AND password_hash=?')
       .bind(upgradedSalt,upgradedHash,u.id,u.password_hash).run();
   }
   const raw=b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
   await env.DB.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await sha256(raw),u.id,Date.now()+8*3600000).run();
   return json({ok:true},200,{'set-cookie':`mlm_session=${raw}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=28800`});
 }
 // Public recovery flow. Requires an authenticated email provider; never email another account.
 if(path==='/api/password/forgot'&&method==='POST'){
   const b=await readBody(request);if(!validMobile(b.mobile))return fail('Enter a valid 10-digit mobile number');
   if(!env.RESEND_API_KEY||!env.EMAIL_FROM||!validEmail(env.EMAIL_FROM))return fail('Email OTP delivery is not configured. Contact administrator.',503);
   const ipHash=await sha256(request.headers.get('CF-Connecting-IP')||'local');
   const block=await env.DB.prepare('SELECT attempts,blocked_until FROM login_throttle WHERE ip_hash=?').bind(ipHash).first();
   if(block?.blocked_until>Date.now())return fail('Please try again later',429);
   const u=await env.DB.prepare('SELECT id,recovery_email FROM users WHERE mobile=? AND active=1').bind(b.mobile).first();
   // Generic response prevents account enumeration; include support guidance for unconfigured email.
   if(!u||!validEmail(u.recovery_email))return json({ok:true,message:'If this account has a verified recovery email, an OTP will arrive. Otherwise contact support to add an email.'});
   const recent=await env.DB.prepare('SELECT COUNT(*) AS n FROM password_reset_otps WHERE user_id=? AND created_at>?').bind(u.id,Date.now()-15*60000).first();
   if(recent?.n>=3)return fail('Too many OTP requests. Please try after 15 minutes.',429);
   const otp=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
   const challenge=b64(crypto.getRandomValues(new Uint8Array(24))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
   const hash=await sha256(challenge+':'+otp+':'+u.id);const tokenHash=await sha256(challenge);
   const sent=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:'MLM BILL <'+env.EMAIL_FROM+'>',to:[u.recovery_email],subject:'MLM BILL Password Reset OTP',text:'Your MLM BILL password reset OTP is '+otp+'. It expires in 10 minutes. Never share it.'})});
   if(!sent.ok){console.error('Recovery email provider error',sent.status);return fail('OTP email delivery unavailable. Try later.',503)}
   await env.DB.prepare('INSERT INTO password_reset_otps(token_hash,user_id,otp_hash,expires_at,attempts,created_at) VALUES(?,?,?,?,0,?)').bind(tokenHash,u.id,hash,Date.now()+10*60000,Date.now()).run();
   return json({ok:true,challenge,message:'OTP sent to this account’s recovery email. Valid for 10 minutes.'});
 }
 if(path==='/api/password/reset'&&method==='POST'){
   const b=await readBody(request);
   if(typeof b.challenge!=='string'||b.challenge.length>100||!/^[A-Za-z0-9_-]{30,100}$/.test(b.challenge)||typeof b.otp!=='string'||!/^[0-9]{6}$/.test(b.otp))return fail('Invalid or expired OTP',400);
   if(typeof b.password!=='string'||b.password.length<12||b.password.length>128||b.password!==b.confirmPassword)return fail('Passwords must match and contain 12–128 characters');
   const tokenHash=await sha256(b.challenge);const rec=await env.DB.prepare('SELECT user_id,otp_hash,expires_at,used_at,attempts FROM password_reset_otps WHERE token_hash=?').bind(tokenHash).first();
   if(!rec||rec.used_at||rec.expires_at<Date.now()||rec.attempts>=5)return fail('Invalid or expired OTP',400);
   await env.DB.prepare('UPDATE password_reset_otps SET attempts=attempts+1 WHERE token_hash=? AND used_at IS NULL AND attempts<5').bind(tokenHash).run();
   const match=await sha256(b.challenge+':'+b.otp+':'+rec.user_id);
   if(match!==rec.otp_hash)return fail('Invalid or expired OTP',400);
   const salt=b64(crypto.getRandomValues(new Uint8Array(16))),digest=await hashPassword(b.password,salt);
   // Conditional OTP consumption must succeed once before password update.
   const consumed=await env.DB.prepare('UPDATE password_reset_otps SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>? AND attempts<=5').bind(Date.now(),tokenHash,Date.now()).run();
   if(consumed.meta.changes!==1)return fail('OTP already used or expired',409);
   await env.DB.batch([env.DB.prepare('UPDATE users SET salt=?,password_hash=? WHERE id=?').bind(salt,digest,rec.user_id),env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(rec.user_id)]);
   return json({ok:true,message:'Password reset. Log in using your mobile and new password.'});
 }
 const auth=await authenticate(request,env);if(!auth)return fail('Please sign in',401);
 if(path==='/api/me'&&method==='GET')return json(publicUser(auth));
 if(path==='/api/logout'&&method==='POST'){await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256(cookie(request))).run();return json({ok:true},200,{'set-cookie':'mlm_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'});}
 if(path==='/api/account/recovery-email'&&method==='POST'){
   const b=await readBody(request);
   if(!validEmail(b.email))return fail('Enter valid recovery email');
   if(typeof b.password!=='string')return fail('Current password required',400);
   const u=await env.DB.prepare('SELECT salt,password_hash FROM users WHERE id=?').bind(auth.id).first();
   if(!u||!await verifyPassword(b.password,u.salt,u.password_hash))return fail('Current password incorrect',401);
   await env.DB.prepare('UPDATE users SET recovery_email=? WHERE id=?').bind(b.email.trim().toLowerCase(),auth.id).run();
   return json({ok:true,message:'Recovery email saved for your login account.'});
 }
 if(path==='/api/account/change-password'&&method==='POST'){
   const b=await readBody(request);
   if(typeof b.oldPassword!=='string'||typeof b.newPassword!=='string'||b.newPassword.length<12||b.newPassword.length>128)return fail('Old and new password (12+ chars) required');
   const u=await env.DB.prepare('SELECT salt,password_hash FROM users WHERE id=?').bind(auth.id).first();
   if(!u||!await verifyPassword(b.oldPassword,u.salt,u.password_hash))return fail('Current password incorrect',401);
   const salt=b64(crypto.getRandomValues(new Uint8Array(16))),hash=await hashPassword(b.newPassword,salt);
   await env.DB.batch([env.DB.prepare('UPDATE users SET salt=?,password_hash=? WHERE id=?').bind(salt,hash,auth.id),env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(auth.id)]);
   return json({ok:true,detail:'Password updated. Sign in again.'},200,{'set-cookie':'mlm_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'});
 }
 if(path.startsWith('/api/admin/')){
   if(auth.role!=='superadmin')return fail('Admin only',403);
   if(path==='/api/admin/utr-backfill'&&method==='POST'){
     // One small batch per request. Existing receipts are indexed without rewriting workspace data.
     const b=await readBody(request),offset=Number(b.offset||0);
     if(!Number.isInteger(offset)||offset<0)return fail('Invalid offset');
     const rows=await env.DB.prepare('SELECT id FROM tenants ORDER BY id LIMIT 2 OFFSET ?').bind(offset).all();
     let indexed=0,conflicts=0;
     for(const tenant of rows.results){
       const row=await loadWorkspace(env.DB,tenant.id);if(!row)continue;
       const distinct=new Map(utrEntries(row.data).map(x=>[x.key,x]));
       for(const e of distinct.values()){
         const exists=await env.DB.prepare('SELECT tenant_id,record_number FROM payment_utr_registry WHERE normalized_utr=?').bind(e.key).first();
         if(exists){if(exists.tenant_id!==tenant.id||exists.record_number!==e.ref)conflicts++;continue;}
         await env.DB.prepare('INSERT OR IGNORE INTO payment_utr_registry(normalized_utr,tenant_id,record_type,record_number,operation_id) VALUES(?,?,?,?,?)').bind(e.key,tenant.id,e.kind,e.ref,'historical-backfill').run();indexed++;
       }
     }
     return json({ok:true,indexed,conflicts,nextOffset:offset+rows.results.length,done:rows.results.length<2});
   }
   if(path==='/api/admin/overview'&&method==='GET'){
     const metrics=await env.DB.prepare(`SELECT (SELECT COUNT(*) FROM tenants WHERE deleted_at IS NULL) customers,(SELECT COUNT(*) FROM tenants WHERE deleted_at IS NULL AND status='active' AND license_until>=date('now')) active,(SELECT COUNT(*) FROM tenants WHERE deleted_at IS NULL AND (status='suspended' OR license_until<date('now'))) inactive,(SELECT COALESCE(SUM(amount_paise),0) FROM manual_payments) revenue_paise,(SELECT COUNT(*) FROM users WHERE role='owner' AND active=1 AND NOT EXISTS(SELECT 1 FROM staff_roles r WHERE r.user_id=users.id)) owners,(SELECT COUNT(*) FROM tenants WHERE deleted_at IS NULL AND status='active' AND license_until BETWEEN date('now') AND date('now','+7 days')) expiring_7d,(SELECT COALESCE(SUM(amount_paise),0) FROM manual_payments WHERE paid_on>=date('now','start of month')) month_revenue_paise`).first();return json(metrics);
   }
   if(path==='/api/admin/accounts'&&method==='GET'){
     let query;try{query=buildAccountPage(url.searchParams)}catch(e){return fail(e.message)}
     const cacheKey='accounts:'+url.searchParams.toString().replace(/(?:^|&)fresh=[^&]*/,'');
     if(url.searchParams.get('fresh')!=='1'){
       const cached=pageCacheGet(cacheKey);if(cached)return json(cached,200,{'x-admin-page-cache':'hit'});
     }
     const rows=await env.DB.prepare(query.sql).bind(...query.args).all();
     const result=finishPage(rows.results||[],query.limit);
     pageCacheSet(cacheKey,result);
     return json(result,200,{'x-admin-page-cache':'miss'});
   }
   if(path==='/api/admin/accounts'&&method==='POST'){
     const b=await readBody(request);if(!small(b.name)||!small(b.franchiseName)||!validMobile(b.mobile)||!small(b.ownerName)||typeof b.password!=='string'||b.password.length<12||b.password.length>128||!validDate(b.licenseUntil))return fail('Enter company, franchise, owner, valid 10-digit Indian mobile, password (12+) and license end date');
     if(b.licenseUntil<new Date().toISOString().slice(0,10))return fail('License end date must not be in past');
     const tenantId=id(), ownerId=id(),salt=b64(crypto.getRandomValues(new Uint8Array(16))),ph=await hashPassword(b.password,salt);const ws=emptyWorkspace(b.franchiseName.trim());
     const statements=[env.DB.prepare("INSERT INTO tenants(id,name,franchise_name,status,license_until,plan) VALUES(?,?,?,'active',?,?)").bind(tenantId,b.name.trim(),b.franchiseName.trim(),b.licenseUntil,small(b.plan)?b.plan.trim():'Standard'),env.DB.prepare('INSERT INTO users(id,tenant_id,name,email,mobile,salt,password_hash,role) VALUES(?,?,?,?,?,?,?,?)').bind(ownerId,tenantId,b.ownerName.trim(),internalEmail(ownerId),b.mobile,salt,ph,'owner'),env.DB.prepare('INSERT INTO workspaces(tenant_id,revision,data) VALUES(?,0,?)').bind(tenantId,JSON.stringify(ws)),env.DB.prepare('INSERT INTO license_events(id,tenant_id,action,new_until,actor_id) VALUES(?,?,?,?,?)').bind(id(),tenantId,'created',b.licenseUntil,auth.id)];
     try{await env.DB.batch(statements)}catch(e){if(String(e).includes('UNIQUE'))return fail('Mobile number already registered',409);throw e}clearAdminPageCache();return json({ok:true,tenantId},201);
   }
   // Delete = non-destructive archive, preserving historical billing, payments and audit.
   const deleteMatch=path.match(/^\/api\/admin\/accounts\/([\w-]+)$/);
   if(deleteMatch&&method==='DELETE'){
     const tenantId=deleteMatch[1], b=await readBody(request);
     const t=await env.DB.prepare('SELECT id,name,deleted_at FROM tenants WHERE id=?').bind(tenantId).first();
     if(!t)return fail('Account not found',404);
     if(t.deleted_at)return fail('Account already deleted',409);
     if(b.confirmName!==t.name)return fail('Type the exact account name to confirm deletion',400);
     const reason=String(b.reason||'Deleted by SaaS Administrator').trim().slice(0,250);
     try{
       await env.DB.batch([
         env.DB.prepare("UPDATE tenants SET status='suspended',deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND deleted_at IS NULL").bind(tenantId),
         env.DB.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE tenant_id=?)').bind(tenantId),
         // Free mobiles so a later customer can register, but keep all ledger rows and audit.
         env.DB.prepare('UPDATE users SET active=0,mobile=NULL WHERE tenant_id=?').bind(tenantId),
         env.DB.prepare('INSERT INTO license_events(id,tenant_id,action,notes,actor_id) VALUES(?,?,?,?,?)')
           .bind(id(),tenantId,'deleted',reason,auth.id)
       ]);
     }catch(e){if(String(e).includes('UNIQUE'))return fail('Account already deleted',409);throw e;}
     clearAdminPageCache();return json({ok:true,archived:true,detail:'Login disabled; account and historical records retained for audit.'});
   }
   const match=path.match(/^\/api\/admin\/accounts\/([\w-]+)\/(renew|status|payment|password|mobile)$/);
   if(match&&method==='POST'){
     const tenantId=match[1],action=match[2];const t=await env.DB.prepare('SELECT * FROM tenants WHERE id=?').bind(tenantId).first();if(!t||t.deleted_at)return fail('Account not found or deleted',404);const b=await readBody(request);
     clearAdminPageCache();
     if(action==='renew'){
       if(!validDate(b.licenseUntil))return fail('Invalid license date');if(b.licenseUntil<t.license_until)return fail('Renewal cannot shorten license');
       await env.DB.batch([env.DB.prepare("UPDATE tenants SET license_until=?,status='active',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(b.licenseUntil,tenantId),env.DB.prepare('INSERT INTO license_events(id,tenant_id,action,previous_until,new_until,notes,actor_id) VALUES(?,?,?,?,?,?,?)').bind(id(),tenantId,'renew',t.license_until,b.licenseUntil,String(b.notes||'').slice(0,300),auth.id)]);return json({ok:true});
     }
     if(action==='status'){
       if(!['active','suspended'].includes(b.status))return fail('Invalid status');await env.DB.batch([env.DB.prepare('UPDATE tenants SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(b.status,tenantId),env.DB.prepare('INSERT INTO license_events(id,tenant_id,action,notes,actor_id) VALUES(?,?,?,?,?)').bind(id(),tenantId,b.status,String(b.notes||'').slice(0,300),auth.id)]);return json({ok:true});
     }
     if(action==='mobile'){
       if(!validMobile(b.mobile))return fail('Enter a valid Indian 10-digit mobile number');
       const owner=await env.DB.prepare("SELECT u.id,u.mobile FROM users u WHERE u.tenant_id=? AND u.role='owner' AND NOT EXISTS(SELECT 1 FROM staff_roles r WHERE r.user_id=u.id) LIMIT 1").bind(tenantId).first();
       if(!owner)return fail('Account owner not found',404);
       if(owner.mobile===b.mobile)return json({ok:true});
       const duplicate=await env.DB.prepare('SELECT id FROM users WHERE mobile=?').bind(b.mobile).first();
       if(duplicate&&duplicate.id!==owner.id)return fail('Mobile number already registered',409);
       try{await env.DB.batch([
         env.DB.prepare('UPDATE users SET mobile=? WHERE id=?').bind(b.mobile,owner.id),
         env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(owner.id),
         env.DB.prepare('INSERT INTO license_events(id,tenant_id,action,notes,actor_id) VALUES(?,?,?,?,?)').bind(id(),tenantId,'mobile_changed','Owner login mobile updated; existing sessions revoked',auth.id)
       ])}catch(e){if(String(e).includes('UNIQUE'))return fail('Mobile number already registered',409);throw e}
       return json({ok:true});
     }
     if(action==='password'){
       if(typeof b.password!=='string'||b.password.length<12||b.password.length>128)return fail('New password must have 12–128 characters');
       const owner=await env.DB.prepare("SELECT u.id FROM users u WHERE u.tenant_id=? AND u.role='owner' AND NOT EXISTS(SELECT 1 FROM staff_roles r WHERE r.user_id=u.id) LIMIT 1").bind(tenantId).first();
       if(!owner)return fail('Account owner not found',404);
       const salt=b64(crypto.getRandomValues(new Uint8Array(16))),hash=await hashPassword(b.password,salt);
       await env.DB.batch([
         env.DB.prepare('UPDATE users SET salt=?,password_hash=? WHERE id=?').bind(salt,hash,owner.id),
         env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(owner.id),
         env.DB.prepare('INSERT INTO license_events(id,tenant_id,action,notes,actor_id) VALUES(?,?,?,?,?)').bind(id(),tenantId,'password_reset','Owner password reset, sessions revoked',auth.id)
       ]);return json({ok:true});
     }
     if(action==='payment'){
       const paise=Math.round(Number(b.amount)*100);if(!Number.isSafeInteger(paise)||paise<=0||paise>1e11||!validDate(b.paidOn)||!small(b.method,80))return fail('Invalid payment amount / date / method');
       const paymentId=id(),reference=String(b.reference||'').trim().toUpperCase();
       const bankMode=['Bank','UPI'].includes(b.method.trim());
       if(bankMode){
         if(!/^[A-Z0-9_\-/.]{5,90}$/.test(reference))return fail('Bank/UPI payment requires a valid UTR');
         const existing=await env.DB.prepare('SELECT record_type,record_number FROM payment_utr_registry WHERE normalized_utr=?').bind(reference).first();
         if(existing)return fail(`UTR Already Used - ${existing.record_type} ${existing.record_number}`,409);
       }
       const statements=[env.DB.prepare('INSERT INTO manual_payments(id,tenant_id,amount_paise,method,reference,notes,paid_on,recorded_by) VALUES(?,?,?,?,?,?,?,?)').bind(paymentId,tenantId,paise,b.method.trim(),reference,String(b.notes||'').slice(0,300),b.paidOn,auth.id)];
       if(bankMode)statements.push(env.DB.prepare('INSERT INTO payment_utr_registry(normalized_utr,tenant_id,record_type,record_number,operation_id) VALUES(?,?,?,?,?)').bind(reference,tenantId,'SaaS Payment Receipt',paymentId,paymentId));
       try{await env.DB.batch(statements)}catch(e){if(String(e).includes('UNIQUE'))return fail('UTR Already Used - payment reference is already registered',409);throw e}
       return json({ok:true});
     }
   }
   if(path==='/api/admin/diagnostics'&&method==='GET'){
   // Read-only deployment readiness check. Never return secrets or customer data.
   let registryReady=false,migration0004=false;
   try{await env.DB.prepare('SELECT normalized_utr FROM payment_utr_registry LIMIT 1').all();registryReady=true}catch(e){console.error('UTR schema check failed',e)}
   try{const r=await env.DB.prepare("SELECT name FROM d1_migrations WHERE name='0004_global_utr_registry.sql' LIMIT 1").first();migration0004=!!r}catch(e){console.error('D1 migration audit query failed',e)}
   return json({ok:registryReady&&migration0004,bankPaymentReady:registryReady&&migration0004,
     migration0004Applied:migration0004,registryTableFound:registryReady,
     requiredMigration:'0004_global_utr_registry.sql',
     remediation:'In the Admin project (correct D1 UUID): npx wrangler d1 migrations apply mlm-franchise-saas --remote'},registryReady&&migration0004?200:503);
 }
 if(path==='/api/admin/payments'&&method==='GET'){
   let query;try{query=buildPaymentPage(url.searchParams)}catch(e){return fail(e.message)}
   const key='payments:'+url.searchParams.toString().replace(/(?:^|&)fresh=[^&]*/,'');
   if(url.searchParams.get('fresh')!=='1'){
     const cached=pageCacheGet(key);if(cached)return json(cached,200,{'x-admin-page-cache':'hit'});
   }
   const rows=await env.DB.prepare(query.sql).bind(...query.args).all();
   const result=finishPage(rows.results||[],query.limit);pageCacheSet(key,result);
   return json(result,200,{'x-admin-page-cache':'miss'});
 }
   return fail('Endpoint not found',404);
 }
 if(!['owner','manager','cashier'].includes(auth.role)||!auth.tenant_id)return fail('Franchise account required',403);
 if(!isLicensed(auth))return fail('License expired or suspended; contact SaaS Administrator',403);
 if(path==='/api/files'&&method==='POST'){
   if(!env.FILES)return fail('File storage is not configured',503);
   const purpose=request.headers.get('x-file-purpose');const type=request.headers.get('content-type');
   if((['logo','signature'].includes(purpose)&&auth.role!=='owner')||(purpose==='receipt'&&!['owner'].includes(auth.role)&&!['sale.create','dues.receive','advance.receive','purchase.receive'].some(act=>allowed(auth.role,act,auth.permissions_json==null?null:JSON.parse(auth.permissions_json)))))return fail('Not permitted to upload this file',403);
   if(!['receipt','logo','signature'].includes(purpose)||!['image/png','image/jpeg','image/webp','application/pdf'].includes(type)||(['logo','signature'].includes(purpose)&&type==='application/pdf'))return fail('Unsupported file type');
   const length=Number(request.headers.get('content-length')||0);
   if(length>3_000_000)return fail('File exceeds 3 MB',413);
   const buffer=await request.arrayBuffer();if(!buffer.byteLength||buffer.byteLength>3_000_000)return fail('Empty or oversized file',413);
   const bytes=new Uint8Array(buffer);const ok=type==='image/png'?bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71:type==='image/jpeg'?bytes[0]===255&&bytes[1]===216:type==='image/webp'?String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP':String.fromCharCode(...bytes.slice(0,5))==='%PDF-';
   if(!ok)return fail('File does not match selected type');
   const fileId=id(),key=`${auth.tenant_id}/${fileId}`;
   await env.FILES.put(key,buffer,{httpMetadata:{contentType:type},customMetadata:{purpose,actor:auth.id}});
   return json({ok:true,fileId,url:'/api/files/'+fileId},201);
 }
 const fileMatch=path.match(/^\/api\/files\/([0-9a-f-]{36})$/i);
 if(fileMatch&&method==='GET'){
   if(!env.FILES)return fail('File storage is not configured',503);
   const file=await env.FILES.get(`${auth.tenant_id}/${fileMatch[1]}`);
   if(!file)return fail('File not found',404);
   if(file.customMetadata?.purpose==='receipt'&&auth.role!=='owner'&&!['view.sale','view.dues','view.advance','view.purchase','view.finance'].some(act=>allowed(auth.role,act,auth.permissions_json==null?null:JSON.parse(auth.permissions_json))))return fail('Not permitted to view receipts',403);
   const type=file.httpMetadata?.contentType||'application/octet-stream';
   return new Response(file.body,{headers:{'content-type':type,'cache-control':'private, no-store','content-disposition':type==='application/pdf'?'attachment; filename="receipt.pdf"':'inline','x-content-type-options':'nosniff'}});
 }

 // Create/revoke invoice links only for authenticated franchise users permitted to view invoices.
 if(path==='/api/invoice-shares'&&method==='POST'){
   const grants=auth.permissions_json==null?null:JSON.parse(auth.permissions_json);
   if(!['view.sale','sale.create','sale.edit'].some(a=>allowed(auth.role,a,grants)))return fail('Not permitted to share invoices',403);
   const body=await readBody(request);
   if(!small(body.invoiceId,90))return fail('Invoice number required');
   // Only read invoice shards, not the entire franchise workspace for each share.
   const rows=await env.DB.prepare("SELECT data FROM workspace_sections WHERE tenant_id=? AND section_key LIKE 'invoices:%'")
     .bind(auth.tenant_id).all();
   let found=rows.results.some(r=>{try{return JSON.parse(r.data).some(i=>i.id===body.invoiceId)}catch{return false}});
   if(rows.results.length===0){const legacy=await env.DB.prepare('SELECT data FROM workspaces WHERE tenant_id=?').bind(auth.tenant_id).first();
     found=!!legacy&&(JSON.parse(legacy.data).invoices||[]).some(i=>i.id===body.invoiceId);}
   if(!found)return fail('Invoice not found',404);
   const secret=b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
   const expires=Date.now()+PUBLIC_INVOICE_TTL_MS;
   // invoice_share_links.created_by/created_at is the durable creation audit record.
   try{await env.DB.prepare('INSERT INTO invoice_share_links(token_hash,tenant_id,invoice_id,created_by,expires_at) VALUES(?,?,?,?,?)')
     .bind(await sha256(secret),auth.tenant_id,body.invoiceId,auth.id,expires).run()}catch(e){if(/no such table.*invoice_share_links/i.test(String(e)))return fail('Invoice sharing is not initialized. Admin must apply D1 migration 0006.',503);throw e}
   return json({token:secret,expiresAt:new Date(expires).toISOString()},201);
 }
 if(path==='/api/invoice-shares/revoke'&&method==='POST'){
   const grants=auth.permissions_json==null?null:JSON.parse(auth.permissions_json);
   if(!['view.sale','sale.create','sale.edit'].some(a=>allowed(auth.role,a,grants)))return fail('Not permitted',403);
   const body=await readBody(request);if(!validInvoiceToken(body.token))return fail('Invalid link token');
   const hash=await sha256(body.token);
   const r=await env.DB.prepare('UPDATE invoice_share_links SET revoked_at=CURRENT_TIMESTAMP,revoked_by=? WHERE token_hash=? AND tenant_id=? AND revoked_at IS NULL')
     .bind(auth.id,hash,auth.tenant_id).run();
   return json({ok:true,revoked:r.meta?.changes===1});
 }
 if(path==='/api/workspace'&&method==='GET'){
   const row=await loadWorkspace(env.DB,auth.tenant_id);
   if(!row)return fail('Workspace unavailable',404);
   return json({revision:row.revision,data:workspaceForStaff(row.data,auth)},200,{'x-workspace-revision':String(row.revision)});
 }
 if(path==='/api/audit'&&method==='GET'){
   if(!allowed(auth.role,'view.audit',auth.permissions_json==null?null:JSON.parse(auth.permissions_json)))return fail('Not permitted',403);
   const rows=await env.DB.prepare('SELECT action,detail,occurred_at,actor_id FROM app_audit WHERE tenant_id=? ORDER BY occurred_at DESC LIMIT 500').bind(auth.tenant_id).all();return json(rows.results);
 }
 if(path==='/api/command'&&method==='POST'){
   const b=await readBody(request);
   if(!Number.isSafeInteger(b.revision)||b.revision<0||typeof b.action!=='string'||typeof b.operationId!=='string'||!/^[a-z0-9-]{10,100}$/i.test(b.operationId))return fail('Invalid action or revision');
   let activeGrants=null;
   if(auth.permissions_json!==null&&auth.permissions_json!==undefined){
     try{activeGrants=normalizeStaffGrants(JSON.parse(auth.permissions_json))}catch{return fail('Invalid staff permissions; ask your owner to update access.',403)}
   }
   if(!allowed(auth.role,b.action,activeGrants))return fail('Not permitted for this action',403);
   const row=await loadWorkspace(env.DB,auth.tenant_id);
   if(!row)return fail('Workspace unavailable',404);
   if(row.revision!==b.revision)return fail('Workspace modified in another session. Refresh to get latest records.',409);
   const payload=b.payload||{};
   let staffUser=null;
   if(b.action==='staff.create'){
     if(!validMobile(payload.mobile)||!small(payload.name)||!['manager','cashier'].includes(payload.role)||typeof payload.password!=='string'||payload.password.length<12||payload.password.length>128)return fail('Staff needs name, valid 10-digit Indian mobile, role and password (12+ chars)');
     if(await env.DB.prepare('SELECT id FROM users WHERE mobile=?').bind(payload.mobile).first())return fail('Mobile number already registered',409);
     staffUser={id:id(),mobile:payload.mobile,name:payload.name.trim(),role:payload.role,salt:b64(crypto.getRandomValues(new Uint8Array(16)))};
     staffUser.password_hash=await hashPassword(payload.password,staffUser.salt);
     payload.staffId=staffUser.id;
   }
   if(b.action==='staff.mobile'){
     if(!validMobile(payload.mobile))return fail('Enter valid Indian 10-digit mobile number');
     const member=await env.DB.prepare('SELECT u.id FROM users u JOIN staff_roles r ON r.user_id=u.id WHERE u.id=? AND u.tenant_id=?').bind(payload.staffId,auth.tenant_id).first();
     if(!member)return fail('Staff not found',404);
     const duplicate=await env.DB.prepare('SELECT id FROM users WHERE mobile=?').bind(payload.mobile).first();
     if(duplicate&&duplicate.id!==payload.staffId)return fail('Mobile number already registered',409);
   }
   let updated;
   try{updated=executeCommand(row.data,b.action,payload,{id:auth.id,name:auth.name,role:auth.role,permissions:activeGrants})}catch(e){if(e instanceof BusinessError)return fail(e.message,e.status);throw e}
   // New bank references are globally unique across all licensed franchises.
   // The unique registry insert shares the same D1 transaction as the billing write.
   const beforeKeys=new Set(utrEntries(row.data).map(x=>x.key));
   const afterEntries=utrEntries(updated.data);
   const newUtrs=[...new Map(afterEntries.filter(x=>!beforeKeys.has(x.key)).map(x=>[x.key,x])).values()];
   for(const e of newUtrs){
     let already;
     try{already=await env.DB.prepare('SELECT record_type,record_number FROM payment_utr_registry WHERE normalized_utr=?').bind(e.key).first()}
     catch(error){
       if(/no such table.*payment_utr_registry/i.test(String(error)))return fail('Bank UTR verification is not initialized. Admin must apply D1 migration 0004 before collecting bank payments. No payment was saved.',503);
       console.error('UTR lookup failed',error);
       return fail('Bank reference verification is temporarily unavailable; no payment was saved. Contact administrator.',503);
     }
     if(already)return fail(`UTR Already Used - ${already.record_type} ${already.record_number}`,409);
   }
   let newParts,delta;
   try{newParts=explodeWorkspace(updated.data);delta=changedSections(row.parts,newParts)}catch(e){return fail(e.message,413)}
   if(delta.writes.length+delta.removes.length>900)return fail('Too many updates in one transaction; contact administrator',413);
   const t=auth.tenant_id,op=b.operationId;
   const statements=[
     env.DB.prepare('INSERT INTO operation_log(tenant_id,op_id,expected_revision,actor_id,action) VALUES(?,?,?,?,?)').bind(t,op,b.revision,auth.id,b.action),
     env.DB.prepare("UPDATE workspaces SET data='{}',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND revision=? AND EXISTS(SELECT 1 FROM tenants WHERE id=? AND status='active' AND license_until>=date('now'))").bind(t,b.revision,t)
   ];
   for(const e of newUtrs)statements.push(env.DB.prepare('INSERT INTO payment_utr_registry(normalized_utr,tenant_id,record_type,record_number,operation_id) VALUES(?,?,?,?,?)').bind(e.key,t,e.kind,e.ref,op));
   for(const x of delta.writes)statements.push(env.DB.prepare('INSERT INTO workspace_sections(tenant_id,section_key,data) VALUES(?,?,?) ON CONFLICT(tenant_id,section_key) DO UPDATE SET data=excluded.data,updated_at=CURRENT_TIMESTAMP').bind(t,x.key,x.data));
   for(const key of delta.removes)statements.push(env.DB.prepare('DELETE FROM workspace_sections WHERE tenant_id=? AND section_key=?').bind(t,key));

   statements.push(env.DB.prepare('INSERT INTO app_audit(id,tenant_id,actor_id,action,detail,occurred_at,op_id) VALUES(?,?,?,?,?,?,?)').bind(id(),t,auth.id,b.action,updated.detail,new Date().toISOString(),op));
   if(staffUser)statements.push(env.DB.prepare('INSERT INTO users(id,tenant_id,name,email,mobile,salt,password_hash,role) VALUES(?,?,?,?,?,?,?,?)').bind(staffUser.id,t,staffUser.name,internalEmail(staffUser.id),staffUser.mobile,staffUser.salt,staffUser.password_hash,'owner'));
   if(staffUser){
     const grants=payload.permissions===undefined?null:JSON.stringify(normalizeStaffGrants(payload.permissions));
     statements.push(env.DB.prepare('INSERT INTO staff_roles(user_id,role,permissions_json) VALUES(?,?,?)').bind(staffUser.id,staffUser.role,grants));
   }
   if(b.action==='staff.permissions'){
     let grants;try{grants=normalizeStaffGrants(payload.permissions)}catch{return fail('Invalid permission selection',400)}
     statements.push(env.DB.prepare('UPDATE staff_roles SET permissions_json=? WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND tenant_id=?)').bind(JSON.stringify(grants),payload.staffId,payload.staffId,t));
   }
   if(b.action==='staff.mobile'){
     statements.push(env.DB.prepare('UPDATE users SET mobile=? WHERE id=? AND tenant_id=? AND id IN (SELECT user_id FROM staff_roles)').bind(payload.mobile,payload.staffId,t));
     statements.push(env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(payload.staffId));
   }
   if(b.action==='staff.status')statements.push(env.DB.prepare("UPDATE users SET active=? WHERE id=? AND tenant_id=? AND id IN (SELECT user_id FROM staff_roles)").bind(payload.active===true?1:0,payload.staffId,t));
   try{await env.DB.batch(statements)}catch(e){const message=String(e);if(/no such table.*payment_utr_registry/i.test(message))return fail('Bank UTR verification is not initialized. Apply D1 migration 0004. No payment was saved.',503);if(message.includes('UNIQUE constraint failed: payment_utr_registry'))return fail('UTR Already Used - reference is registered in another payment. Refresh and check its record.',409);if(message.includes('payment_utr_registry')){console.error('UTR registry write failed',e);return fail('Bank payment reference could not be verified. No payment was saved.',503);}if(message.includes('UNIQUE constraint failed: users.mobile'))return fail('Mobile number already registered',409);if(message.includes('workspace_revision_conflict')||message.includes('UNIQUE'))return fail('Conflict: this action was already processed or workspace changed; reload',409);throw e}
   return json({ok:true,revision:b.revision+1,data:workspaceForStaff(updated.data,auth),result:updated.result});
 }
 if(path==='/api/staff'&&method==='GET'){
   if(auth.role!=='owner')return fail('Owner only',403);
   const rows=await env.DB.prepare("SELECT u.id,u.name,u.mobile,r.role,r.permissions_json,u.active,u.created_at FROM users u JOIN staff_roles r ON r.user_id=u.id WHERE u.tenant_id=? ORDER BY u.created_at DESC").bind(auth.tenant_id).all();return json(rows.results);
 }
 return fail('Endpoint not found',404);
}
export default {async fetch(request,env){try{const r=await respond(request,env);const h=new Headers(r.headers);for(const [k,v] of Object.entries(security))h.set(k,v);if(new URL(request.url).pathname.startsWith('/api/public/invoice/'))h.set('referrer-policy','no-referrer');return new Response(r.body,{status:r.status,headers:h});}catch(e){console.error('worker error',e);return fail('Request failed; check server logs',500);}}};
