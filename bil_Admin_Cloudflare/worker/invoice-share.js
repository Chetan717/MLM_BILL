/** Public invoice projection: only the invoice whose private 256-bit link was supplied.
 * No staff, customers list, internal workspace, UTRs, or session information is exposed.
 */
const number = x => Number.isFinite(Number(x)) ? Number(x) : 0;
const clean = (x,limit=500) => String(x??'').slice(0,limit);
const validDate = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x);

export const PUBLIC_INVOICE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const validInvoiceToken = token => /^[A-Za-z0-9_-]{43}$/.test(token||'');

export function projectPublicInvoice(ws,invoiceId){
  const inv=(ws.invoices||[]).find(i=>i.id===invoiceId);
  if(!inv)return null;
  const customer=(ws.customers||[]).find(c=>c.id===inv.customerId)||{};
  const franchiseId=inv.franchiseId||'fr1';
  const company=(ws.franchises||[]).find(f=>f.id===franchiseId)||ws.franchises?.[0]||{};
  const savedProfile=ws.profiles?.[franchiseId]||{};
  const profile={franchiseName:clean(savedProfile.franchiseName||company.name||'Franchise',160),
    ownerName:clean(savedProfile.ownerName,160),address:clean(savedProfile.address,500),mobile:clean(savedProfile.mobile,30),
    gst:clean(savedProfile.gst,40),email:clean(savedProfile.email,190),logo:''}; // private R2 logo URL requires login
  const products=new Map((ws.products||[]).map(p=>[p.id,p]));
  const items=(inv.items||[]).map(it=>{
    const p=products.get(it.productId)||{};
    return {productId:clean(it.productId,90),name:clean(it.name||p.name||'Product',180),qty:number(it.qty),delivered:number(it.delivered),
      price:number(it.price??p.sale),pointType:clean(it.pointType||p.pointType||'',10),
      pointValue:number(it.pointValue??p.pointValue),pointUsed:!!(it.pointUsed||inv.pointUsed),pointUsedQty:number(it.pointUsedQty),pointUsageId:clean(it.pointUsageId,90),
      pointId:clean(it.pointId||inv.pointId,80),pointPerson:clean(it.pointPerson||inv.pointPerson,150),
      pointUsedAt:validDate(it.pointUsedAt||inv.pointUsedAt)?clean(it.pointUsedAt||inv.pointUsedAt,40):''};
  });
  const invoice={id:clean(inv.id,90),date:clean(inv.date,40),createdAt:clean(inv.createdAt||inv.at,40),
    status:clean(inv.status||'Active',30),total:number(inv.total),paid:number(inv.paid),advanceApplied:number(inv.advanceApplied),
    pointUsed:!!inv.pointUsed,deliveryCode:/^\d{4}$/.test(String(inv.deliveryCode||''))?String(inv.deliveryCode):''};
  const invoicePayments=(ws.payments||[]).filter(p=>p.invoiceId===inv.id).map(p=>({
    type:clean(p.type,15),mode:clean(p.mode,10),amount:number(p.amount),date:clean(p.date,40)
  }));
  const invoiceAdvances=(ws.advanceAllocations||[]).filter(a=>a.invoiceId===inv.id).map(a=>({
    amount:number(a.amount),released:number(a.released),refunded:number(a.refunded),date:clean(a.date,40)
  }));
  const deliveryHistory=(ws.deliveryHistory||[]).filter(h=>h.invoiceId===inv.id).map(h=>({
    deliveryOperationId:clean(h.deliveryOperationId,90),recipientName:clean(h.recipientName,160),
    productId:clean(h.productId,90),productName:clean(h.productName||h.name||products.get(h.productId)?.name,160),
    qty:number(h.qty),at:clean(h.at,40),date:clean(h.date,40)
  }));
  const event=(ws.invoiceRefundHistory||[]).find(h=>h.invoiceId===inv.id);
  const refundEvent=event?{amount:number(event.amount),date:clean(event.date||event.at,40),methodTotals:{Cash:number(event.methodTotals?.Cash),Bank:number(event.methodTotals?.Bank)}}:null;
  const pointUsageEvents=(ws.pointUsageEvents||[]).filter(e=>e.invoiceId===inv.id).map(e=>({id:clean(e.id,90),date:clean(e.date,40),at:clean(e.at,40),personName:clean(e.personName,150),pointId:clean(e.pointId,80),products:(e.products||[]).map(p=>({productId:clean(p.productId,90),productName:clean(p.productName,180),pointType:clean(p.pointType,10),qty:number(p.qty),points:number(p.points),amount:number(p.amount)}))}));
  return {invoice,pointUsageEvents,customer:{name:clean(customer.name,160),mobile:clean(customer.mobile,30),address:clean(customer.address,500)},
    profile,franchiseName:profile.franchiseName,items,invoicePayments,invoiceAdvances,deliveryHistory,refundEvent,
    printSettings:{saleFormat:'A4'},billingSettings:{footer:clean(ws.settings?.billing?.footer||'Thank you for your business!',200)}};
}
