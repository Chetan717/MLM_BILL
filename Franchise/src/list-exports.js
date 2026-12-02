import {orderPaidAmount,purchaseReceivedAmount} from './order-payment.js';
/**
 * Invoice and stock list exports. These read the whole *filtered workspace*
 * list, not the currently rendered pagination slice. Data stays in browser.
 * A4 landscape PDF is built locally; no third-party service or font download.
 */
export const EXPORT_PAGES = Object.freeze(['Sale List','Order List','Purchase List','Stock','Customer Dues','Pending Point','Approved Point List','Expense List']);
const num=x=>Number(x||0);
const fmt=x=>Number(x||0).toLocaleString('en-IN',{maximumFractionDigits:2});
const norm=x=>String(x??'').toLowerCase();
const money=x=>`INR ${fmt(x)}`;
const active=i=>!['Cancelled','Deleted','Refunded'].includes(i.status);
const pointEligible=(invoice,item)=>active(invoice)&&!['None',''].includes(item.pointType||'None')&&num(item.pointValue)>0;
const pointUsed=(invoice,item)=>Boolean(item.pointUsed||invoice.pointUsed);
const pendingQty=(invoice,item)=>pointUsed(invoice,item)?0:Math.max(0,num(item.qty)-num(item.pointUsedQty));
const getCustomer=(db,id)=>(db.customers||[]).find(c=>c.id===id)||{};
const getProduct=(db,id)=>(db.products||[]).find(p=>p.id===id)||{};
const inDate=(value,from,to)=>{const date=String(value||'').slice(0,10);return (!from||date>=from)&&(!to||date<=to);};
// Approval timestamps are stored in UTC by the server. Show and filter on India
// calendar dates, not UTC or invoice dates. Missing historical dates stay unknown.
const approvalClock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const approvalDay=value=>{
 const s=String(value??'').trim();
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return '';
 const d=new Date(s+'T00:00:00Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s?s:'';
};
function approvalStamp(at,date){
 const raw=String(at??'').trim();
 if(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(raw)){
  const iso=raw.replace(' ','T');
  // An old zone-less ISO timestamp represents local franchise time (IST).
  const timestamp=Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso)?iso:iso+'+05:30');
  if(Number.isFinite(timestamp)){
   const parts=Object.fromEntries(approvalClock.formatToParts(timestamp).map(p=>[p.type,p.value]));
   return {date:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}:${parts.second}`,timestamp};
  }
 }
 const day=approvalDay(raw)||approvalDay(date);
 return {date:day,time:'',timestamp:day?Date.parse(day+'T00:00:00+05:30'):-Infinity};
}
const includes=(term,...values)=>values.join(' ').toLowerCase().includes(norm(term).trim());
const total=(rows,key)=>rows.reduce((a,r)=>a+num(r[key]),0);
const report=(title,heads,records,keys,totals=[])=>({title,heads,rows:records.map(r=>keys.map(k=>String(r[k]??''))),totals});

/** Workspace is already scoped to one authenticated franchise by the server. */
export function listExportData(page,db,{from='',to='',search='',stockType='physical'}={}){
 const invoices=db.invoices||[],orders=db.orders||[],products=db.products||[];
 if(page==='Sale List'){
  const rows=invoices.filter(i=>inDate(i.date,from,to)&&includes(search,i.id,getCustomer(db,i.customerId).name,getCustomer(db,i.customerId).mobile)).map(i=>({
   id:i.id,date:i.date,customer:getCustomer(db,i.customerId).name,mobile:getCustomer(db,i.customerId).mobile,
   total:money(i.total),paid:money(i.paid),due:money(active(i)?Math.max(0,num(i.total)-num(i.paid)):0),status:i.status||'Active',
   amount:num(i.total),unpaid:active(i)?Math.max(0,num(i.total)-num(i.paid)):0
  }));
  return report('Sale List',['Invoice','Date','Customer','Mobile','Total','Paid','Due','Status'],rows,['id','date','customer','mobile','total','paid','due','status'],[['Invoices',rows.length],['Sale Total',money(total(rows,'amount'))],['Remaining Dues',money(total(rows,'unpaid'))]]);
 }
 if(page==='Order List'){
  const rows=orders.filter(o=>!['Cancelled','Deleted'].includes(o.status)&&o.items.some(it=>num(it.missing)>0)&&inDate(o.date,from,to)&&includes(search,o.id,o.companyName)).map(o=>({id:o.id,date:o.date,company:o.companyName,
   ordered:o.items.reduce((a,it)=>a+num(it.ordered),0),received:o.items.reduce((a,it)=>a+num(it.good)+num(it.leakage),0),
   pending:o.items.reduce((a,it)=>a+num(it.missing),0),total:money(o.orderTotal),orderAmount:num(o.orderTotal),paid:money(orderPaidAmount(o,db.companyDuesPayments||[])),status:o.status}));
  return report('Order List',['Order','Date','Company','Ordered','Received','Pending','Order Total','Payment','Status'],rows,['id','date','company','ordered','received','pending','total','paid','status'],[['Orders',rows.length],['Pending Qty',total(rows,'pending')],['Total Amount',money(total(rows,'orderAmount'))]]);
 }
 if(page==='Purchase List'){
  const rows=(db.purchases||[]).filter(p=>!['Cancelled','Deleted'].includes(p.status)&&inDate(p.date,from,to)&&includes(search,p.id,p.orderId,p.companyInvoice)).map(p=>{
   const o=orders.find(x=>x.id===p.orderId);
   const it=o?.items||p.items||[];
   return {id:p.id,date:p.date,order:p.orderId,companyInvoice:p.companyInvoice||'',ordered:it.reduce((a,x)=>a+num(x.ordered??(num(x.good)+num(x.leakage))),0),good:(p.items||[]).reduce((a,x)=>a+num(x.good),0),leakage:(p.items||[]).reduce((a,x)=>a+num(x.leakage),0),pending:(o?.items||[]).reduce((a,x)=>a+num(x.missing),0),amount:purchaseReceivedAmount(p,products)};
  });
  return report('Order Received List',['Invoice','Date','Order','Company Invoice','Ordered','Good','Leakage','Pending','Total Amount'],rows,['id','date','order','companyInvoice','ordered','good','leakage','pending','amount'],[['Invoices',rows.length],['Good Qty',total(rows,'good')],['Leakage Qty',total(rows,'leakage')],['Total Amount',money(total(rows,'amount'))]]);
 }
 if(page==='Stock'){
  const software=stockType==='software';const rows=products.filter(p=>includes(search,p.name)).map(p=>{const qty=software?(p.softwareStockInitialized?num(p.softwareStock):null):num(p.stock);return {name:p.name,sale:money(p.sale),purchase:money(p.purchase),points:p.pointType==='None'?'None':`${p.pointType}: ${fmt(p.pointValue)}`,qty:qty===null?'Not Set':qty,min:num(p.min),value:num(qty)*num(p.purchase),stockValue:money(num(qty)*num(p.purchase))}});
  return report(software?'Company Software Stock':'Physical Stock',['Product','Sale Price','Purchase Price','Points',software?'Software Qty':'Physical Qty','Stock Alert Minimum Qty','Stock Value'],rows,['name','sale','purchase','points','qty','min','stockValue'],[['Products',rows.length],['Total Quantity',total(rows,'qty')],['Stock Value',money(total(rows,'value'))]]);
 }
 if(page==='Customer Dues'){
  const rows=invoices.filter(i=>active(i)&&inDate(i.date,from,to)).map(i=>({id:i.id,date:i.date,customer:getCustomer(db,i.customerId).name,mobile:getCustomer(db,i.customerId).mobile,total:money(i.total),paid:money(i.paid),dueAmt:Math.max(0,num(i.total)-num(i.paid))})).filter(i=>i.dueAmt>0&&includes(search,i.id,i.customer,i.mobile)).map(i=>({...i,due:money(i.dueAmt)}));
  return report('Customer Dues',['Invoice','Date','Customer','Mobile','Total','Paid','Due'],rows,['id','date','customer','mobile','total','paid','due'],[['Unpaid Invoices',rows.length],['Total Dues',money(total(rows,'dueAmt'))]]);
 }
 if(page==='Expense List'){
  const rows=(db.expenses||[]).filter(e=>e.status!=='Returned'&&inDate(e.date,from,to)&&includes(search,e.id,e.name,e.reason)).map(e=>({id:e.id,date:e.date,name:e.name,reason:e.reason,amount:money(e.amount),mode:e.mode,amountValue:Math.max(0,num(e.amount)-num(e.returnAmount||0)),remaining:money(Math.max(0,num(e.amount)-num(e.returnAmount||0)))}));
  return report('Expense List',['Expense','Date','Name','Reason','Amount','Remaining','Paid From'],rows,['id','date','name','reason','amount','remaining','mode'],[['Outstanding Expenses',rows.length],['Outstanding Amount',money(total(rows,'amountValue'))]]);
 }
 if(page==='Approved Point List'){
  // One server-save action = one row. Same invoice / same day must never coalesce.
  const seen=new Set();
  const events=[...(db.pointUsageEvents||[])];
  const legacy=invoices.flatMap(i=>(i.items||[]).filter(it=>pointEligible(i,it)&&pointUsed(i,it)&&!it.pointUsageId).map(it=>({id:`legacy-${i.id}-${it.productId}`,invoiceId:i.id,at:it.pointUsedAt||i.pointUsedAt||'',pointId:it.pointId||i.pointId||'',personName:it.pointPerson||i.pointPerson||'',products:[{productId:it.productId,productName:getProduct(db,it.productId).name,qty:num(it.qty),amount:num(it.qty)*num(it.price),points:num(it.qty)*num(it.pointValue),pointType:it.pointType}]})));
  const invoiceById=new Map(invoices.map(i=>[i.id,i]));
  const customerById=new Map((db.customers||[]).map(c=>[c.id,c]));
  const rows=[...events,...legacy].filter(ev=>{if(seen.has(ev.id))return false;seen.add(ev.id);return true;}).map(ev=>({
   entry:ev.id,invoice:ev.invoiceId,...approvalStamp(ev.at,ev.date),customer:customerById.get(invoiceById.get(ev.invoiceId)?.customerId)?.name,
   products:(ev.products||[]).map(x=>`${x.productName||getProduct(db,x.productId).name} (${num(x.qty)} pcs)`).join(' + '),qty:(ev.products||[]).reduce((n,x)=>n+num(x.qty),0),amount:num(ev.amount??(ev.products||[]).reduce((a,x)=>a+num(x.amount),0)),points:num(ev.points??(ev.products||[]).reduce((a,x)=>a+num(x.points),0)),usedId:ev.pointId||'',usedBy:ev.personName||''
  })).filter(r=>(!from&&!to||Boolean(r.date)&&inDate(r.date,from,to))&&includes(search,r.entry,r.invoice,r.customer,r.products,r.usedId,r.usedBy))
   .sort((a,b)=>a.timestamp===b.timestamp?0:a.timestamp>b.timestamp?-1:1);
  const formatted=rows.map(r=>({...r,date:r.date||'Unknown',time:r.time||'—',amountText:money(r.amount)}));
  return report('Approved Point List',['Invoice','Used Date','Used Time','Customer','Approved Qty','Amount','Points','Used ID','Used By'],formatted,['invoice','date','time','customer','qty','amountText','points','usedId','usedBy'],[['Entries',rows.length],['Total Amount',money(total(rows,'amount'))],['Total Point',fmt(total(rows,'points'))]]);
 }
 if(page==='Pending Point'){
  // Invoice-level summary for both CSV and PDF; never repeat one invoice's totals.
  const rows=invoices.filter(i=>active(i)&&inDate(i.date,from,to)).map(i=>{
   const products=(i.items||[]).filter(it=>pointEligible(i,it)&&pendingQty(i,it)>0).map(it=>({name:getProduct(db,it.productId).name||'Product unavailable',qty:pendingQty(i,it),price:num(it.price),points:num(it.pointValue),type:it.pointType}));
   return {id:i.id,date:i.date,customer:getCustomer(db,i.customerId).name,product:products.map(p=>`${p.name} (${p.qty} pcs)`).join(' | '),qty:products.reduce((v,p)=>v+p.qty,0),amount:products.reduce((v,p)=>v+p.qty*p.price,0),points:products.reduce((v,p)=>v+p.qty*p.points,0)};
  }).filter(r=>r.qty&&includes(search,r.id,r.customer,r.product));
  const formatted=rows.map(r=>({...r,amountText:money(r.amount)}));
  return report('Pending Point',['Invoice','Date','Customer','Pending Products / Qty','Pending Qty','Amount','Points'],formatted,['id','date','customer','product','qty','amountText','points'],[['Invoices',rows.length],['Total Amount',money(total(rows,'amount'))],['Total Point',fmt(total(rows,'points'))]]);
 }
 throw new Error('This list does not support exports');
}

const escapeCsv=value=>{const str=String(value??'');const safe=/^[\t\r\n ]*[=+@-]/.test(str)?"'"+str:str;return /[\n\r,\"]/.test(safe)?'"'+safe.replace(/"/g,'""')+'"':safe;};
export function listCsv(report){
 return '\ufeff'+[report.heads.map(escapeCsv).join(','),...report.rows.map(row=>row.map(escapeCsv).join(',')),...report.totals.map(([k,v])=>[escapeCsv(k),escapeCsv(v)].join(','))].join('\r\n');
}
function saveBlob(blob,name){const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),10000);}
const fileName=report=>`MLM_BILL_${report.title.replace(/[^a-z0-9]+/gi,'_')}_${new Date().toISOString().slice(0,10)}`;
export function downloadListCsv(report){saveBlob(new Blob([listCsv(report)],{type:'text/csv;charset=utf-8'}),fileName(report)+'.csv');}

// Canvas-based A4 landscape PDF. No external library / network and no WebCrypto.
const enc=new TextEncoder();
export function pdfFromJpegPages(images){
 if(!images?.length)throw new Error('No PDF pages');
 const chunks=[],offsets=[];let length=0;
 const push=x=>{chunks.push(x);length+=x.length;};const text=s=>push(enc.encode(s));
 const start=i=>{offsets[i]=length;text(`${i} 0 obj\n`)};const end=()=>text('\nendobj\n');
 text('%PDF-1.4\n%MLM-BILL-LIST\n');start(1);text('<< /Type /Catalog /Pages 2 0 R >>');end();
 start(2);text(`<< /Type /Pages /Kids [${images.map((_,i)=>`${5+i*3} 0 R`).join(' ')}] /Count ${images.length} >>`);end();
 images.forEach((im,i)=>{
  const id=3+i*3,cid=id+1,pid=id+2;
  start(id);text(`<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`);push(im.bytes);text('\nendstream');end();
  const cmd='q\n842 0 0 595 0 0 cm\n/Im0 Do\nQ\n';
  start(cid);text(`<< /Length ${enc.encode(cmd).length} >>\nstream\n${cmd}endstream`);end();
  start(pid);text(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /Im0 ${id} 0 R >> >> /Contents ${cid} 0 R >>`);end();
 });
 const xref=length,maxId=2+images.length*3;text(`xref\n0 ${maxId+1}\n0000000000 65535 f \n`);
 for(let i=1;i<=maxId;i++)text(`${String(offsets[i]).padStart(10,'0')} 00000 n \n`);
 text(`trailer\n<< /Size ${maxId+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
 return new Blob(chunks,{type:'application/pdf'});
}
function drawTruncated(ctx,t,x,y,maxW){
 const s=String(t??'');if(ctx.measureText(s).width<=maxW){ctx.fillText(s,x,y);return;}
 let lo=0,hi=s.length;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(ctx.measureText(s.slice(0,mid)+'…').width<=maxW)lo=mid;else hi=mid-1;}
 ctx.fillText(s.slice(0,lo)+'…',x,y);
}
function jpeg(canvas){const data=canvas.toDataURL('image/jpeg',.9);const bin=atob(data.split(',')[1]);return Uint8Array.from(bin,c=>c.charCodeAt(0));}
// Layout respects long pending-product lists: one invoice stays one row even on PDF.
function wrapPdfCell(ctx,value,width){
 const words=String(value??'').replace(/ \| /g,' | ').split(/\s+/),lines=[];let current='';
 for(const word of words){const candidate=current?current+' '+word:word;
  if(current&&ctx.measureText(candidate).width>width){lines.push(current);current=word;}else current=candidate;
  if(ctx.measureText(current).width>width){
   let segment='';for(const ch of current){if(segment&&ctx.measureText(segment+ch).width>width){lines.push(segment);segment=ch}else segment+=ch;}current=segment;
  }
 }
 if(current)lines.push(current);return lines.length?lines:[''];
}
export function downloadListPdf(report){
 const isPending=report.title==='Pending Point';
 if(isPending){report={...report,heads:report.heads.filter((_,i)=>i!==3),rows:report.rows.map(row=>row.filter((_,i)=>i!==3))};}
 const pages=[];const canvas=document.createElement('canvas');canvas.width=1684;canvas.height=1190;
 const probe=canvas.getContext('2d');if(!probe)throw new Error('PDF canvas is unavailable');
 const tableW=1572,colW=tableW/report.heads.length;
 probe.font='18px Arial';
 const entries=report.rows.map(row=>{
  const wraps=row.map(value=>[String(value??'')]);
  return {row,wraps,height:48};
 });
 const pageEntries=[];let current=[],used=0;
 for(const entry of entries){
  if(current.length&&(used+entry.height>810||(!isPending&&current.length>=18))){pageEntries.push(current);current=[];used=0;}
  current.push(entry);used+=entry.height;
 }
 if(current.length||!pageEntries.length)pageEntries.push(current);
 for(let p=0;p<pageEntries.length;p++){
  const canvas=document.createElement('canvas');canvas.width=1684;canvas.height=1190;const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#931b2b';ctx.fillRect(0,0,1684,12);
  ctx.fillStyle='#222';ctx.font='bold 34px Arial';ctx.fillText('MLM BILL  |  '+report.title,60,77);
  ctx.font='19px Arial';ctx.fillStyle='#666';ctx.fillText(`Filtered records: ${report.rows.length}    Page ${p+1} / ${pageEntries.length}`,60,116);
  let y=166;const x0=56;
  ctx.fillStyle='#15324c';ctx.fillRect(x0,y-30,tableW,54);ctx.fillStyle='#fff';ctx.font='bold 19px Arial';
  report.heads.forEach((h,i)=>drawTruncated(ctx,h,x0+i*colW+9,y+4,colW-18));y+=55;
  for(const [i,entry] of pageEntries[p].entries()){
   ctx.fillStyle=i%2===0?'#f6f8fb':'#fff';ctx.fillRect(x0,y-28,tableW,entry.height);
   ctx.fillStyle='#263340';ctx.font='18px Arial';
   entry.row.forEach((v,j)=>{
    drawTruncated(ctx,v,x0+j*colW+9,y,colW-18);
   });
   y+=entry.height;
  }
  if(p===pageEntries.length-1){
   y=Math.min(Math.max(y+18,1070),1148);ctx.fillStyle='#841e2c';ctx.font='bold 19px Arial';
   let tx=60;for(const [k,v] of report.totals){const label=`${k}: ${v}`;if(tx+ctx.measureText(label).width>1610)break;ctx.fillText(label,tx,y);tx+=ctx.measureText(label).width+35;}
  }
  ctx.fillStyle='#777';ctx.font='17px Arial';ctx.fillText('Exported locally from your franchise account · All matching filtered records',60,1160);
  pages.push({width:canvas.width,height:canvas.height,bytes:jpeg(canvas)});
 }
 saveBlob(pdfFromJpegPages(pages),fileName(report)+'.pdf');
}
