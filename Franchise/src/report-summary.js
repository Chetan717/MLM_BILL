/** Single derived state for Dashboard and Reports. Money is displayed in rupees; authority is the Worker. */
const sum=rows=>rows.reduce((n,x)=>n+Number(x||0),0);
export function reportSummary(db,from='',to='') {
 const dateOk=d=>(!from||d>=from)&&(!to||d<=to), active=i=>!['Cancelled','Deleted','Refunded'].includes(i.status);
 const received=(db.payments||[]).filter(x=>dateOk(x.date));
 const reversed=(db.paymentReversals||[]).filter(x=>dateOk(x.date));
 const pType=t=>sum(received.filter(p=>p.type===t).map(p=>p.amount))-sum(reversed.filter(p=>p.type===t).map(p=>p.amount));
 const advance=sum((db.advanceReceipts||[]).filter(r=>dateOk(r.date)).map(x=>x.amount))-sum((db.advanceReturns||[]).filter(r=>dateOk(r.date)).map(x=>x.amount));
 const distributorReturned=sum((db.distributorReturns||[]).filter(x=>dateOk(x.date)).map(x=>x.amount));
 const all=(db.invoices||[]).filter(active);
 return {totalSale:sum(all.filter(i=>dateOk(i.date)).map(i=>i.total)),newSalePayment:pType('sale')-distributorReturned,duesCollectionPayment:pType('dues'),advancePaymentReceived:advance,totalPaymentReceived:pType('sale')+pType('dues')+advance-distributorReturned,customerDues:sum(all.filter(i=>dateOk(i.date)).map(i=>Math.max(0,Number(i.total||0)-Number(i.paid||0)))),pendingDelivery:sum(all.filter(i=>dateOk(i.date)).flatMap(i=>i.items.map(it=>Math.max(0,Number(it.qty||0)-Number(it.delivered||0))))) };
}
export function advanceReceiptAvailable(db,receipt) {
 const allocated=sum((db.advanceAllocations||[]).filter(a=>a.receiptId===receipt.id).map(a=>Math.max(0,Number(a.amount||0)-Number(a.released||0)-Number(a.refunded||0))));
 const returned=sum((db.advanceReturns||[]).filter(r=>r.receiptId===receipt.id).map(r=>r.amount));
 return Math.max(0,Math.round((Number(receipt.amount||0)-returned-allocated)*100)/100);
}
export const activeAdvanceForInvoice=(db,invoiceId)=>sum((db.advanceAllocations||[]).filter(a=>a.invoiceId===invoiceId).map(a=>Math.max(0,Number(a.amount||0)-Number(a.released||0)-Number(a.refunded||0))));
