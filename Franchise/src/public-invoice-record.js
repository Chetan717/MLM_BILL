import {groupInvoiceDeliveries,groupInvoicePoints,invoicePdfName} from './invoice-print.js';
import {unusedPointTotals} from './points-summary.js';
const money=n=>'₹'+Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:2});
/** All displayed invoice details also appear in the downloadable, locally generated PDF. */
export function publicInvoiceRecord(view){
 const {invoice:i,customer:c,profile:p,items=[],invoicePayments=[],invoiceAdvances=[],deliveryHistory=[],pointUsageEvents=[],refundEvent}=view;
 const active=!['Refunded','Cancelled','Deleted'].includes(i.status);
 const advance=invoiceAdvances.reduce((v,a)=>v+Math.max(0,Number(a.amount||0)-Number(a.released||0)-Number(a.refunded||0)),0);
 const unused=unusedPointTotals(items,!!i.pointUsed);
 const status=items.reduce((p,it)=>p+Math.max(0,Number(it.qty)-Number(it.delivered)),0);
 return {type:'Sale Invoice',businessName:p.franchiseName,title:`Sale Invoice ${i.id}`,reference:i.id,contact:c.name,
   mobile:c.mobile,date:i.createdAt||i.date,
   fields:[['Franchise',p.franchiseName],['Business Address',p.address||'—'],['Business Phone',p.mobile||'—'],['GSTIN',p.gst||'—'],
     ['Customer Address',c.address||'—'],['Invoice Status',i.status||'Active'],['Delivery Code',i.deliveryCode||'—'],['Delivery',status===0?'Delivered':status+' pieces pending'],
     ['Total Quantity',items.reduce((n,it)=>n+Number(it.qty||0),0)],['Payment Entries',invoicePayments.map(x=>`${x.type||'Sale'} ${x.mode} ${money(x.amount)} (${x.date||''})`).join('; ')||'—'],
     ['Advance Adjusted',money(advance)],['Delivery History',groupInvoiceDeliveries(deliveryHistory,items).map(g=>g.products.map(x=>`${x.name} ${x.qty}pcs`).join(', ')+` to ${g.recipient} on ${g.at}`).join('; ')||'—'],
     ['Points Used',groupInvoicePoints(items,pointUsageEvents).map(g=>`${g.person} on ${g.day}: ${g.products.map(p=>`${p.name} ${p.points}${p.pointType}`).join(', ')}`).join('; ')||'—'],
     ...(refundEvent?[['Refunded Amount',money(refundEvent.amount)]]:[])],
   lines:items.map(x=>({label:x.name,detail:`Qty ${x.qty}, Rate ${money(x.price)}, Amount ${money(Number(x.qty)*Number(x.price))}, ${x.pointType||'Points'} ${Number(x.qty)*Number(x.pointValue||0)}, Delivered ${x.delivered}, Pending ${Math.max(0,Number(x.qty)-Number(x.delivered))}, Points ${x.pointUsed?'Used':Number(x.pointUsedQty||0)>0?'Partially Used':'Unused'}`})),
   totals:[['Grand Total',money(i.total)],['Total Paid (includes Advance)',money(i.paid)],['Payment Due',money(active?Math.max(0,Number(i.total)-Number(i.paid)):0)],['Unused Points Amount',money(active?unused.amount:0)],['Remaining Points',active?unused.points:0]],
   filename:invoicePdfName(view)+'.pdf'};
}
