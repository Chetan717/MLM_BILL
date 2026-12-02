import {recordThemeCss,thermalThemeCss} from './invoice-themes.js';
/** User-controlled printer dialog for quotation, purchase, dues, delivery and return records. */
import {safeText,invoicePdfName} from './invoice-print.js';
const date=s=>safeText(s||'—');
const docs={
 'Sale Invoice':'saleFormat', 'Quotation':'quotationFormat','Purchase Order':'purchaseFormat',
 'Purchase Invoice':'purchaseFormat','Customer Dues':'duesFormat','Dues Receipt':'duesFormat',
 'Product Delivery':'deliveryFormat','Pending Product Delivery':'deliveryFormat',
 'Return / Refund':'returnFormat', 'Return / Refund / Exchange':'returnFormat'
};
export function recordPrintFormat(record,settings={}){
 const kind=docs[record.type]|| (String(record.type||'').toLowerCase().includes('delivery')?'deliveryFormat':String(record.type||'').toLowerCase().includes('point')?'saleFormat':'purchaseFormat');
 return settings[kind]||'A4';
}
export function recordPrintableDocument(record,{printing={},profile={},businessName='Franchise'}={}){
 const fmt=recordPrintFormat(record,printing),thermal=fmt!=='A4';
 const docTitle=safeText(record.title||record.type||'Record');
 const logo=printing.showLogo!==false&&profile.logo&&/^\/(?!\/)[\w\-./?=&%]+$/.test(profile.logo)?`<img class="record-logo" src="${safeText(profile.logo)}" alt="Logo"/>`:'';
 const rows=[...(record.fields||[]).map(([label,value])=>[label,value]),...(record.lines||[]).map(x=>[x.label,x.detail])];
 const fields=rows.map(([label,value])=>`<div class="record-line"><span>${safeText(label)}</span><strong>${safeText(value)}</strong></div>`).join('');
 const totals=(record.totals||[]).map(([label,value])=>`<div class="record-line record-total"><span>${safeText(label)}</span><strong>${safeText(value)}</strong></div>`).join('');
 const footer=printing.showFooter===false?'':`<footer>${safeText(printing.receiptFooter||'Thank you!')}</footer>`;
 const usableWidth=fmt==='58mm'?'48mm':fmt==='80mm'?'72mm':'190mm';
 const css=`*{box-sizing:border-box}html,body{padding:0;margin:0;background:#fff;color:#111;font:${Math.min(14,Math.max(10,Number(printing.fontSize)||12))}px/1.45 Arial,Helvetica,sans-serif}.paper{width:${usableWidth};max-width:${usableWidth};margin:0 auto;padding:${thermal?'2mm 1mm':'10mm'};overflow-wrap:anywhere}.record-logo{width:${thermal?'30px':'65px'};height:auto;object-fit:contain}header{text-align:center;border-bottom:${thermal?'1px dashed #333':'2px solid #224e72'};padding:8px 0 12px}h1{font-size:${thermal?'1.17em':'1.6em'};margin:4px 0}h2{font-size:${thermal?'1.05em':'1.25em'};margin:9px 0}.record-meta{padding:10px 0;border-bottom:1px dashed #777}.record-line{padding:7px 0;border-bottom:1px dotted #aaa;display:flex;align-items:flex-start;justify-content:space-between;gap:10px}.record-line span{min-width:34%;color:#333}.record-line strong{text-align:right;font-size:.95em;overflow-wrap:anywhere}.record-total{font-weight:800;border-bottom:1px solid #555}footer{text-align:center;margin:16px 0 4px}.paper>*{break-inside:avoid}.record-line{break-inside:avoid} @page{size:${thermal?'auto':'A4 portrait'};margin:${thermal?'0':'9mm'}}@media print{html,body,.paper{margin:0!important;padding:${thermal?'0':'0'}!important;background:#fff!important}.paper{width:${usableWidth};box-shadow:none}}@media screen{body{background:#e8eef5;padding:12px}.paper{background:white;box-shadow:0 5px 20px #0002}}`;
 const profileLine=[profile.ownerName?`Owner / Contact: ${profile.ownerName}`:'',printing.showAddress!==false?profile.address:'',printing.showMobile!==false&&profile.mobile?`Mobile: ${profile.mobile}`:'',profile.email?`Email: ${profile.email}`:'',printing.showGST!==false&&profile.gst?`GSTIN: ${profile.gst}`:''].filter(Boolean).map(x=>`<div>${safeText(x)}</div>`).join('');
 const html=`<main class="paper"><header>${logo}<h1>${safeText(profile.franchiseName||businessName)}</h1>${profileLine}<h2>${docTitle}</h2></header><section class="record-meta"><div class="record-line"><span>Record No.</span><strong>${safeText(record.reference||'—')}</strong></div><div class="record-line"><span>Date</span><strong>${date(record.date)}</strong></div><div class="record-line"><span>Contact</span><strong>${safeText(record.contact||'—')}</strong></div>${printing.showMobile!==false&&record.mobile?`<div class="record-line"><span>Mobile</span><strong>${safeText(record.mobile)}</strong></div>`:''}</section><section>${fields}</section><section>${totals}</section>${footer}</main>`;
 return `<!doctype html><html lang="en" data-print-paper="${safeText(fmt)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${docTitle}</title><style>${css}${thermal?thermalThemeCss(printing.invoiceTheme):recordThemeCss(printing.invoiceTheme)}</style></head><body>${html}</body></html>`;
}
export function openRecordPrint(record,options){
 const popup=window.open('','_blank');if(!popup)return false;
 popup.document.open();popup.document.write(recordPrintableDocument(record,options));popup.document.close();
 const launch=()=>{if(!popup.closed){popup.focus();popup.print();}};
 if(popup.document.readyState==='complete')launch();else popup.addEventListener('load',launch,{once:true});
 return true;
}
