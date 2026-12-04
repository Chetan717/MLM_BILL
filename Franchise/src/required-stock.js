/** Read-only, product-wise shortage over all eligible pending invoices. */
export function requiredStock(db){
 const returned=new Set((db.returns||[]).map(r=>r.invoiceId));
 const pending=new Map();
 for(const i of db.invoices||[]){
  if(i.pointUsed||['Cancelled','Deleted','Refunded'].includes(i.status)||returned.has(i.id))continue;
  for(const it of i.items||[]){
   if(it.pointUsed||!['SP','BV','PV'].includes(it.pointType)||!(Number(it.pointValue)>0))continue;
   const qty=Math.max(0,Number(it.qty||0)-Number(it.pointUsedQty||0));
   if(qty>0)pending.set(it.productId,(pending.get(it.productId)||0)+qty);
  }
 }
 const products=new Map((db.products||[]).map(p=>[p.id,p]));
 const rows=[];
 let totalQuantity=0,totalPaise=0,totalSP=0,missingProducts=0;
 for(const [id,pendingQty] of pending){
  const p=products.get(id);
  const available=Math.max(0,Number(p?.softwareStock||0));
  const requiredQty=Math.max(0,pendingQty-available);
  if(!requiredQty)continue;
  // Current master DP and SP, not historical invoice rates or physical stock.
  const amountPaise=requiredQty*Math.round(Number(p?.sale||0)*100);
  const sp=requiredQty*Number(p?.sp??(p?.pointType==='SP'?p.pointValue:0)??0);
  if(!p)missingProducts++;
  rows.push({id,product:p?.name||`Unknown product (${id})`,pendingQty,available,requiredQty,amount:amountPaise/100,sp,missing:!p});
  totalQuantity+=requiredQty;totalPaise+=amountPaise;totalSP+=sp;
 }
 rows.sort((a,b)=>a.product.localeCompare(b.product)||String(a.id).localeCompare(String(b.id)));
 return {rows,totalQuantity,totalAmount:totalPaise/100,totalSP:Number(totalSP.toFixed(8)),missingProducts};
}
