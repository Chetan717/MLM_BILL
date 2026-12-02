import {INVOICE_THEMES} from './invoice-themes.js';
import React, {useEffect,useMemo,useState} from 'react';
import {Settings, Printer, Eye, Check, ShieldCheck, Receipt, Package, Users, Bell, Wallet} from 'lucide-react';
import {invoicePrintableDocument, openInvoicePrint} from './invoice-print.js';
import './settings.css';

export const SETTINGS_DEFAULTS = {
  general:{currency:'INR',language:'en',dateFormat:'DD/MM/YYYY',rowsPerPage:10},
  billing:{defaultPaymentMode:'Cash',showGST:false,terms:'',footer:'Thank you for your purchase.'},
  printing:{invoiceTheme:'primary',saleFormat:'A4 Detailed',quotationFormat:'A4',purchaseFormat:'A4',duesFormat:'80mm',deliveryFormat:'80mm',returnFormat:'80mm',showLogo:true,showAddress:true,showGST:true,showMobile:true,showPoints:true,showFooter:true,fontSize:12,copies:1,receiptFooter:'Thank you!'},
  inventory:{lowStockAlerts:true,defaultThreshold:10},
  customers:{messageSignature:''},
  notifications:{lowStock:true,pendingDues:true,pendingDelivery:true}
};
const SECTIONS=[['general','General & Franchise','Business profile, language and list display'],['billing','Invoice & Billing','Invoice defaults and invoice footer'],['printing','Print Settings','A4, 58mm and 80mm thermal receipts'],['finance','Sales & Payments','Ledger rules and cash/bank safeguards'],['inventory','Purchase & Stock','Low-stock and delivery rules'],['customers','Customers & WhatsApp','Customer and share preferences'],['staff','Staff & Permissions','Who can change financial settings'],['security','Security & Audit','Settings change and audit information'],['notifications','Notifications','Warning and reminder preferences']];
const PAPER_OPTIONS=['A4 Standard','A4 Detailed','A4 Minimal','Thermal Compact 58mm','Thermal Compact 80mm','Thermal Detailed 80mm'];
const SELECT_DOCS=[['saleFormat','Sale Invoice'],['quotationFormat','Quotation'],['purchaseFormat','Purchase / Order'],['duesFormat','Dues Receipt'],['deliveryFormat','Delivery Slip'],['returnFormat','Return / Refund']];
function Row({title,description,children}){return <div className="setting-line"><div><b>{title}</b>{description&&<small>{description}</small>}</div><div className="setting-control">{children}</div></div>}
function SettingSelect({value,onChange,options}){return <select value={value} onChange={e=>onChange(e.target.value)}>{options.map(opt=><option key={opt.value??opt} value={opt.value??opt}>{opt.label??opt}</option>)}</select>}
function Toggle({checked,onChange,label}){return <label className="setting-toggle"><input type="checkbox" checked={!!checked} onChange={e=>onChange(e.target.checked)}/><span>{label|| (checked?'Enabled':'Disabled')}</span></label>}
export default function SettingsPage({settings={},profile={},franchiseName='',account,onSave,onProfile,latestInvoice}){
 const [tab,setTab]=useState('general');
 const [draft,setDraft]=useState(()=>Object.fromEntries(Object.entries(SETTINGS_DEFAULTS).map(([key,defaults])=>[key,{...defaults,...(settings[key]||{})}])));
 const [message,setMessage]=useState('');
 const [docType,setDocType]=useState('saleFormat');
 const [preview,setPreview]=useState(false);
 useEffect(()=>setDraft(Object.fromEntries(Object.entries(SETTINGS_DEFAULTS).map(([key,defaults])=>[key,{...defaults,...(settings[key]||{})}]))),[settings]);
 const owner=account.role==='owner';
 const get=key=>draft[tab]?.[key];
 const set=(key,value)=>setDraft(p=>({...p,[tab]:{...p[tab],[key]:value}}));
 const update=async(section=tab)=>{
  if(!owner)return;
  setMessage('Saving...');
  try{await onSave(section,draft[section]);setMessage('Saved for this franchise. Changes are now effective.')}catch(e){setMessage('Not saved: '+e.message)}
 };
 const sample=useMemo(()=>{
  const invoice=latestInvoice?.invoice||{id:'TEST-001',date:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}),total:1500,paid:1000,items:[]};
  return {invoice,profile,franchiseName,customer:latestInvoice?.customer||{name:'Sample Customer',mobile:'98765XXXXX'},
   items:latestInvoice?.items||[{name:'Example Product',qty:1,price:1000,delivered:1,pointType:'SP',pointValue:10},{name:'Sample Product',qty:1,price:500,delivered:0,pointType:'None',pointValue:0}],deliveryHistory:latestInvoice?.deliveryHistory||[],printSettings:{...draft.printing},printFormat:draft.printing[docType],documentType:SELECT_DOCS.find(([key])=>key===docType)?.[1]||'Sale Invoice'};
 },[draft.printing,docType,profile,franchiseName,latestInvoice]);
 return <div className="settings-page"><div className="section-heading"><div><h2><Settings size={23}/> Settings</h2><p>All franchise settings in one place · stored securely per workspace</p></div></div>
  <div className="settings-grid"><nav className="settings-tabs" aria-label="Settings categories">{SECTIONS.map(([key,label,desc])=><button key={key} type="button" className={tab===key?'selected':''} onClick={()=>{setTab(key);setMessage('')}}><b>{label}</b><small>{desc}</small></button>)}</nav>
  <section className="panel settings-panel"><div className="settings-panel-head"><div><h3>{SECTIONS.find(x=>x[0]===tab)?.[1]}</h3><p>{SECTIONS.find(x=>x[0]===tab)?.[2]}</p></div>{owner?<span className="settings-authorized"><ShieldCheck size={16}/> Owner access</span>:<span>View only</span>}</div>
  {tab==='general'&&<>
    <Row title="Franchise Business Identity" description="Business name, logo, GST, phone and address (printed on invoice)"><button className="btn outline" type="button" onClick={onProfile}>Edit My Profile</button></Row>
    <Row title="Currency / Time Zone" description="Indian Rupee · Asia/Kolkata (fixed for accounting)"><strong>₹ INR · IST</strong></Row>
    <Row title="Date Format"><SettingSelect value={get('dateFormat')} onChange={v=>set('dateFormat',v)} options={['DD/MM/YYYY','YYYY-MM-DD']}/></Row>
    <Row title="Language preference"><SettingSelect value={get('language')} onChange={v=>set('language',v)} options={[{value:'en',label:'English'},{value:'hi',label:'Hindi (preference)'}]}/></Row>
    <Row title="Default rows per page"><SettingSelect value={get('rowsPerPage')} onChange={v=>set('rowsPerPage',Number(v))} options={[10,25,50]}/></Row>
  </>}
  {tab==='billing'&&<>
    <Row title="Invoice numbering" description="Sequential per franchise from 1; never reuse Cancelled/Deleted numbers"><strong>Automatic · locked</strong></Row>
    <Row title="Default payment method" description="Cash or Bank can still be changed on every transaction"><SettingSelect value={get('defaultPaymentMode')} onChange={v=>set('defaultPaymentMode',v)} options={['Cash','Bank']}/></Row>
    <Row title="Show GST information" description="Only displays stored GSTIN; does not invent tax"><Toggle checked={get('showGST')} onChange={v=>set('showGST',v)}/></Row>
    <Row title="Payment terms" ><textarea rows="3" value={get('terms')} maxLength={700} onChange={e=>set('terms',e.target.value)}/></Row>
    <Row title="Invoice footer message"><input value={get('footer')} maxLength={260} onChange={e=>set('footer',e.target.value)}/></Row>
    <p className="settings-note">Existing issued invoice totals remain unchanged when a display preference changes.</p>
  </>}
  {tab==='printing'&&<>
    <Row title="Change Invoice Format" description="One premium design for all old and new invoices and receipts; Primary keeps the existing layout."><SettingSelect value={get('invoiceTheme')||'primary'} onChange={v=>{set('invoiceTheme',v);setPreview(true)}} options={INVOICE_THEMES.map(x=>({value:x.id,label:x.name}))}/></Row>
    <p className="settings-note">Select a design, inspect Live Preview, then Save Print Settings. The selected design is stored per franchise and applies globally on the next Preview / Print / Save as PDF. Existing invoice figures do not change.</p>
    <p className="settings-note">Choose a default separately for each document. The browser uses your installed printer or Save as PDF; silent Bluetooth printing is not supported.</p>
    {SELECT_DOCS.map(([key,label])=><Row key={key} title={label}><SettingSelect value={get(key)} onChange={v=>{set(key,v);setPreview(false)}} options={PAPER_OPTIONS}/></Row>)}
    <div className="settings-subheading">Receipt appearance</div>
    {[["showLogo","Business logo"],["showAddress","Business address"],["showGST","GSTIN"],["showMobile","Contact number"],["showPoints","Product points"],["showFooter","Receipt footer"]].map(([key,label])=><Row key={key} title={label}><Toggle checked={get(key)} onChange={v=>set(key,v)}/></Row>)}
    <Row title="Font size"><SettingSelect value={get('fontSize')} onChange={v=>set('fontSize',Number(v))} options={[10,11,12,13,14]}/></Row>
    <Row title="Print copies"><SettingSelect value={get('copies')} onChange={v=>set('copies',Number(v))} options={[1,2,3]}/></Row>
    <Row title="Thermal receipt footer"><input maxLength={260} value={get('receiptFooter')} onChange={e=>set('receiptFooter',e.target.value)}/></Row>
    <div className="settings-print-action"><label>Preview document <SettingSelect value={docType} onChange={v=>setDocType(v)} options={SELECT_DOCS.map(([value,label])=>({value,label}))}/></label><button className="btn outline" type="button" onClick={()=>setPreview(v=>!v)}><Eye size={16}/> {preview?'Hide Preview':'Live Preview'}</button><button className="btn primary" type="button" onClick={()=>{if(!openInvoicePrint(sample))setMessage('Allow popup windows to open the system Print / Save PDF dialog')}}><Printer size={16}/> Test Print</button></div>
    {preview&&<><div className="settings-print-meta">Sample {sample.printFormat} · printer-dependent printable width</div><iframe title="Invoice paper preview" className={'settings-preview settings-preview-'+sample.printFormat.replace(/\W/g,'')} srcDoc={invoicePrintableDocument(sample)}/></>}
  </>}
  {tab==='finance'&&<><div className="settings-info"><Wallet size={22}/><div><b>Payment reconciliation controls</b><p>New Sale Payment + Dues Collection = Total Payment Received. Manual Cash/Bank Add and Adjust never count as sales collections.</p></div></div><p className="settings-note">Financial changes use server-side owner-only actions with mandatory reason, idempotency and audit history. Use Cash & Bank for Add/Adjust and Transfer.</p></>}
  {tab==='inventory'&&<><Row title="Low stock alerts"><Toggle checked={get('lowStockAlerts')} onChange={v=>set('lowStockAlerts',v)}/></Row><Row title="Default low stock threshold"><input type="number" min="0" max="100000" value={get('defaultThreshold')} onChange={e=>set('defaultThreshold',Number(e.target.value))}/></Row><p className="settings-note">Only delivered quantities reduce physical stock. Leakage arrivals never increase saleable stock. Existing individual product thresholds remain unchanged.</p></>}
  {tab==='customers'&&<><Row title="WhatsApp message signature"><textarea rows="3" maxLength={260} value={get('messageSignature')} onChange={e=>set('messageSignature',e.target.value)}/></Row><p className="settings-note">Sharing a PDF uses the device share sheet or manual attachment. A WhatsApp chat link does not attach files automatically.</p></>}
  {tab==='notifications'&&<>{[['lowStock','Low stock notifications'],['pendingDues','Pending customer dues reminders'],['pendingDelivery','Pending product delivery reminders']].map(([key,label])=><Row key={key} title={label}><Toggle checked={get(key)} onChange={v=>set(key,v)}/></Row>)}<p className="settings-note">These are display preferences; scheduled background notifications require separate provider integration.</p></>}
  {tab==='staff'&&<><div className="settings-info"><Users size={22}/><div><b>Owner-only protection</b><p>Only franchise owners can change settings, manually adjust Cash/Bank or change staff rights. Cashier access is blocked by the Worker, not only hidden in the browser.</p></div></div><p className="settings-note">Manage staff accounts from Staff & Permissions. Extra approval workflows are not enabled in this version.</p></>}
  {tab==='security'&&<><div className="settings-info"><ShieldCheck size={22}/><div><b>Audit and workspace isolation</b><p>Changes save to the franchise workspace in D1. Owner, timestamp, action, and field names are recorded. Other franchises cannot access this workspace.</p></div></div><p className="settings-note">Print settings do not silently change old financial entries. Password and session rules remain enforced by the Worker. Backups are managed separately by your Cloudflare administrator.</p></>}
  {message&&<p className="settings-feedback" role="status">{message}</p>}
  {owner&&['general','billing','printing','inventory','customers','notifications'].includes(tab)&&<div className="settings-footer"><button className="btn primary" type="button" onClick={()=>update()}><Check size={16}/> Save {SECTIONS.find(x=>x[0]===tab)?.[1]}</button></div>}
  </section></div></div>;
}
