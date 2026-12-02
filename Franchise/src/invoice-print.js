import {invoiceThemeCss,thermalThemeCss} from './invoice-themes.js';
/**
 * Isolated customer invoice document.
 * Deliberately contains NO SaaS header, navigation, buttons, user/session or URL.
 * Uses HTML escaping for all user-supplied labels. Browser Save as PDF uses the document title.
 */
import { unusedPointTotals } from './points-summary.js';
export const safeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rupee = n => '₹' + Number(n || 0).toLocaleString('en-IN', {maximumFractionDigits: 2});
const safeNumber = n => Number.isFinite(Number(n)) ? Number(n) : 0;
const slug = s => String(s || '').normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0,55) || 'Unknown';
const htmlBreaks = value => safeText(value).replace(/\n/g,'<br>');

export function invoicePdfName(input) {
  const invoice = input.invoice || {};
  const names = (input.items || []).map(i => i.name).filter(Boolean);
  // Keep the date and invoice number even if the user added many different products.
  const productSegment = (names.length ? names.map(slug).join('_') : 'Products').slice(0,110).replace(/[_-]+$/g,'');
  const dateSegment = String(invoice.date || '').replace(/[^0-9-]/g,'').slice(0,10) || 'Undated';
  return `Invoice_${slug(invoice.id)}_${slug(input.customer?.name)}_${productSegment}_${dateSegment}`;
}

// Group point usage by the same person AND India-local calendar day. Dates remain distinct.
export function groupInvoicePoints(items=[],pointUsageEvents=[]) {
 if(pointUsageEvents.length)return pointUsageEvents.map(e=>({person:e.personName||'Unknown',day:e.date||String(e.at||'').slice(0,10),pointIds:e.pointId?[e.pointId]:[],products:(e.products||[]).map(p=>({name:p.productName||p.productId,pointType:p.pointType,points:Number(p.points||0),timestamp:e.at||e.date}))}));
 const groups=new Map();
 for(const it of items){
   if(!it.pointUsed || !it.pointUsedAt)continue;
   const when=new Date(it.pointUsedAt);
   const day=Number.isNaN(when.getTime())?'Unknown date':when.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
   const person=String(it.pointPerson||'Unknown');
   const key=it.pointUsageId?JSON.stringify(['event',it.pointUsageId]):JSON.stringify(['legacy',it.pointUsedAt,it.productId||it.name]);
   if(!groups.has(key))groups.set(key,{person,day,pointIds:[],products:[]});
   if(it.pointId&&!groups.get(key).pointIds.includes(it.pointId))groups.get(key).pointIds.push(it.pointId);
   groups.get(key).products.push({name:it.name,pointType:it.pointType,points:safeNumber(it.pointValue)*safeNumber(it.qty),timestamp:it.pointUsedAt});
 }
 return [...groups.values()];
}

// One delivery operation becomes one customer-facing statement. Older records
// without an operation ID are grouped only if the exact receiver + timestamp match.
export function groupInvoiceDeliveries(events=[],items=[]){
  const grouped=new Map();
  for(const [index,event] of events.entries()){
    if(!Number(event.qty))continue;
    const recipient=String(event.recipientName||'—');
    const stamp=event.at||event.date||'';
    // Legacy rows may have identical timestamps; never group date-only rows across operations.
    const stableKey=event.deliveryOperationId?JSON.stringify(['operation',event.deliveryOperationId,recipient]):event.at?JSON.stringify(['legacy-at',recipient,event.at]):JSON.stringify(['legacy-row',event.id||index]);
    if(!grouped.has(stableKey))grouped.set(stableKey,{recipient,at:stamp,products:[]});
    grouped.get(stableKey).products.push({name:items.find(it=>it.productId===event.productId)?.name||event.productName||event.productId,qty:Number(event.qty)});
  }
  return [...grouped.values()];
}

export function invoiceViewHtml(input) {
  const {invoice = {}, customer = {}, profile = {}, franchiseName = 'Franchise', items = [], deliveryHistory=[],refundEvent=null,invoicePayments=[],invoiceAdvances=[],pointUsageEvents=[]} = input;
  const nonSale=!!input.nonSaleDocument;
  const isQuotation=String(input.documentType||'').toUpperCase().includes('QUOTATION');
  const isAdvanceReceipt=String(input.documentType||'').toUpperCase().includes('ADVANCE RECEIPT');
  const totalQty = items.reduce((s,x) => s+safeNumber(x.qty),0);
  const totalDelivered = items.reduce((s,x) => s+safeNumber(x.delivered),0);
  const total = safeNumber(invoice.total);
  const paid = safeNumber(invoice.paid);
  const closed=['Cancelled','Deleted','Refunded'].includes(invoice.status);
  const due = closed?0:Math.max(0,total-paid);
  const advanceApplied=invoiceAdvances.length?invoiceAdvances.reduce((n,a)=>n+Math.max(0,Number(a.amount||0)-Number(a.released||0)-Number(a.refunded||0)),0):safeNumber(invoice.advanceApplied);
  const cashNew=invoicePayments.filter(p=>['sale','mrp','mrp_sale','mrpSale'].includes(p.type)&&p.mode==='Cash').reduce((n,p)=>n+Number(p.amount||0),0);
  const bankNew=invoicePayments.filter(p=>['sale','mrp','mrp_sale','mrpSale'].includes(p.type)&&p.mode==='Bank').reduce((n,p)=>n+Number(p.amount||0),0);
  const cashReceived=input.paymentBreakdown?safeNumber(input.paymentBreakdown.cash):cashNew;
  const bankReceived=input.paymentBreakdown?safeNumber(input.paymentBreakdown.bank):bankNew;
  const pointTotals = {};
  for (const it of items) {
    const t = String(it.pointType || '').toUpperCase();
    if (['SP','BV','PV'].includes(t)) pointTotals[t] = (pointTotals[t]||0) + safeNumber(it.pointValue)*safeNumber(it.qty);
  }
  const pointSummary = Object.entries(pointTotals).map(([k,v])=>`${k}: ${v}`).join(' · ') || '—';
  const groupedPoints = groupInvoicePoints(items,pointUsageEvents);
  const unused = closed?{amount:0,points:0}:unusedPointTotals(items,!!invoice.pointUsed);
  const pointUsedHtml=groupedPoints.map(g=>`<div class="inv-point-use"><b>${safeText(g.products.map(p=>`${p.name} ${p.points}${p.pointType||'P'}`).join(', '))} — Point Used By ${safeText(g.person)}</b><div>${safeText(g.day)}${g.pointIds.length?' · Distributor ID: '+safeText(g.pointIds.join(', ')):''} · ${safeText([...new Set(g.products.map(p=>new Date(p.timestamp).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})))].join(', '))}</div></div>`).join('');
  const deliveryEvents=deliveryHistory.filter(h=>h.invoiceId===invoice.id);
  const receiverHtml=groupInvoiceDeliveries(deliveryEvents,items).map(g=>{
    const when=g.at&&!Number.isNaN(new Date(g.at).getTime())?new Date(g.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):g.at||'—';
    return `<div class="inv-delivery-event"><b>${safeText(g.products.map(p=>`${p.name} ${p.qty} pcs`).join(', '))} delivered to ${safeText(g.recipient)}</b><div>${safeText(when)}</div></div>`;
  }).join('');
  const voidStatus=['Cancelled','Deleted','Refunded'].includes(invoice.status)?invoice.status.toUpperCase():'';
  const rows = items.map((x,index)=>{
    const qty=safeNumber(x.qty), delivered=Math.max(0,safeNumber(x.delivered));
    const pending=Math.max(0,qty-delivered);
    const price=safeNumber(x.price);
    const pointLabel=['SP','BV','PV'].includes(String(x.pointType).toUpperCase())
      ? `${String(x.pointType).toUpperCase()}: ${safeNumber(x.pointValue)*qty}` : '—';
    const deliveryLabel = closed ? '<span class="inv-status inv-pending">Delivery closed</span>' : pending ? `<span class="inv-status inv-pending">${pending} pcs pending</span>` : '<span class="inv-status inv-done">Delivered</span>';
    return `<tr><td class="inv-num">${index+1}</td><td class="inv-product-name">${safeText(x.name)}</td><td class="inv-num">${qty}</td><td class="inv-money">${safeText(rupee(price))}</td><td class="inv-point">${safeText(pointLabel)}</td><td class="inv-money">${safeText(rupee(price*qty))}</td><td>${nonSale?'—':deliveryLabel}</td></tr>`;
  }).join('');
  // User-uploaded logo URLs originate from own private R2 route and are only loaded if available.
  const logo = /^\/(?!\/)[\w\-./?=&%]+$/.test(String(profile.logo||'')) || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(profile.logo||''))
    ? `<img class="inv-logo" src="${safeText(profile.logo)}" alt="Company logo" />` : '';
  return `<section class="inv-sheet" aria-label="Sales Invoice">
    ${(input.watermark||voidStatus)?`<div class="inv-void-watermark" aria-label="${safeText(input.watermark||voidStatus)}">${safeText(input.watermark||voidStatus)}</div>`:""}
    <header class="inv-topline"><span>${safeText(input.documentType||'SALES INVOICE')}</span><span class="inv-topline-right">${safeText(invoice.id)}</span></header>
    <div class="inv-brand">${logo}<div class="inv-brand-info"><h1>${safeText(profile.franchiseName||franchiseName)}</h1>${profile.address?`<div>${htmlBreaks(profile.address)}</div>`:''}<div class="inv-contact">${profile.mobile?`Mobile: ${safeText(profile.mobile)}`:''}${profile.email?` &nbsp; · &nbsp; ${safeText(profile.email)}`:''}</div>${profile.gst?`<div class="inv-gst">GSTIN: ${safeText(profile.gst)}</div>`:''}</div></div>
    <div class="inv-info-grid"><div class="inv-info-card"><div class="inv-label">BILL TO</div><strong>${safeText(customer.name || 'Customer')}</strong>${customer.mobile?`<div>Mobile: ${safeText(customer.mobile)}</div>`:''}${customer.address?`<div>${htmlBreaks(customer.address)}</div>`:''}</div><div class="inv-info-card inv-info-right"><div><span class="inv-label">Invoice No.</span><strong>${safeText(invoice.id)}</strong></div>${nonSale?'':`<div><span class="inv-label">Delivery Code</span><strong class="inv-delivery-code">${safeText(invoice.deliveryCode??'—')}</strong></div>`}<div><span class="inv-label">Invoice Date &amp; Time</span><strong>${safeText(invoice.createdAt?new Date(invoice.createdAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):invoice.date || '—')}</strong></div></div></div>
    ${isAdvanceReceipt?'':`<div class="inv-table-wrap"><table class="inv-table"><thead><tr><th class="inv-num">#</th><th>Product / Item</th><th class="inv-num">Qty</th><th class="inv-money">Price</th><th>Points</th><th class="inv-money">Amount</th><th>Delivery</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td></td><td>TOTAL</td><td class="inv-num">${totalQty}</td><td></td><td>${safeText(pointSummary)}</td><td class="inv-money">${safeText(rupee(total))}</td><td>${closed?'Delivery closed':totalQty-totalDelivered>0?`${totalQty-totalDelivered} pcs pending`:'All delivered'}</td></tr></tfoot></table></div>`}
    <div class="inv-bottom">
    ${!nonSale&&!isAdvanceReceipt?`<div class="inv-bottom-left">${voidStatus?`<div class="inv-void-label">Invoice ${safeText(voidStatus)} · ${safeText(invoice.voidReason||'')}</div>`:''}${nonSale?'':`<div class="inv-small-title">DELIVERY STATUS</div>`}<div>${closed?'<b>Delivery closed (invoice void/refund)</b>':totalQty-totalDelivered>0?`Pending Delivery: <b>${totalQty-totalDelivered} pcs</b>`:'<b>All products delivered</b>'}</div><div class="inv-point-line">Points: <b>${safeText(pointSummary)}</b></div><div class="inv-unused-totals"><div>Total Amount (Unused Point Products): <b>${safeText(rupee(unused.amount))}</b></div><div>Remaining Points To Use: <b>${safeText(unused.points)} Points</b></div></div><div>Point Status: <b>${closed?'Closed / No Points Pending':items.some(it=>it.pointUsed||Number(it.pointUsedQty)>0)?(items.every(it=>it.pointUsed||!['SP','BV','PV'].includes(String(it.pointType)))?'Used':'Partially Used'):'Unused'}</b></div>${pointUsedHtml}${receiverHtml?'<div class="inv-small-title inv-delivery-header">RECEIVED PRODUCTS</div>':''}${receiverHtml}</div>`:''}
    ${isQuotation?'':`<div class="inv-payments">
      ${invoice.mrpTotal!==undefined?`<div><span>MRP Subtotal</span><b>${safeText(rupee(invoice.mrpTotal))}</b></div><div><span>Discount (${safeText(invoice.discountPercent??0)}%)</span><b>-${safeText(rupee(invoice.discountAmount||0))}</b></div>`:''}
      <div><span>${isAdvanceReceipt?'Advance Amount':'Invoice Amount'}</span><b>${safeText(rupee(total))}</b></div>
      ${closed?`<div><span>Refunded</span><b>${safeText(rupee(refundEvent?.amount||0))}</b></div>`:`${!isAdvanceReceipt&&advanceApplied>0?`<div><span>Advance Adjusted</span><b>${safeText(rupee(advanceApplied))}</b></div>`:''}${!isAdvanceReceipt&&cashReceived>0?`<div><span>Cash Received</span><b>${safeText(rupee(cashReceived))}</b></div>`:''}${!isAdvanceReceipt&&bankReceived>0?`<div><span>Bank Received</span><b>${safeText(rupee(bankReceived))}</b></div>`:''}${isAdvanceReceipt?'':`<div><span>Total Paid (incl. Advance)</span><b>${safeText(rupee(paid))}</b></div>`}`}
      ${isAdvanceReceipt?'':`<div class="inv-due"><span>${input.paymentBreakdown?'Dues':'Payment Due'}</span><b>${safeText(rupee(due))}</b></div>`}
    </div>`}</div>
    <footer class="inv-footer"><div>Computer-generated invoice · Amounts in INR<br>${safeText(input.billingSettings?.terms||'')}</div><div>${safeText(input.billingSettings?.footer||'Thank you for your purchase.')}<div class="inv-signature">${signatureImage(profile)}Authorised Signature</div></div></footer>
  </section>`;
}

function signatureImage(profile){const src=String(profile?.signature||'');return /^\/api\/files\/[0-9a-f-]{36}$/i.test(src)?`<img class="invoice-signature-image" src="${safeText(src)}" alt="Authorised Signature"/>`:'';}
export const INVOICE_STYLE = `
.inv-sheet{position:relative;isolation:isolate}.inv-void-watermark{position:absolute;z-index:4;pointer-events:none;left:50%;top:42%;transform:translate(-50%,-50%) rotate(-28deg);font:bold clamp(46px,9vw,94px)/1 Arial,sans-serif;letter-spacing:4px;color:#d43b3b;opacity:.25;border:8px solid currentColor;padding:18px 30px;border-radius:12px;white-space:nowrap}.inv-void-label{background:#fff1f1;color:#b32424;font-weight:800;padding:9px;margin-bottom:12px;border-radius:6px}.inv-unused-totals{border:1px solid #d7e7ef;border-radius:6px;background:#f4fafc;padding:8px 10px;margin:9px 0;font-weight:600}.inv-unused-totals>div{margin:2px 0}.inv-unused-totals b{color:#123b63;font-weight:800}.inv-point-use,.inv-delivery-event{padding:6px 0;font-size:10px;border-bottom:1px solid #edf0f4}.inv-point-use b{color:#1d3c65}.inv-point-use div,.inv-delivery-event div{color:#71839b}.inv-delivery-header{margin-top:14px}
:root{color-scheme:light}*{box-sizing:border-box}
.inv-sheet{background:#fff;color:#1c2d44;font:12px/1.55 Arial,Helvetica,sans-serif;margin:0 auto;max-width:190mm;padding:12mm 10mm 9mm;min-height:220mm}
.inv-topline{display:flex;justify-content:space-between;align-items:center;background:#173d64;color:white;padding:9px 15px;font-size:12px;font-weight:800;letter-spacing:1.6px;border-radius:5px}
.inv-topline-right{letter-spacing:.5px;font-size:11px}.inv-brand{display:flex;gap:16px;align-items:center;padding:21px 3px 18px;border-bottom:2px solid #e4edf5}.inv-logo{width:73px;height:73px;object-fit:contain;flex-shrink:0}.inv-brand-info h1{margin:0 0 5px;color:#113354;font-size:23px;letter-spacing:.2px;line-height:1.2}.inv-brand-info div{font-size:11px;color:#56697f}.inv-gst{font-weight:700;color:#29496c!important}.inv-info-grid{display:grid;grid-template-columns:1fr 1fr;gap:13px;margin:19px 0}.inv-info-card{border:1px solid #dce6ef;border-radius:7px;padding:12px 14px;min-height:91px;overflow-wrap:anywhere}.inv-info-card strong{display:block;font-size:14px;color:#173d64;margin:3px 0}.inv-info-right{display:grid;gap:8px}.inv-info-right>div{display:flex;justify-content:space-between;gap:10px}.inv-info-right strong{margin:0;font-size:12px;text-align:right}.inv-label{color:#72849a;font-size:9px;letter-spacing:1.3px;font-weight:800}.inv-table-wrap{width:100%;overflow-x:auto}.inv-table{width:100%;border-collapse:collapse;table-layout:fixed;text-align:left;font-size:10px}.inv-table th{background:#eaf1f8;color:#284866;font-size:9px;letter-spacing:.3px;padding:10px 6px;white-space:normal}.inv-table td{border-bottom:1px solid #e5ebf1;padding:10px 6px;vertical-align:top;overflow-wrap:anywhere}.inv-table thead th:nth-child(1){width:5%}.inv-table thead th:nth-child(2){width:27%}.inv-table thead th:nth-child(3){width:7%}.inv-table thead th:nth-child(4){width:14%}.inv-table thead th:nth-child(5){width:12%}.inv-table thead th:nth-child(6){width:15%}.inv-table thead th:nth-child(7){width:20%}.inv-num{text-align:center}.inv-money{text-align:right;white-space:nowrap}.inv-product-name{font-weight:700;color:#263d56}.inv-point{font-size:10px}.inv-table tfoot td{background:#edf4fb;border-top:2px solid #b6cbdf;border-bottom:none;color:#193e66;font-weight:800}.inv-status{display:inline-block;border-radius:4px;padding:3px 5px;font-size:9px;font-weight:700;line-height:1.4}.inv-pending{background:#fff0d8;color:#98600a}.inv-done{background:#ddf8e9;color:#0b7646}.inv-bottom{display:grid;grid-template-columns:1.05fr .95fr;gap:22px;margin:21px 0 25px}.inv-bottom-left{font-size:11px;color:#42576e;line-height:1.8}.inv-small-title{font-weight:800;color:#173d64;letter-spacing:.7px;margin-bottom:5px}.inv-point-line{margin:5px 0}.inv-payments{border:1px solid #dce6ef;border-radius:7px;overflow:hidden}.inv-payments>div{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 13px;font-size:11px;border-bottom:1px solid #e7edf3}.inv-payments>div:last-child{border-bottom:0}.inv-payments b{font-size:13px;color:#1a3c5c}.inv-payments .inv-due{background:#eaf2fb;color:#173d64;font-weight:800}.invoice-signature-image{display:block;max-width:130px;width:auto;height:auto;max-height:60px;object-fit:contain;margin:0 0 4px auto}.inv-signature{margin-top:20px;border-top:1px solid #9ca7b5;text-align:right;padding-top:4px;font-weight:700}.inv-delivery-code{font-size:16px;color:#991d2c!important;letter-spacing:2px}.inv-footer{display:flex;justify-content:space-between;gap:10px;border-top:1px solid #dce6ef;padding-top:10px;margin-top:25px;color:#72849a;font-size:9px}
@media print{@page{size:A4 portrait;margin:9mm}html,body{background:#fff!important;margin:0!important;padding:0!important;min-height:0!important}.inv-sheet{max-width:none;width:100%;padding:0;min-height:0;margin:0;border:0}.inv-info-card,.inv-bottom,.inv-brand,.inv-topline,.inv-table tfoot{break-inside:avoid}.inv-table tr{break-inside:avoid;page-break-inside:avoid}.inv-table thead{display:table-header-group}.inv-table tfoot{display:table-row-group}.inv-topline,.inv-table th,.inv-table tfoot td,.inv-payments .inv-due,.inv-status{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
@media screen{body{background:#f0f3f8;padding:12px}.inv-sheet{box-shadow:0 10px 40px #22354f16;border-radius:8px}}
`;

/** Compact, invoice-only thermal printing. No app shell or session data. */
export function thermalReceiptDocument(input) {
  const {invoice={},customer={},profile={},items=[]}=input;
  const opts=input.printSettings||{};
  const chosen=input.printFormat || opts.saleFormat || '80mm';
  const fmt=String(chosen).includes('58mm')?'58mm':'80mm';
  if(!['58mm','80mm'].includes(fmt))throw new Error('Unsupported receipt format');
  const detailed=chosen==='Thermal Detailed 80mm';
  const isQuotation=String(input.documentType||'').toUpperCase().includes('QUOTATION');
  const isAdvanceReceipt=String(input.documentType||'').toUpperCase().includes('ADVANCE RECEIPT');
  const width=fmt==='58mm'?48:72; // Printable width is smaller than paper width.
  const amt=Number(invoice.total||0),paid=Number(invoice.paid||0);
  const closed=['Cancelled','Deleted','Refunded'].includes(invoice.status),refundEvent=input.refundEvent||null;
  const date=invoice.createdAt?new Date(invoice.createdAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):String(invoice.date||'');
  const receiptLogo=opts.showLogo!==false && profile.logo && (/^\/(?!\/)[\w\-./?=&%]+$/.test(String(profile.logo))||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(profile.logo)))?`<img class="receipt-logo" src="${safeText(profile.logo)}" alt="Business logo"/>`:'';
  const taxText=opts.showGST!==false&&profile.gst?`<div>GSTIN: ${safeText(profile.gst)}</div>`:'';
  const lines=items.map((it,n)=>{
    const unit=Number(it.price||0),q=Number(it.qty||0);
    const hasPoints=opts.showPoints!==false&&['SP','BV','PV'].includes(String(it.pointType));
    const point=hasPoints?`${safeText(it.pointType)}: ${safeText(Number(it.pointValue||0)*q)}`:'—';
    const name=String(it.name||'Item');
    // Compact single-row layout for normal names; progressively reduce font for long names.
    // Extreme product names may wrap rather than being cropped or overlaid.
    const size=fmt==='58mm'?(name.length>20?6.3:name.length>13?7:7.7):(name.length>30?7:name.length>19?8:9);
    return `<tr class="receipt-item"><td class="receipt-item-name" style="font-size:${size}px"><b>${n+1}. ${safeText(name)}</b></td><td class="receipt-item-point">${point}</td><td class="receipt-item-multiply">${safeText(q)} × ${safeText(rupee(unit))}</td><td class="receipt-item-value">${safeText(rupee(unit*q))}</td></tr>`;
  }).join('');
  const linesTable=`<table class="receipt-lines receipt-items" aria-label="Purchased products"><colgroup><col style="width:${fmt==='58mm'?'29':'36'}%"><col style="width:${fmt==='58mm'?'17':'16'}%"><col style="width:${fmt==='58mm'?'31':'27'}%"><col style="width:${fmt==='58mm'?'23':'21'}%"></colgroup><thead><tr><th>Product</th><th>SP</th><th>Qty × Rate</th><th>Amount</th></tr></thead><tbody>${lines}</tbody></table>`;
  const status=input.watermark?`<div class="receipt-void">${safeText(input.watermark)}</div>`:['Cancelled','Deleted','Refunded'].includes(invoice.status)?`<div class="receipt-void">${safeText(String(invoice.status).toUpperCase())}</div>`:'';
  const docType=safeText(input.documentType||'Sale Invoice');
  const footer=opts.showFooter===false?'':`<div class="receipt-footer">${safeText(opts.receiptFooter||input.billingSettings?.footer||'Thank you!')}</div>`;
  const font=Math.min(14,Math.max(10,Number(opts.fontSize)||12));
  const branding=[opts.showAddress!==false?profile.address:'',opts.showMobile!==false&&profile.mobile?'Mobile: '+profile.mobile:''].filter(Boolean).map(x=>`<div>${safeText(x)}</div>`).join('');
  const html=`<main class="receipt-paper">${status}<header>${receiptLogo}<h1>${safeText(profile.franchiseName||input.franchiseName||'Franchise')}</h1>${branding}${taxText}<h2>${docType}</h2></header><div class="receipt-meta"><div><span>Number</span><b>${safeText(invoice.id||'TEST')}</b></div><div><span>Date</span><b>${safeText(date)}</b></div><div><span>Customer</span><b>${safeText(customer.name||'Customer')}</b></div>${opts.showMobile!==false&&customer.mobile?`<div><span>Mobile</span><b>${safeText(customer.mobile)}</b></div>`:''}${customer.address?`<div><span>Address</span><b>${safeText(customer.address)}</b></div>`:''}${input.nonSaleDocument?'':`<div><span>Delivery Code</span><b class="receipt-code">${safeText(invoice.deliveryCode??'—')}</b></div>`}</div>${isAdvanceReceipt?'':linesTable}${isQuotation?'':`<div class="receipt-total">${invoice.mrpTotal!==undefined?`<div><span>MRP Subtotal</span><strong>${safeText(rupee(invoice.mrpTotal))}</strong></div><div><span>Discount ${safeText(invoice.discountPercent??0)}%</span><strong>-${safeText(rupee(invoice.discountAmount||0))}</strong></div>`:''}<div><span>${isAdvanceReceipt?'Advance Amount':'Grand Total'}</span><strong>${safeText(rupee(amt))}</strong></div>${closed?`<div><span>Refunded / Reversed</span><strong>${safeText(rupee(refundEvent?.amount||0))}</strong></div>`:`${!isAdvanceReceipt&&safeNumber(invoice.advanceApplied)>0?`<div><span>Advance Adjusted</span><strong>${safeText(rupee(invoice.advanceApplied))}</strong></div>`:''}${isAdvanceReceipt?'':`<div><span>Total Paid (incl. Advance)</span><strong>${safeText(rupee(paid))}</strong></div>`}`}${input.paymentBreakdown?`${safeNumber(input.paymentBreakdown.cash)>0?`<div><span>Cash Received</span><strong>${safeText(rupee(input.paymentBreakdown.cash))}</strong></div>`:''}${safeNumber(input.paymentBreakdown.bank)>0?`<div><span>Bank Received</span><strong>${safeText(rupee(input.paymentBreakdown.bank))}</strong></div>`:''}`:''}${isAdvanceReceipt?'':`<div class="due"><span>${input.paymentBreakdown?'Dues':'Payment Due'}</span><strong>${safeText(rupee(closed?0:Math.max(0,amt-paid)))}</strong></div>`}`}</div><div class="receipt-meta">${input.nonSaleDocument?'':`<div><span>Delivery</span><b>${safeText(items.reduce((n,x)=>n+safeNumber(x.delivered),0))} delivered / ${safeText(items.reduce((n,x)=>n+Math.max(0,safeNumber(x.qty)-safeNumber(x.delivered)),0))} pending</b></div>`}${opts.showPoints!==false&&!input.nonSaleDocument?`<div><span>Invoice Points</span><b>${safeText(items.reduce((n,x)=>n+safeNumber(x.pointValue)*safeNumber(x.qty),0))}</b></div>`:''}${detailed&&input.showAdvancePaymentMethod?`<div><span>Mode</span><b>${safeText([...new Set((input.invoicePayments||[]).map(x=>x.mode))].join(' + ')||'—')}</b></div><div><span>Tax</span><b>${safeText(invoice.taxAmount?rupee(invoice.taxAmount):'Only if applicable')}</b></div>`:''}</div>${footer}<div class="thermal-signature">${signatureImage(profile)}Authorised Signature</div><small class="receipt-copy">Customer / Office Copy</small></main>`;
  const css=`*{box-sizing:border-box}html,body{margin:0;padding:0;background:white;color:#111;font:normal ${font}px/1.4 Arial,Helvetica,sans-serif}.receipt-paper{width:${width}mm;max-width:${width}mm;margin:0 auto;padding:2mm 1mm;overflow-wrap:anywhere}.receipt-paper header{text-align:center;border-bottom:1px dashed #444;padding:5px 0 9px}.receipt-logo{display:block;width:22mm;max-height:22mm;object-fit:contain;margin:2px auto 5px}.receipt-code{letter-spacing:1.2px;font-weight:900;font-size:1.2em}.receipt-paper h1{font-size:1.2em;margin:4px 0;font-weight:800}.receipt-paper h2{font-size:1.05em;margin:9px 0 1px;letter-spacing:.5px}.receipt-meta{padding:9px 0;border-bottom:1px dashed #444}.receipt-meta>div{display:flex;justify-content:space-between;gap:6px;margin:3px 0}.receipt-meta b{text-align:right;overflow-wrap:anywhere}.receipt-item{padding:8px 0;border-bottom:1px dotted #999}.receipt-item small{display:block;font-size:.85em;color:#555;margin-top:3px}.item-amount{display:flex;justify-content:space-between;gap:5px;margin-top:4px}.item-amount strong{text-align:right}.receipt-total{padding:10px 0;border-bottom:1px dashed #444}.receipt-total>div{display:flex;justify-content:space-between;gap:7px;padding:2px 0}.receipt-total .due{font-weight:800;border-top:1px solid #aaa;margin-top:6px;padding-top:6px}.receipt-footer{text-align:center;padding:12px 0;white-space:pre-wrap}.thermal-signature{text-align:right;border-top:1px solid #777;padding-top:4px;margin-top:10px;font-size:.85em}.invoice-signature-image{display:block;max-width:65%;max-height:15mm;width:auto;height:auto;object-fit:contain;margin:0 0 4px auto}.receipt-copy{display:block;text-align:center;padding-bottom:4px}.receipt-void{font-size:20px;font-weight:900;letter-spacing:1px;text-align:center;border:3px solid #111;padding:9px}.receipt-paper>*{break-inside:avoid}.receipt-item{break-inside:avoid}
.receipt-items{width:100%;table-layout:fixed;border-collapse:collapse;margin:5px 0 6px;font-size:${fmt==='58mm'?'7.25':'9'}px;line-height:1.12}
.receipt-items th{padding:3px 1px 4px;border-bottom:1px dashed #444;font-size:.88em;text-align:left;font-weight:900;white-space:nowrap}
.receipt-items td{padding:4px 1px;border-bottom:1px dotted #aaa;font-weight:800;vertical-align:top;overflow-wrap:anywhere;word-break:normal}
.receipt-items .receipt-item{padding:0;border-bottom:0}
.receipt-items .receipt-item-point,.receipt-items .receipt-item-multiply{white-space:nowrap;letter-spacing:-.25px}
.receipt-items .receipt-item-point{font-size:${fmt==='58mm'?'6.7':'8'}px}
.receipt-items .receipt-item-multiply{font-size:${fmt==='58mm'?'6.6':'8.4'}px}
.receipt-items .receipt-item-value,.receipt-items th:last-child{text-align:right;white-space:nowrap;font-weight:900;letter-spacing:-.3px}
.receipt-items .receipt-item-value{font-size:${fmt==='58mm'?'6.8':'8.6'}px}
@page{size:auto;margin:0}@media print{html,body{width:${width}mm!important;max-width:${width}mm!important;margin:0!important;padding:0!important;background:white!important}.receipt-paper{margin:0;width:${width}mm;max-width:${width}mm;box-shadow:none!important}}@media screen{body{padding:10px;background:#e8edf3}.receipt-paper{background:white;box-shadow:0 4px 20px #0002}}`;
  return `<!doctype html><html lang="en" data-paper="${safeText(fmt)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeText(invoicePdfName(input))}</title><style>${css}${thermalThemeCss(opts.invoiceTheme)}</style></head><body>${html}</body></html>`;
}

export function invoicePrintableDocument(input) {
  const title = invoicePdfName(input);
  // Use an absolute base URL from the current application origin so private logo
  // assets (if provided) can load in the popup using the user's current session.
  const base = typeof window !== 'undefined' ? safeText(window.location.origin + '/') : '';
  const fmt=input.printFormat||input.printSettings?.saleFormat||'A4 Detailed';
  if(fmt.includes('Thermal')||fmt==='58mm'||fmt==='80mm')return thermalReceiptDocument({...input,printFormat:fmt});
  const opts=input.printSettings||{};
  const visibleProfile={...(input.profile||{})};
  if(opts.showLogo===false)visibleProfile.logo='';
  if(opts.showAddress===false)visibleProfile.address='';
  if(opts.showGST===false)visibleProfile.gst='';
  if(opts.showMobile===false)visibleProfile.mobile='';
  const nonSaleHide=input.nonSaleDocument?'.inv-table th:nth-child(7),.inv-table td:nth-child(7),.inv-bottom-left{display:none!important}':'';
  const formatStyles=fmt==='A4 Minimal'&&!input.nonSaleDocument?'.inv-point-line,.inv-point-use,.inv-unused-totals,.inv-delivery-event,.inv-delivery-header,.inv-table th:nth-child(5),.inv-table td:nth-child(5){display:none!important}.inv-bottom-left .inv-small-title{display:none!important}':fmt==='A4 Standard'?'.inv-point-use,.inv-delivery-event,.inv-unused-totals{display:none!important}':'';
  const themeStyles=invoiceThemeCss(opts.invoiceTheme);
  const overrides=`${themeStyles}${nonSaleHide}${formatStyles}${opts.showPoints===false?'.inv-table th:nth-child(5),.inv-table td:nth-child(5),.inv-point-line,.inv-point-use,.inv-unused-totals{display:none!important}':''}${opts.showFooter===false?'.inv-footer{display:none!important}':''}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${safeText(title)}</title>${base?`<base href="${base}">`:''}<style>${INVOICE_STYLE}${overrides}</style></head><body>${invoiceViewHtml({...input,profile:visibleProfile})}</body></html>`;
}

export function openInvoicePrint(input) {
  // Must run directly in a click handler to avoid popup blockers.
  const popup = window.open('', '_blank');
  if (!popup) return false;
  popup.document.open();
  popup.document.write(invoicePrintableDocument(input));
  popup.document.close();
  const ready = () => {
    const imgs = [...popup.document.images];
    Promise.all(imgs.map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});setTimeout(resolve,1500)}))).then(()=>{
      if (!popup.closed) {popup.focus();popup.print();}
    });
  };
  if (popup.document.readyState === 'complete') ready();
  else popup.addEventListener('load', ready, {once:true});
  return true;
}
