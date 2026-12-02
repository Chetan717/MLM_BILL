import {decodeCursor,finishPage,pageSize} from './admin-lists.js';
const stages=['new','contacted','interested','demo','follow_up','lost','pending','paid'];
const editable=stages.slice(0,6);
const day=()=>new Date().toISOString().slice(0,10);
const str=(v,max=200)=>typeof v==='string'?v.trim().slice(0,max):'';
const mobile=v=>String(v??'').trim().replace(/^\+91\s*/,'').replace(/[\s()-]/g,'');
const validMobile=v=>/^[6-9]\d{9}$/.test(v);
const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const validPassword=v=>typeof v==='string'&&v.length>=12&&v.length<=128;
const validEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)&&v.length<=190;
const coupon=v=>str(v,40).toUpperCase();
const changes=r=>Number(r?.meta?.changes??r?.changes??0);
const tokenOf=req=>(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('mlm_marketing='))?.slice(14)||'';
const safeAgent=a=>({id:a.id,name:a.name,email:a.email,coupon:a.coupon,commission_bps:a.commission_bps,active:a.active});
class InputError extends Error{constructor(message,status=400){super(message);this.status=status;}}
const bad=(message,status)=>{throw new InputError(message,status)};
function leadInput(b){const result={name:str(b.name),company:str(b.company),mobile:mobile(b.mobile),address:str(b.address,600),source_sr:str(String(b.source_sr??''),40)};if(!result.name||!result.company||!validMobile(result.mobile))bad('Name, company and valid 10-digit Indian mobile required');return result;}
function pageQuery(params,where,args,alias='l'){
 const limit=pageSize(params.get('limit'));let c;try{c=decodeCursor(params.get('cursor'))}catch{bad('Invalid page cursor')}
 if(c){where.push(`(${alias}.created_at < ? OR (${alias}.created_at = ? AND ${alias}.id < ?))`);args.push(c.created_at,c.created_at,c.id)}
 return {limit,suffix:`${where.length?' WHERE '+where.join(' AND '):''} ORDER BY ${alias}.created_at DESC,${alias}.id DESC LIMIT ?`,args:[...args,limit+1]};
}
function leadFilters(params,where,args,agent){
 if(agent){where.push('l.agent_id=?');args.push(agent)}
 const stage=params.get('stage');if(stage&&stage!=='all'){if(!stages.includes(stage))bad('Invalid stage');where.push('l.stage=?');args.push(stage)}
 if(params.get('due')==='1'){where.push("l.next_followup IS NOT NULL AND l.next_followup<=? AND l.stage NOT IN ('paid','pending','lost')");args.push(day())}
 const q=str(params.get('q'),70);if(q){if(/^\d+$/.test(q)){where.push('l.mobile GLOB ?');args.push(q+'*')}else{const p=q.replace(/[\\%_]/g,'\\$&')+'%';where.push("(l.name LIKE ? ESCAPE '\\' OR l.company LIKE ? ESCAPE '\\')");args.push(p,p)}}
}
export async function marketingRoute(req,env,admin,h){
 const {json,fail,readBody,sha256,b64,hashPassword,verifyPassword,passwordDigest,emptyWorkspace,clearAdminPageCache}=h;
 const db=env.DB,url=new URL(req.url),path=url.pathname,method=req.method;
 const isAdmin=path.startsWith('/api/admin/marketing/');const route=path.replace(isAdmin?'/api/admin/marketing':'/api/marketing','');
 const stmt=(sql,...args)=>db.prepare(sql).bind(...args),first=(sql,...args)=>stmt(sql,...args).first(),run=(sql,...args)=>stmt(sql,...args).run();
 const all=async(sql,...args)=>(await stmt(sql,...args).all()).results||[];
 const uid=()=>crypto.randomUUID();const body=()=>readBody(req);
 const password=async p=>{if(!validPassword(p))bad('Password must have 12–128 characters');const salt=b64(crypto.getRandomValues(new Uint8Array(16)));return [salt,await hashPassword(p,salt)]};
 const page=async(select,where,args,alias)=>{const q=pageQuery(url.searchParams,where,args,alias);return json(finishPage(await all(select+q.suffix,...q.args),q.limit))};
 try{
  if(isAdmin&&admin?.role!=='superadmin')return fail('Admin only',403);
  if(!isAdmin&&route==='/login'&&method==='POST'){
   const b=await body(),email=str(b.email,190).toLowerCase();if(!validEmail(email)||typeof b.password!=='string'||b.password.length>256)return fail('Invalid credentials',401);
   const ip=await sha256('marketing:'+ (req.headers.get('CF-Connecting-IP')||'local'));
   const lim=await first('SELECT * FROM login_throttle WHERE ip_hash=?',ip),now=Date.now();if(lim?.blocked_until>now)return fail('Too many attempts. Try later.',429);
   const a=await first('SELECT * FROM marketing_agents WHERE email=?',email);let match=false;
   if(a)match=await verifyPassword(b.password,a.salt,a.password_hash);else await passwordDigest(b.password,b64(new Uint8Array(16)));
   if(!a||!a.active||!match){await run(`INSERT INTO login_throttle(ip_hash,attempts,window_start,blocked_until) VALUES(?,1,?,0) ON CONFLICT(ip_hash) DO UPDATE SET attempts=CASE WHEN window_start>? THEN attempts+1 ELSE 1 END,blocked_until=CASE WHEN window_start>? AND attempts+1>=8 THEN ? ELSE 0 END,window_start=CASE WHEN window_start>? THEN window_start ELSE ? END`,ip,now,now-900000,now-900000,now+900000,now-900000,now);return fail('Invalid credentials',401)}
   if(lim)await run('DELETE FROM login_throttle WHERE ip_hash=?',ip);
   const raw=b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
   await run('INSERT INTO marketing_sessions(token_hash,agent_id,expires_at) VALUES(?,?,?)',await sha256(raw),a.id,now+28800000);
   return json({user:safeAgent(a)},200,{'set-cookie':`mlm_marketing=${raw}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=28800`});
  }
  let a=null;
  if(!isAdmin){const raw=tokenOf(req);if(!/^[\w-]{43}$/.test(raw))return fail('Please sign in',401);
   a=await first('SELECT a.* FROM marketing_sessions s JOIN marketing_agents a ON a.id=s.agent_id WHERE s.token_hash=? AND s.expires_at>? AND a.active=1',await sha256(raw),Date.now());if(!a)return fail('Please sign in',401);
   if(route==='/me'&&method==='GET')return json({user:safeAgent(a)});
   if(route==='/logout'&&method==='POST'){await run('DELETE FROM marketing_sessions WHERE token_hash=?',await sha256(raw));return json({ok:true},200,{'set-cookie':'mlm_marketing=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'})}
  }
  if(route==='/summary'&&method==='GET'){
   if(isAdmin)return json(await first('SELECT COALESCE(SUM(leads),0) leads,COALESCE(SUM(pending),0) pending,COALESCE(SUM(paid),0) paid,COALESCE(SUM(revenue_paise),0) revenue_paise,COALESCE(SUM(commission_paise),0) commission_paise FROM marketing_metrics'));
   return json(await first('SELECT leads,pending,paid,revenue_paise,commission_paise FROM marketing_metrics WHERE agent_id=?',a.id));
  }
  if(isAdmin&&route==='/agents'&&method==='GET')return await page('SELECT a.id,a.name,a.email,a.active,a.coupon,a.commission_bps,a.created_at,m.leads,m.pending,m.paid,m.revenue_paise,m.commission_paise FROM marketing_agents a JOIN marketing_metrics m ON m.agent_id=a.id',[],[],'a');
  const agentMatch=route.match(/^\/agents\/([\w-]+)$/);
  if(isAdmin&&((route==='/agents'&&method==='POST')||(agentMatch&&method==='PUT'))){
   const b=await body(),name=str(b.name),email=str(b.email,190).toLowerCase(),code=coupon(b.coupon),bps=Math.round(Number(b.commissionPercent)*100);
   if(!name||!validEmail(email)||! /^[A-Z0-9_-]{3,40}$/.test(code)||b.commissionPercent===''||b.commissionPercent==null||!Number.isInteger(bps)||bps<0||bps>10000)bad('Name, email, coupon (3–40 letters/numbers), commission 0–100% required');
   if(!agentMatch){const [salt,hash]=await password(b.password);const id=uid();await run('INSERT INTO marketing_agents(id,name,email,coupon,commission_bps,salt,password_hash,active) VALUES(?,?,?,?,?,?,?,?)',id,name,email,code,bps,salt,hash,b.active===false?0:1);return json({ok:true,id},201)}
   const id=agentMatch[1],prev=await first('SELECT id,email,active FROM marketing_agents WHERE id=?',id);if(!prev)bad('Agent not found',404);
   const active=b.active===false?0:1,statements=[];
   if(b.password){const [salt,hash]=await password(b.password);statements.push(stmt('UPDATE marketing_agents SET name=?,email=?,coupon=?,commission_bps=?,active=?,salt=?,password_hash=? WHERE id=?',name,email,code,bps,active,salt,hash,id))}
   else statements.push(stmt('UPDATE marketing_agents SET name=?,email=?,coupon=?,commission_bps=?,active=? WHERE id=?',name,email,code,bps,active,id));
   if(b.password||!active||email!==prev.email)statements.push(stmt('DELETE FROM marketing_sessions WHERE agent_id=?',id));await db.batch(statements);return json({ok:true});
  }
  if(route==='/plans'&&method==='GET'){
   if(!isAdmin)return json({items:await all('SELECT id,name,price_paise,duration_days FROM marketing_plans WHERE active=1 ORDER BY name LIMIT 50')});
   return await page('SELECT p.* FROM marketing_plans p',[],[],'p');
  }
  const planMatch=route.match(/^\/plans\/([\w-]+)$/);
  if(isAdmin&&((route==='/plans'&&method==='POST')||(planMatch&&method==='PUT'))){
   const b=await body(),name=str(b.name),price=Math.round(Number(b.price)*100),duration=Number(b.durationDays),active=b.active===false?0:1;
   if(!name||!Number.isSafeInteger(price)||price<=0||price>1e11||!Number.isInteger(duration)||duration<1||duration>3650)bad('Valid name, price and duration (1–3650 days) required');
   if(planMatch){const r=await run('UPDATE marketing_plans SET name=?,price_paise=?,duration_days=?,active=? WHERE id=?',name,price,duration,active,planMatch[1]);if(!changes(r))bad('Plan not found',404)}else await run('INSERT INTO marketing_plans(id,name,price_paise,duration_days,active) VALUES(?,?,?,?,?)',uid(),name,price,duration,active);
   return json({ok:true});
  }
  if(route==='/leads'&&method==='GET'){
   const w=[],args=[];leadFilters(url.searchParams,w,args,isAdmin?url.searchParams.get('agent'):a.id);
   return await page('SELECT l.*,a.name agent_name FROM marketing_leads l JOIN marketing_agents a ON a.id=l.agent_id',w,args,'l');
  }
  if(!isAdmin&&route==='/leads'&&method==='POST'){
   const b=leadInput(await body()),id=uid();await run('INSERT INTO marketing_leads(id,agent_id,name,company,mobile,address,source_sr) VALUES(?,?,?,?,?,?,?)',id,a.id,b.name,b.company,b.mobile,b.address,b.source_sr);return json({ok:true,id},201);
  }
  if(!isAdmin&&route==='/leads/import'&&method==='POST'){
   const b=await body();if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>50)bad('Import 1–50 rows per request');
   const valid=[],errors=[];b.rows.forEach((r,i)=>{try{valid.push({i,b:leadInput(r||{})})}catch(e){errors.push({row:i+1,error:e.message})}});
   const results=valid.length?await db.batch(valid.map(({b})=>stmt('INSERT INTO marketing_leads(id,agent_id,name,company,mobile,address,source_sr) VALUES(?,?,?,?,?,?,?) ON CONFLICT(mobile) DO NOTHING',uid(),a.id,b.name,b.company,b.mobile,b.address,b.source_sr))):[];
   let imported=0,duplicates=0;results.forEach((r,i)=>{if(changes(r))imported++;else{duplicates++;errors.push({row:valid[i].i+1,error:'Mobile already exists'})}});return json({imported,duplicates,invalid:b.rows.length-valid.length,errors});
  }
  const leadMatch=route.match(/^\/leads\/([\w-]+)(?:\/(notes|convert|assign))?$/);
  if(leadMatch){const [_,id,action]=leadMatch;const l=await first('SELECT * FROM marketing_leads WHERE id=?'+(isAdmin?'':' AND agent_id=?'),id,...(isAdmin?[]:[a.id]));if(!l)bad('Lead not found',404);
   if(!action&&method==='GET')return json(l);
   if(!action&&method==='PUT'&&!isAdmin){const b=await body(),v=leadInput(b),stage=b.stage,follow=b.next_followup||null;if(!editable.includes(stage)||follow&&!validDate(follow))bad('Invalid stage or follow-up date');
    const r=await run("UPDATE marketing_leads SET name=?,company=?,mobile=?,address=?,source_sr=?,stage=?,next_followup=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND agent_id=? AND stage NOT IN ('pending','paid')",v.name,v.company,v.mobile,v.address,v.source_sr,stage,follow,id,a.id);if(!changes(r))bad('Lead locked during/after conversion',409);return json({ok:true})}
   if(action==='assign'&&method==='POST'&&isAdmin){const b=await body(),agent=await first('SELECT id FROM marketing_agents WHERE id=? AND active=1',str(b.agentId,80));if(!agent)bad('Active agent not found',404);const r=await run("UPDATE marketing_leads SET agent_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND stage NOT IN ('pending','paid')",agent.id,id);if(!changes(r))bad('Pending or paid lead cannot be reassigned',409);return json({ok:true})}
   if(action==='notes'&&method==='GET')return await page('SELECT n.id,n.note,n.created_at,a.name agent_name FROM marketing_notes n JOIN marketing_agents a ON a.id=n.agent_id',['n.lead_id=?'],[id],'n');
   if(action==='notes'&&method==='POST'&&!isAdmin){const b=await body(),note=str(b.note,2000);if(!note)bad('Note required');const r=await run('INSERT INTO marketing_notes(id,lead_id,agent_id,note) SELECT ?,id,agent_id,? FROM marketing_leads WHERE id=? AND agent_id=?',uid(),note,id,a.id);if(!changes(r))bad('Lead no longer assigned to you',409);return json({ok:true},201)}
   if(action==='convert'&&method==='POST'&&!isAdmin){const b=await body(),code=coupon(b.coupon),method=str(b.method,20),ref=str(b.reference,90).toUpperCase(),franchise=str(b.franchiseName),p=await first('SELECT * FROM marketing_plans WHERE id=? AND active=1',str(b.planId,80));
    if(!p||code!==a.coupon||!franchise||!['Cash','Bank','UPI'].includes(method)||!ref||(method!=='Cash'&&!/^[A-Z0-9_\-/.]{5,90}$/.test(ref)))bad('Active plan, your coupon, franchise, payment method and reference required');
    if(await first('SELECT id FROM users WHERE mobile=?',l.mobile))bad('Customer mobile already registered; existing account not modified',409);
    const saleId=uid();await run('INSERT INTO marketing_sales(id,lead_id,agent_id,plan_id,plan_name,duration_days,coupon,amount_paise,commission_bps,commission_paise,method,reference,franchise_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',saleId,id,a.id,p.id,p.name,p.duration_days,code,p.price_paise,a.commission_bps,Math.round(p.price_paise*a.commission_bps/10000),method,ref,franchise);return json({ok:true,saleId},201);
   }
  }
  if(route==='/sales'&&method==='GET'){
   const w=[],args=[];if(!isAdmin){w.push('s.agent_id=?');args.push(a.id)}else if(url.searchParams.get('agent')){w.push('s.agent_id=?');args.push(url.searchParams.get('agent'))}
   const status=url.searchParams.get('status');if(status&&status!=='all'){if(!['pending','approved','rejected'].includes(status))bad('Invalid sale status');w.push('s.status=?');args.push(status)}
   return await page('SELECT s.*,l.name lead_name,l.company,l.mobile,a.name agent_name FROM marketing_sales s JOIN marketing_leads l ON l.id=s.lead_id JOIN marketing_agents a ON a.id=s.agent_id',w,args,'s');
  }
  const review=route.match(/^\/sales\/([\w-]+)\/(approve|reject)$/);
  if(isAdmin&&review&&method==='POST'){
   const [_,saleId,action]=review,b=await body();const s=await first('SELECT s.*,l.name lead_name,l.company,l.mobile,l.address FROM marketing_sales s JOIN marketing_leads l ON l.id=s.lead_id WHERE s.id=?',saleId);if(!s)bad('Sale not found',404);if(s.status!=='pending')bad('Sale already reviewed',409);
   if(action==='reject'){const note=str(b.reason,500);if(!note)bad('Rejection reason required');await run("UPDATE marketing_sales SET status='rejected',reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,review_note=? WHERE id=?",admin.id,note,saleId);return json({ok:true})}
   if(b.confirmPayment!==true)bad('Confirm actual receipt of full plan amount first');const [salt,ph]=await password(b.password);
   const tenantId=uid(),ownerId=uid(),paymentId=uid(),until=new Date(Date.now()+s.duration_days*86400000).toISOString().slice(0,10),ws=emptyWorkspace(s.franchise_name);ws.profiles.fr1.address=s.address;ws.profiles.fr1.mobile=s.mobile;
   const statements=[stmt("INSERT INTO tenants(id,name,franchise_name,status,license_until,plan) VALUES(?,?,?,'active',?,?)",tenantId,s.company,s.franchise_name,until,s.plan_name),stmt("INSERT INTO users(id,tenant_id,name,email,mobile,salt,password_hash,role) VALUES(?,?,?,?,?,?,?,'owner')",ownerId,tenantId,s.lead_name,ownerId+'@login.invalid',s.mobile,salt,ph),stmt('INSERT INTO workspaces(tenant_id,revision,data) VALUES(?,0,?)',tenantId,JSON.stringify(ws)),stmt('INSERT INTO license_events(id,tenant_id,action,new_until,notes,actor_id) VALUES(?,?,?,?,?,?)',uid(),tenantId,'created',until,'Marketing sale '+saleId,admin.id),stmt('INSERT INTO manual_payments(id,tenant_id,amount_paise,method,reference,notes,paid_on,recorded_by) VALUES(?,?,?,?,?,?,?,?)',paymentId,tenantId,s.amount_paise,s.method,s.reference,'Marketing coupon '+s.coupon,day(),admin.id)];
   if(s.method!=='Cash')statements.push(stmt('INSERT INTO payment_utr_registry(normalized_utr,tenant_id,record_type,record_number,operation_id) VALUES(?,?,?,?,?)',s.reference,tenantId,'SaaS Payment Receipt',paymentId,paymentId));
   statements.push(stmt("UPDATE marketing_sales SET status='approved',tenant_id=?,payment_id=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,review_note=? WHERE id=?",tenantId,paymentId,admin.id,str(b.note,500),saleId));
   await db.batch(statements);clearAdminPageCache();return json({ok:true,tenantId,licenseUntil:until});
  }
  return fail('Endpoint not found',404);
 }catch(e){if(e instanceof InputError)return fail(e.message,e.status);const msg=String(e);if(/UNIQUE|utr_used|sale_changed|lead_locked|sale_already_reviewed/i.test(msg))return fail('Duplicate mobile, coupon, payment reference, or sale already changed. Refresh and check existing records.',409);if(msg.includes('active_plan_limit'))return fail('Maximum 50 active marketing plans',409);throw e;}
}
