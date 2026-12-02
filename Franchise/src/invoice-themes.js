/** Global invoice design selection. Layout only; accounting data is never mutated. */
export const INVOICE_THEMES = Object.freeze([
  {id:'primary',name:'Primary (Default)'},
  {id:'copper',name:'Copper'},
  {id:'cobalt',name:'Cobalt'},
  {id:'plum',name:'Plum Sidebar'},
  {id:'sand',name:'Classic Sand'},
  {id:'teal',name:'Teal'},
  {id:'emerald',name:'Emerald & White'},
  {id:'navy',name:'Navy & Gold'}
]);
export const INVOICE_THEME_IDS=INVOICE_THEMES.map(x=>x.id);
export function resolveInvoiceTheme(value){return INVOICE_THEME_IDS.includes(value)?value:'primary';}
/** Kept completely separate from A4 / thermal paper selection. */
export function invoiceThemeCss(theme){
  const t=resolveInvoiceTheme(theme);
  if(t==='primary')return '';
  const palettes={
    copper:['#9b573f','#6f3829','#fbf0e8','#ead6c7'],
    cobalt:['#2059a5','#142e55','#e9f2ff','#bfd4f7'],
    plum:['#56375d','#35243a','#f4edf5','#dbc6de'],
    sand:['#78644d','#483d30','#f8f3e7','#e5d9c5'],
    teal:['#087f86','#07555f','#e9f7f6','#bbe3df'],
    emerald:['#167755','#124d3b','#ecf8f0','#bee4ce'],
    navy:['#b59452','#162b46','#f6f3e9','#dfd2b1']
  };
  const [accent,dark,light,line]=palettes[t];
  const base=`.inv-sheet{color:${dark};font-family:Arial,Helvetica,sans-serif}.inv-topline{background:${dark};border-radius:0}.inv-brand{border-color:${line}}.inv-brand-info h1,.inv-info-card strong,.inv-product-name,.inv-small-title,.inv-payments b{color:${dark}}.inv-info-card,.inv-payments{border-color:${line}}.inv-table th{background:${dark};color:#fff}.inv-table tfoot td{background:${light};border-color:${line};color:${dark}}.inv-payments .inv-due{background:${light};color:${dark}}.inv-point-use b{color:${accent}}.inv-status.inv-done{background:${light};color:${dark}}.inv-footer{border-color:${line}}.inv-unused-totals{background:${light};border-color:${line}}`;
  const layout={
    copper:`.inv-topline{background:transparent;color:${dark};border-top:5px solid ${accent};border-bottom:1px solid ${line};padding:12px 0}.inv-brand{padding-top:29px}.inv-table th{background:${accent}}.inv-payments .inv-due{background:${accent};color:#fff}.inv-payments .inv-due b{color:#fff}`,
    cobalt:`.inv-sheet{border-top:9px solid ${accent}}.inv-topline{background:${accent};border-radius:6px}.inv-info-card{border-radius:10px}.inv-payments{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border:0;gap:8px}.inv-payments>div{display:block;background:${light};padding:12px;border:1px solid ${line};border-radius:8px}.inv-payments>div span,.inv-payments>div b{display:block}.inv-payments>div b{margin-top:5px;font-size:16px}.inv-payments .inv-due{background:${dark};color:white}.inv-payments .inv-due b{color:white}`,
    plum:`.inv-sheet{border-left:16px solid ${dark};padding-left:8mm}.inv-topline{background:transparent;color:${dark};border-bottom:3px solid ${accent};padding-left:0}.inv-brand{background:${light};padding:18px}.inv-table th{background:${accent}}.inv-info-card{border-left:4px solid ${accent}}.inv-payments .inv-due{background:${accent};color:#fff}.inv-payments .inv-due b{color:#fff}`,
    sand:`.inv-sheet{font-family:Georgia,'Times New Roman',serif}.inv-topline{background:${light};color:${dark};border-top:2px solid ${accent};border-bottom:2px solid ${accent}}.inv-brand{border-bottom:1px solid ${accent}}.inv-info-card{border:0;border-bottom:1px solid ${line};border-radius:0}.inv-table th{background:${light};color:${dark};border-bottom:2px solid ${accent}}.inv-table td{border-color:${line}}.inv-payments{border-radius:0}`,
    teal:`.inv-topline{background:${accent};padding:16px}.inv-brand{border:0}.inv-info-grid{background:${light};padding:12px}.inv-info-card{background:#fff}.inv-table th{background:${dark}}.inv-payments .inv-due{background:${accent};color:#fff}.inv-payments .inv-due b{color:#fff}`,
    emerald:`.inv-brand{justify-content:center;text-align:center}.inv-brand-info h1{color:${accent}}.inv-topline{background:transparent;color:${dark};border-bottom:4px solid ${accent}}.inv-info-card{border:0;border-bottom:1px solid ${line};border-radius:0}.inv-table th{background:${accent}}.inv-payments{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;border:0}.inv-payments>div{background:${light};border:0;display:block}.inv-payments>div b{display:block;font-size:15px}.inv-payments .inv-due{background:${dark};color:#fff}.inv-payments .inv-due b{color:#fff}`,
    navy:`.inv-topline{background:${dark};color:${accent};padding:19px 15px;border-bottom:4px solid ${accent}}.inv-brand{padding-top:25px}.inv-table th{background:${dark};border-bottom:3px solid ${accent}}.inv-table tbody tr:nth-child(even){background:#f7f8fa}.inv-table tfoot td{background:${light};color:${dark}}.inv-payments .inv-due{background:${accent};color:#fff}.inv-payments .inv-due b{color:#fff}.inv-info-card{border-top:3px solid ${accent}}`
  };
  return base+layout[t];
}
export function recordThemeCss(theme){
 const t=resolveInvoiceTheme(theme);
 if(t==='primary')return '';
 const palette={copper:['#9b573f','#fbf0e8'],cobalt:['#2059a5','#e9f2ff'],plum:['#56375d','#f4edf5'],sand:['#78644d','#f8f3e7'],teal:['#087f86','#e9f7f6'],emerald:['#167755','#ecf8f0'],navy:['#162b46','#f6f3e9']};
 const [dark,light]=palette[t];
 return `.paper header{background:${dark};color:white;padding:14px}.paper h1,.paper h2{color:inherit}.record-meta{background:${light};padding:12px}.record-total{background:${light};border-color:${dark};padding:11px}.record-line{border-color:${dark}33}.paper footer{border-top:2px solid ${dark};padding-top:9px}${t==='plum'?`.paper{border-left:8px solid ${dark}}`:''}${t==='sand'?`.paper{font-family:Georgia,serif}`:''}${t==='navy'?`.paper header{border-bottom:4px solid #b59452}`:''}`;
}
/** Thermal receipts keep readable high-contrast monochrome styling. */
export function thermalThemeCss(theme){
 const t=resolveInvoiceTheme(theme);
 if(t==='primary')return '';
 const layout=t==='plum'?'.receipt-paper{border-left:2px solid #111;padding-left:2mm}':t==='sand'?'.receipt-paper{font-family:Georgia,serif}':t==='cobalt'?'.receipt-total>div{border:1px solid #aaa;padding:3px}':t==='navy'?'.receipt-paper header{border-top:4px double #111}':'';
 return `.receipt-paper header{border-bottom:3px solid #111;padding:8px 0}.receipt-code{border:1px solid #111;display:inline-block;padding:3px 8px}.receipt-total .due{border:2px solid #111;padding:7px}.receipt-item{border-color:#777}${layout}`;
}
