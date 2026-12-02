// Bounded, keyset-paginated Admin queries. Never send full account tables to the browser.
export const PAGE_SIZES=Object.freeze([10,25,50]);
export function pageSize(value){const n=Number(value);return PAGE_SIZES.includes(n)?n:10;}
export function normalizeSearch(raw){return String(raw||'').trim().slice(0,70);}
const cleanCursorValue=value=>typeof value==='string'&&value.length>0&&value.length<=42&&/^[a-zA-Z0-9 .:+_\-TZ]+$/.test(value);
export function encodeCursor(row){if(!row)return null;return btoa(JSON.stringify([row.created_at,row.id])).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
export function decodeCursor(cursor){
 if(!cursor)return null;
 if(typeof cursor!=='string'||cursor.length>240||!/^[\w-]+$/.test(cursor))throw Error('Invalid page cursor');
 try{
  const values=JSON.parse(atob(cursor.replace(/-/g,'+').replace(/_/g,'/')));
  if(!Array.isArray(values)||values.length!==2||!cleanCursorValue(values[0])||!cleanCursorValue(values[1]))throw Error('Bad cursor');
  return {created_at:values[0],id:values[1]};
 }catch{throw Error('Invalid page cursor');}
}
export function buildAccountPage(searchParams){
 const limit=pageSize(searchParams.get('limit'));
 const status=searchParams.get('status')||'all';
 if(!['all','active','suspended','expired','deleted'].includes(status))throw Error('Invalid account status filter');
 const search=normalizeSearch(searchParams.get('q'));
 const cursor=decodeCursor(searchParams.get('cursor'));
 const where=[status==='deleted'?'t.deleted_at IS NOT NULL':'t.deleted_at IS NULL'];
 const args=[];
 if(status==='active')where.push("t.status='active' AND t.license_until >= date('now')");
 else if(status==='suspended')where.push("t.status='suspended'");
 else if(status==='expired')where.push("t.status='active' AND t.license_until < date('now')");
 if(search){
  if(/^\d+$/.test(search)){
   // GLOB prefix search is index-friendly on users.mobile (BINARY indexed).
   where.push("t.id IN (SELECT tenant_id FROM users WHERE mobile GLOB ? AND tenant_id IS NOT NULL)");
   args.push(search+'*');
  }else{
   // Prefix match, not unbounded '%term%' scans. Both names have NOCASE indexes.
   const literal=search.replace(/[\\%_]/g,'\\$&')+'%';
   where.push("t.id IN (SELECT id FROM tenants WHERE name LIKE ? ESCAPE '\\' UNION SELECT id FROM tenants WHERE franchise_name LIKE ? ESCAPE '\\')");
   args.push(literal,literal);
  }
 }
 if(cursor){where.push('(t.created_at < ? OR (t.created_at = ? AND t.id < ?))');args.push(cursor.created_at,cursor.created_at,cursor.id);}
 const sql=`SELECT t.id,t.name,t.franchise_name,t.status,t.license_until,t.plan,t.created_at,t.deleted_at,
     u.name AS owner_name,u.mobile,
     (SELECT COALESCE(SUM(p.amount_paise),0) FROM manual_payments p WHERE p.tenant_id=t.id) AS paid_paise
   FROM tenants t LEFT JOIN users u ON u.tenant_id=t.id AND u.role='owner'
     AND NOT EXISTS (SELECT 1 FROM staff_roles sr WHERE sr.user_id=u.id)
   WHERE ${where.join(' AND ')}
   ORDER BY t.created_at DESC,t.id DESC LIMIT ?`;
 args.push(limit+1);
 return {sql,args,limit,status,search};
}
export function buildPaymentPage(searchParams){
 const limit=pageSize(searchParams.get('limit'));const cursor=decodeCursor(searchParams.get('cursor'));
 const where=[];const args=[];
 if(cursor){where.push('(p.created_at < ? OR (p.created_at = ? AND p.id < ?))');args.push(cursor.created_at,cursor.created_at,cursor.id);}
 const sql=`SELECT p.id,p.tenant_id,p.amount_paise,p.method,p.reference,p.notes,p.paid_on,p.created_at,
   t.name AS tenant_name FROM manual_payments p JOIN tenants t ON t.id=p.tenant_id
   ${where.length?'WHERE '+where.join(' AND '):''} ORDER BY p.created_at DESC,p.id DESC LIMIT ?`;
 args.push(limit+1);return {sql,args,limit};
}
export function finishPage(rows,limit){
 const hasMore=rows.length>limit;const items=hasMore?rows.slice(0,limit):rows;
 return {items,hasMore,nextCursor:hasMore?encodeCursor(items[items.length-1]):null,pageSize:limit};
}
