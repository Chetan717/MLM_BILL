import React, { useMemo, useState, useEffect } from 'react';

import { LayoutDashboard, Users, Receipt, Truck, Wallet, Package, AlertTriangle, ClipboardList, RefreshCcw, Settings, ShieldCheck, History, BarChart3, MessageCircle, Menu, Search, Plus, Check, ArrowRightLeft, Building2, Store, LogOut, Download, Send, ChevronDown, CalendarDays, Landmark, Banknote, Boxes, PackageCheck, Coins, RotateCcw, FileText, Eye, Trash2, ChevronRight, UserCircle, FilePlus2, Quote } from 'lucide-react';

import './style.css';
import { invoicePrintableDocument, invoicePdfName, openInvoicePrint } from './invoice-print.js';
import { unusedPointTotals } from './points-summary.js';
import { orderPaymentSummary,orderPaidAmount,purchaseReceivedAmount } from './order-payment.js';
import { sendRecordPdf,sharePhone } from './share-pdf.js';
import {invoiceUrl,invoiceShareMessage} from './invoice-link.js';
import {openRecordPrint} from './record-print.js';
import SettingsPage from './SettingsPage.jsx';
import {reportSummary,advanceReceiptAvailable,activeAdvanceForInvoice} from './report-summary.js';
import {openStockCheckPrint,stockCheckSummaries} from './stock-check-report.js';
import {EXPORT_PAGES,listExportData,downloadListCsv,downloadListPdf} from './list-exports.js';
import {STAFF_PERMISSION_TREE,pageGrants,normalizeStaffGrants} from './permissions.js';
import {requiredStock} from './required-stock.js';
const WhatsAppLogo=({size=19})=><svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.02 0C5.43 0 .06 5.37.05 11.97c0 2.11.55 4.17 1.6 5.99L0 24l6.19-1.62a11.94 11.94 0 0 0 5.82 1.48h.01c6.59 0 11.96-5.37 11.98-11.97a11.87 11.87 0 0 0-3.48-8.41Zm-8.5 18.36a9.95 9.95 0 0 1-5.07-1.39l-.36-.21-3.76.98 1-3.66-.24-.38a9.95 9.95 0 0 1-1.53-5.21C2.07 6.49 6.53 2.03 12.03 2.03a9.9 9.9 0 0 1 7.02 2.91 9.86 9.86 0 0 1 2.9 7.03c-.02 5.5-4.47 9.87-9.93 9.87Zm5.45-7.42c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.95 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.47-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.18-.3-.02-.46.13-.61.14-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.48-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.05 1.02-1.05 2.48s1.08 2.87 1.23 3.07c.15.2 2.13 3.26 5.16 4.57.72.31 1.29.49 1.73.63.72.23 1.37.2 1.89.12.58-.09 1.77-.73 2.02-1.44.25-.72.25-1.33.17-1.44-.07-.12-.27-.2-.57-.35Z"/></svg>;
const money = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const uid = p => p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
const clone = x => JSON.parse(JSON.stringify(x));
const dateTime = () => new Date().toLocaleString('en-IN', {timeZone:'Asia/Kolkata',hour12:true});
const nextNumber = (prefix, rows, digits=1, start=0) => prefix + String(Math.max(start, ...rows.map(x=> Number(String(x.id).replace(/\D/g,''))||0))+1).padStart(digits,'0');
const NO_SETTINGS = Object.freeze({});
const ListRowsContext = React.createContext(10);
const DATE_FILTER_PAGES = new Set(['Sale List','Product Delivery','Pending Product Delivery','Customer Dues','Quotation','Order List','Purchase List','Leakage Claims','Company Dues','Cash & Bank','Daily Cash Closing','Stock Check','Return / Refund / Exchange','Advance Payment Received','Pending Point','Approved Point List','Expense List']);
const navGroups = [{ name: 'Dashboard', icon: LayoutDashboard, page: 'Dashboard' }, { name: 'Sale', icon: Receipt, children: [['New sale', 'New Sale'], ['Sale list', 'Sale List'], ['New sale Mrp', 'New Sale MRP'], ['Mrp sale list', 'MRP Bill List'], ['Quotation', 'Quotation'], ['Customer history', 'Customer History']] }, { name: 'Product', icon: Package, children: [['Add Product', 'Add Product'], ['Product Delivery', 'Product Delivery'], ['Pending Product Delivery', 'Pending Product Delivery'], ['Return / Refund / Exchange', 'Return / Refund / Exchange']] }, { name: 'Purchase', icon: Building2, children: [['New Order', 'New Order'], ['Order List', 'Order List'], ['Order Received List', 'Purchase List']] }, { name: 'Stock', icon: Boxes, children: [['Stock','Stock'], ['Low Alert Stock','Low Stock Alert'], ['Adjust Stock','Adjust Stock'], ['Stock Check','Stock Check'], ['Leakage Claim','Leakage Claims']] }, { name: 'Payment', icon: Wallet, children: [['Advance Payment Received','Advance Payment Received'], ['Customer Dues', 'Customer Dues'], ['Company Dues', 'Company Dues'], ['Cash & Bank', 'Cash & Bank'], ['Daily Cash Closing', 'Daily Cash Closing']] }, { name: 'Invoice Point', icon: ClipboardList, children: [['Pending Point', 'Pending Point'], ['Approved Point List', 'Approved Point List'], ['Required Stock','Required Stock']] }, { name: 'Expense', icon: Wallet, children: [['Add Expense','Add Expense'],['Expense List','Expense List']] }, { name: 'Staff & Permissions', icon: ShieldCheck, page: 'Staff & Permissions' }, { name: 'Audit History', icon: History, page: 'Audit History' }, { name: 'Reports', icon: BarChart3, page: 'Reports' }, { name: 'WhatsApp Connection', icon: WhatsAppLogo, page: 'WhatsApp Connection' }, { name: 'Settings', icon: Settings, page: 'Settings' }, { name: 'My Profile', icon: UserCircle, page: 'My Profile' }];

// Display pagination limits rendered rows to avoid large table layouts on phones.
// Totals are computed from the entire filtered dataset, not just the visible page.
const PAGE_SIZES = [10,25,50];
function Pager({length,page,pageSize,setPage,setPageSize}){
  const totalPages=Math.max(1,Math.ceil(length/pageSize));
  if(length<=10)return null;
  const from=length===0?0:Math.min(length,(page-1)*pageSize+1);
  const to=Math.min(length,page*pageSize);
  return <nav className="list-pager" aria-label="List pagination">
    <span className="pager-count">{from}–{to} of {length}</span>
    <label className="pager-size">Rows <select aria-label="Rows per page" value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1)}}>{PAGE_SIZES.map(n=><option value={n} key={n}>{n}</option>)}</select></label>
    <div className="pager-controls"><button type="button" disabled={page<=1} onClick={()=>setPage(1)} aria-label="First page">«</button><button type="button" disabled={page<=1} onClick={()=>setPage(v=>Math.max(1,v-1))} aria-label="Previous page">‹</button><span>Page {page} / {totalPages}</span><button type="button" disabled={page>=totalPages} onClick={()=>setPage(v=>Math.min(totalPages,v+1))} aria-label="Next page">›</button><button type="button" disabled={page>=totalPages} onClick={()=>setPage(totalPages)} aria-label="Last page">»</button></div>
  </nav>;
}
function usePager(length,resetKey){
  const preferredRows=React.useContext(ListRowsContext);
  const [page,setPage]=useState(1),[pageSize,setPageSize]=useState(preferredRows);
  useEffect(()=>{setPageSize(preferredRows);setPage(1)},[preferredRows]);
  useEffect(()=>setPage(1),[resetKey]);
  const totalPages=Math.max(1,Math.ceil(length/pageSize));
  const actual=Math.min(page,totalPages);
  return {page:actual,pageSize,setPage,setPageSize,start:(actual-1)*pageSize};
}
function PaginatedTable({heads,rows,resetKey}){
  const pg=usePager(rows.length,resetKey);
  return <section className="paged-list"><div className="table-wrap paginated-table" role="region" aria-label="Records" tabIndex="0"><table><thead><tr>{heads.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead><tbody>{rows.length?rows.slice(pg.start,pg.start+pg.pageSize).map((row,i)=><tr key={pg.start+i}>{row.map((value,j)=><td key={j} data-label={String(heads[j]||'')}>{value}</td>)}</tr>):<tr><td colSpan={heads.length} className="empty">No records</td></tr>}</tbody></table></div><Pager length={rows.length} {...pg}/></section>;
}
function PaginatedCards({items,renderItem,resetKey}){
  const pg=usePager(items.length,resetKey);
  return <section className="paged-list"><div className="cards3">{items.slice(pg.start,pg.start+pg.pageSize).map(renderItem)}</div>{items.length===0&&<p className="empty">No customers found</p>}<Pager length={items.length} {...pg}/></section>;
}
function StaffPermissionEditor({selected,onChange}){
 const set=new Set(selected||[]),toggle=(keys,checked)=>onChange(checked?[...new Set([...(selected||[]),...keys])]:
 (selected||[]).filter(x=>!keys.includes(x)));
 return <div className="staff-permission-editor"><p className="hint">Owner can grant Menu → Submenu → individual actions. Unchecked actions are blocked by the Worker API.</p>
 {STAFF_PERMISSION_TREE.map(group=><fieldset className="permission-menu" key={group.menu}><legend>{group.menu}</legend>
 {group.submenus.map(sub=>{const keys=[...new Set(sub.actions.map(a=>a[1]))];return <div className="permission-submenu" key={sub.page}>
 <label className="permission-submenu-label"><input type="checkbox" checked={keys.every(k=>set.has(k))} onChange={e=>toggle(keys,e.target.checked)}/><strong>{sub.name}</strong></label>
 <div className="permission-actions">{sub.actions.map(([label,key])=><label key={sub.name+key+label}><input type="checkbox" checked={set.has(key)} onChange={e=>toggle([key],e.target.checked)}/>{label}</label>)}</div>
 </div>})}</fieldset>)}
 </div>;
}
export default function App({initialDb,onCommand,account,onChangePassword,onSaveRecoveryEmail,onLogout}) {
    const [db, setDb] = useState(()=>clone(initialDb));
    const [page, setPage] = useState('Dashboard');
    const [sidebar, setSidebar] = useState(() => typeof window !== 'undefined' ? window.innerWidth > 800 : true);
    const [franchise, setFranchise] = useState('fr1');
    const role = account.role.charAt(0).toUpperCase()+account.role.slice(1);
    const [toast, setToast] = useState(null);
    const toastTimer=React.useRef(null);
    useEffect(()=>()=>clearTimeout(toastTimer.current),[]);
    const [query, setQuery] = useState('');
    const [modal, setModal] = useState(null);
    const [draft, setDraft] = useState({});
    const [cart, setCart] = useState([]);
    const [deliver, setDeliver] = useState({});
    const [mrpCart,setMrpCart]=useState([]);
    const [instantDeliveryGrant,setInstantDeliveryGrant]=useState('');
    const [invoicePrintFormat,setInvoicePrintFormat]=useState('');
    const [stockCheckQty,setStockCheckQty] = useState({});
    const [deliveryRecipient,setDeliveryRecipient]=useState('');
    const [shareBusy,setShareBusy]=useState(false);
    const [shareRecord,setShareRecord]=useState(null);
    const [invoiceLink,setInvoiceLink]=useState('');
    const [invoiceLinkExpiry,setInvoiceLinkExpiry]=useState('');
    const [invoiceLinkError,setInvoiceLinkError]=useState('');
    const [activeInvoice, setActiveInvoice] = useState('');
    const [tab, setTab] = useState('available');
    const [filter, setFilter] = useState('');
    const [groups, setGroups] = useState({ Sale: true });
    const [pointSelection,setPointSelection]=useState({});
    const bankTotal=()=>Array.isArray(draft.bankPayments)?draft.bankPayments.reduce((a,r)=>a+(Number(r.amount)||0),0):Number(draft.online||0);
    const bankPayload=()=>Array.isArray(draft.bankPayments)?{online:0,bankPayments:draft.bankPayments.map(r=>({amount:Number(r.amount),utr:r.utr||''}))}:{online:Number(draft.online||0),utr:draft.utr||''};
    const bankEditor=()=> <div className="split-box"><h4>Bank Payments / Separate UTRs</h4>
      {!Array.isArray(draft.bankPayments)?<div className="formgrid">{field('online','Bank Received','number')}{Number(draft.online||0)>0&&field('utr','Bank UTR *')}</div>:
      draft.bankPayments.map((r,i)=><div className="formgrid" key={i}><label className="field"><span>Bank Payment {i+1} (₹)</span><input type="number" min="0.01" step="0.01" value={r.amount} onChange={e=>setDraft(d=>({...d,bankPayments:d.bankPayments.map((v,n)=>n===i?{...v,amount:e.target.value}:v)}))}/></label><label className="field"><span>Unique UTR {i+1}</span><input value={r.utr||''} onChange={e=>setDraft(d=>({...d,bankPayments:d.bankPayments.map((v,n)=>n===i?{...v,utr:e.target.value}:v)}))}/></label><button type="button" className="btn outline" onClick={()=>setDraft(d=>({...d,bankPayments:d.bankPayments.filter((_,n)=>n!==i)}))}>Remove</button></div>)}
      <button type="button" className="btn outline" onClick={()=>setDraft(d=>({...d,online:0,utr:'',bankPayments:[...(d.bankPayments|| (Number(d.online||0)>0?[{amount:d.online,utr:d.utr||''}]:[])),{amount:'',utr:''}]}))}>+ Add Bank Payment</button>
      <p className="hint">Bank total: {money(bankTotal())}. Every transfer needs its own unique UTR.</p></div>;

    const legacyPages=account.role==='cashier'?new Set(['Dashboard','New Sale','Sale List','Quotation','Customer History','Product Delivery','Pending Product Delivery','Customer Dues','My Profile']):account.role==='manager'?new Set(navGroups.flatMap(g=>g.children?g.children.map(x=>x[1]):[g.page]).filter(x=>!['Staff & Permissions','Add Expense','Expense List'].includes(x))):null;
    const canAction=(key)=>account.role==='owner'||(Array.isArray(account.permissions)?account.permissions.includes(key):
      account.role==='manager'?!['expense.add','expense.return','view.expense','staff.create','staff.permissions','staff.status','sale.refund','stock.adjust','finance.manual','cash.transfer','order.delete','quotation.delete'].includes(key):
      ['sale.create','mrp.create','customer.add','dues.receive','delivery.confirm','quotation.create','quotation.update'].includes(key));
    const canPage=(pg)=>account.role==='owner'||pg==='Dashboard'||pg==='My Profile'||(
      Array.isArray(account.permissions)?pageGrants(pg).some(canAction):legacyPages?.has(pg));
    const visibleNavGroups=navGroups.map(g=>g.children?{...g,children:g.children.filter(x=>canPage(x[1]))}:g).filter(g=>g.children?g.children.length:canPage(g.page));
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [customerTerm, setCustomerTerm] = useState('');
    const [customerSuggestions, setCustomerSuggestions] = useState(true);
    // List pagination is handled inside each table so filters reset its page automatically.
    const [stockTab,setStockTab]=useState('physical');
    const [orderCart, setOrderCart] = useState([]);
    const [quoteCart, setQuoteCart] = useState([]);
    const [receiveQty, setReceiveQty] = useState({});
    const [replacementQty, setReplacementQty] = useState({});
    const [returnQty, setReturnQty] = useState({});
    const [refundGoods,setRefundGoods] = useState({});
    const [returnSearch, setReturnSearch] = useState('');
    const [quotationTerm, setQuotationTerm] = useState('');
    const [companyTerm,setCompanyTerm]=useState('');
    const [staffGrants,setStaffGrants]=useState([]);
    const [advanceSuggestions,setAdvanceSuggestions]=useState(true);
    // An edited order keeps previous payments; only additional payment is collected.
    // For a new order payment defaults to total. Manual partial entry is respected.
    useEffect(()=>{
      if(modal!=='order')return;
      const order=db.orders.find(o=>o.id===draft.orderId);
      const summary=orderPaymentSummary(order,orderCart,db.products,db.companyDuesPayments||[]);
      setDraft(d=>{
        if(d.paymentTouched && d.autoOrderTotal===summary.total)return d;
        const key=d.orderId?'additionalPayment':'payment';
        const auto=d.orderId?summary.due:summary.total;
        if(Number(d[key])===auto&&d.autoOrderTotal===summary.total)return d;
        return {...d,[key]:auto,autoOrderTotal:summary.total};
      });
    },[orderCart,modal,db.products,db.orders,db.companyDuesPayments]);
    useEffect(()=>{
      if(modal!=='sale'||!draft.editInvoiceId)return;
      const current=db.invoices.find(i=>i.id===draft.editInvoiceId);
      if(!current)return;
      const revised=cart.reduce((total,it)=>total+Number(current.items.find(x=>x.productId===it.productId)?.price ?? db.products.find(x=>x.id===it.productId)?.sale ?? 0)*Number(it.qty||0),0);
      const payable=Math.max(0,Math.round((revised-Number(current.paid||0))*100)/100);
      setDraft(d=>{
        if(d.autoSaleTotal===revised)return d;
        const defaultMode=db.settings?.billing?.defaultPaymentMode||'Cash';return {...d,cash:defaultMode==='Cash'?payable:0,online:defaultMode==='Bank'?payable:0,salePaymentTouched:false,autoSaleTotal:revised};
      });
    },[modal,draft.editInvoiceId,cart,db.invoices,db.products]);
    useEffect(() => { setDb(clone(initialDb)); }, [initialDb]);
    useEffect(()=>{
      const outside=e=>document.querySelectorAll('details.action-dropdown[open]').forEach(el=>{if(!el.contains(e.target))el.open=false;});
      const escape=e=>{if(e.key==='Escape')document.querySelectorAll('details.action-dropdown[open]').forEach(el=>el.open=false);};
      document.addEventListener('pointerdown',outside);
      document.addEventListener('keydown',escape);
      return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
    },[]);
    const notify = (message,error=false) => { clearTimeout(toastTimer.current);setToast({message,error});toastTimer.current=setTimeout(()=>setToast(null),3500); };
    const audit = (action, detail, by = role) => ({ id: uid('AUD'), date: today(), action, detail, by });

    const customer = id => db.customers.find(x => x.id === id) || { name: 'Unknown', mobile: '—' };
    const product = id => db.products.find(x => x.id === id) || { name: 'Unknown', sale: 0, sp: 0, bv: 0, pv: 0, stock: 0 };
    const isActive = i => !['Cancelled','Deleted','Refunded'].includes(i.status);
    const isPointUsed=i=>!!i.pointUsed||i.items.some(x=>x.pointUsed||Number(x.pointUsedQty||0)>0);
    const hasReturns=i=>db.returns.some(r=>r.invoiceId===i.id);
    const invoiceDue = i => isActive(i) ? Math.max(0, i.total - i.paid) : 0;
    const advanceByCustomer = id => (db.advanceReceipts||[]).filter(r=>r.customerId===id).map(r=>({...r,available:advanceReceiptAvailable(db,r)}));
    const advanceSelected = db.advanceReceipts?.find(r=>r.id===draft.advanceReceiptId);
    const advanceCustomerId=draft.customerId||db.customers.find(c=>c.mobile===draft.mobile)?.id||'';
    const eligibleAdvance=!!advanceCustomerId&&advanceByCustomer(advanceCustomerId).some(r=>r.available>0);
    const advanceOnly=eligibleAdvance&&draft.advancePaymentMode==='Advance Payment';
    const advAllocatedInSale = !eligibleAdvance||draft.advancePaymentMode==='New Payment'?0:Number(draft.advanceAmount||0);
    const pending = i => isActive(i) ? i.items.reduce((a, x) => a + x.qty - x.delivered, 0) : 0;
    const netPayments=db.payments.map(p=>({...p,amount:Math.max(0,Number(p.amount||0)-(db.paymentReversals||[]).filter(r=>r.paymentId===p.id).reduce((t,r)=>t+Number(r.amount||0),0))})).filter(p=>p.amount>0);
    const cashIn = db.payments.filter(x => x.mode === 'Cash').reduce((s, x) => s + x.amount, 0);
    const bankIn = db.payments.filter(x => x.mode === 'Bank').reduce((s, x) => s + x.amount, 0);
    const distributorCashReturn = (db.distributorReturns||[]).filter(x=>x.mode==='Cash').reduce((t,x)=>t+Number(x.amount||0),0);
    const distributorBankReturn = (db.distributorReturns||[]).filter(x=>x.mode==='Bank').reduce((t,x)=>t+Number(x.amount||0),0);
    const cashOut = db.orders.filter(x => x.paymentMode === 'Cash').reduce((s, x) => s + x.payment, 0) + (db.companyDuesPayments||[]).filter(x=>x.mode==='Cash').reduce((s,x)=>s+x.amount,0) + db.returns.filter(x => x.mode === 'Cash'&&!x.reversalBacked).reduce((s, x) => s + x.amount, 0) + (db.paymentReversals||[]).filter(x=>x.mode==='Cash'&&!x.payoutId).reduce((s,x)=>s+x.amount,0) - (db.orderRefunds||[]).filter(x=>x.mode==='Cash').reduce((s,x)=>s+x.amount,0) + distributorCashReturn;
    const bankOut = db.orders.filter(x => x.paymentMode === 'Bank').reduce((s, x) => s + x.payment, 0) + (db.companyDuesPayments||[]).filter(x=>x.mode==='Bank').reduce((s,x)=>s+x.amount,0) + db.returns.filter(x => x.mode === 'Bank'&&!x.reversalBacked).reduce((s, x) => s + x.amount, 0) + (db.paymentReversals||[]).filter(x=>x.mode==='Bank'&&!x.payoutId).reduce((s,x)=>s+x.amount,0) - (db.orderRefunds||[]).filter(x=>x.mode==='Bank').reduce((s,x)=>s+x.amount,0) + distributorBankReturn;
    const transfers = db.transfers.reduce((s, x) => s + x.amount, 0);
    const expenses=(db.expenses||[]);
    const outstandingExpense=expenses.filter(x=>x.status!=='Returned').reduce((n,x)=>n+Math.max(0,Number(x.amount||0)-Number(x.returnAmount||0)),0);
    const expenseNet=mode=>expenses.reduce((n,x)=>n-(x.mode===mode?Number(x.amount||0):0)+(x.returns?.length?x.returns.filter(r=>r.mode===mode).reduce((t,r)=>t+Number(r.amount||0),0):(x.returnMode===mode?Number(x.returnAmount||0):0)),0);
    const cash = expenseNet('Cash') + db.cashOpening + cashIn - cashOut - transfers + (db.advanceReceipts||[]).filter(x=>x.mode==='Cash').reduce((n,x)=>n+x.amount,0) - (db.advanceReturns||[]).filter(x=>x.mode==='Cash').reduce((n,x)=>n+x.amount,0) - (db.refundPayouts||[]).filter(x=>x.mode==='Cash').reduce((n,x)=>n+x.amount,0) + (db.manualEntries||[]).filter(x=>x.mode==='Cash'&&x.status!=='Reversed').reduce((t,x)=>t+Number(x.amount||0),0);
    const bank = expenseNet('Bank') + db.bankOpening + bankIn - bankOut + transfers + (db.advanceReceipts||[]).filter(x=>x.mode==='Bank').reduce((n,x)=>n+x.amount,0) - (db.advanceReturns||[]).filter(x=>x.mode==='Bank').reduce((n,x)=>n+x.amount,0) - (db.refundPayouts||[]).filter(x=>x.mode==='Bank').reduce((n,x)=>n+x.amount,0) + (db.manualEntries||[]).filter(x=>x.mode==='Bank'&&x.status!=='Reversed').reduce((t,x)=>t+Number(x.amount||0),0);
    const sum = (xs) => xs.reduce((s, x) => s + x, 0);
    const dayPays = netPayments.filter(x => x.date === today());
    const newPayment = sum(dayPays.filter(x => x.type === 'sale').map(x => x.amount));
    const duesPayment = sum(dayPays.filter(x => x.type === 'dues').map(x => x.amount));
    const todaySummary=reportSummary(db,today(),today());
    const rangeSummary=reportSummary(db,dateFrom,dateTo);
    const totalPayment = todaySummary.totalPaymentReceived;
    const newSale = sum(db.invoices.filter(x => x.date === today() && isActive(x)).map(x => x.total));
    const due = sum(db.invoices.map(invoiceDue));
    const pendingPcs = sum(db.invoices.map(pending));
    const pendingRows = db.invoices.filter(isActive).flatMap(i => i.items.filter(x => x.qty > x.delivered).map(x => ({ ...x, invoice: i, customer: customer(i.customerId), product: product(x.productId) })));
    const pendingInvoices = db.invoices.filter(i=>isActive(i)&&pending(i)>0);
    const companyPaid = orderId => sum((db.companyDuesPayments||[]).filter(p=>p.orderId===orderId).map(p=>p.amount));
    const companyDue = order => Math.max(0,Number(order.orderTotal||0)-Number(order.payment||0)-companyPaid(order.id));
    const low = db.settings?.inventory?.lowStockAlerts===false?[]:db.products.filter(p => p.stock <= p.min);
    const currentFranchise = db.franchises.find(f => f.id === franchise) || db.franchises[0];
    const currentProfile = db.profiles?.[franchise] || {};
    const inRange = date => (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
    const filteredInvoices = db.invoices.filter(i => inRange(i.date) && (i.id + customer(i.customerId).name + customer(i.customerId).mobile).toLowerCase().includes(filter.toLowerCase()));
    const filteredPayments = netPayments.filter(x => inRange(x.date));
    const rangeSales = rangeSummary.totalSale;
    const trendDays = Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return d.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})});
    const rangeNewPaid = rangeSummary.newSalePayment;
    const rangeDuesPaid = rangeSummary.duesCollectionPayment;
    const pointEligible=(inv,it)=>isActive(inv)&&!hasReturns(inv)&&['SP','BV','PV'].includes(it.pointType||'')&&Number(it.pointValue)>0;
    const pointsRemaining=i=>i.items.some(x=>pointEligible(i,x)&&!x.pointUsed&&!i.pointUsed&&Number(x.qty)>Number(x.pointUsedQty||0));
    const shortage=useMemo(()=>page==='Required Stock'?requiredStock(db):null,[page,db.invoices,db.products,db.returns]);
    const monthKey=today().slice(0,7);
    const monthPointUsed=sum((db.pointUsageEvents||[]).filter(e=>String(e.date||e.at).startsWith(monthKey)).map(e=>Number(e.points||0)))+sum(db.invoices.flatMap(i=>i.items.filter(x=>x.pointUsed&&!x.pointUsageId&&(x.pointUsedAt||'').startsWith(monthKey)).map(x=>Number(x.pointValue||0)*Number(x.qty||0))));
    const stockValue=sum(db.products.map(p=>p.stock*p.purchase));
    const mostSold=db.products.map(p=>({id:p.id,name:p.name,qty:sum(db.invoices.filter(isActive).flatMap(i=>i.items.filter(x=>x.productId===p.id).map(x=>x.qty)))-sum(db.returns.filter(r=>r.productId===p.id&&r.type==='Refund').map(r=>r.qty))})).filter(p=>p.qty>0).sort((a,b)=>b.qty-a.qty).slice(0,7);
    const financialRows=[
       ...db.payments.map(x=>({date:x.date,mode:x.mode,ref:x.invoiceId,type:x.type==='dues'?'Dues Payment':'Sale Payment',incoming:x.amount,outgoing:0})),
       ...db.orders.filter(x=>x.payment>0).map(x=>({date:x.date,mode:x.paymentMode,ref:x.id,type:'Company Order Payment',incoming:0,outgoing:x.payment})),
       ...(db.companyDuesPayments||[]).map(x=>({date:x.date,mode:x.mode,ref:x.orderId,type:'Company Dues Payment',incoming:0,outgoing:x.amount})),
       ...db.returns.filter(x=>x.amount>0&&!x.reversalBacked).map(x=>({date:x.date,mode:x.mode,ref:x.invoiceId,type:'Refund (Legacy)',incoming:0,outgoing:x.amount})),
       ...(db.paymentReversals||[]).filter(x=>!x.payoutId).map(x=>({date:x.date,mode:x.mode,ref:x.invoiceId,type:x.reason||'Original Payment Refund/Reversal',incoming:0,outgoing:x.amount})),
       ...(db.orderRefunds||[]).map(x=>({date:x.date,mode:x.mode,ref:x.orderId,type:'Supplier Refund',incoming:x.amount,outgoing:0})),
       ...(db.distributorReturns||[]).map(x=>({date:x.date,mode:x.mode,ref:x.mrpBillId,type:'MRP → DP Distributor Return',incoming:0,outgoing:x.amount})),
       ...(db.manualEntries||[]).filter(x=>x.status!=='Reversed').map(x=>({date:x.date,mode:x.mode,ref:x.id,type:(x.kind==='MANUAL_ADD'?'Manual Add':'Manual Adjustment')+' · '+x.reason,incoming:Math.max(0,Number(x.amount||0)),outgoing:Math.max(0,-Number(x.amount||0))})),
       ...(db.advanceReceipts||[]).map(x=>({date:x.date,mode:x.mode,ref:x.id,type:'Advance Payment Received',incoming:x.amount,outgoing:0})),
       ...(db.advanceReturns||[]).filter(x=>['Cash','Bank'].includes(x.mode)).map(x=>({date:x.date,mode:x.mode,ref:x.receiptId,type:'Return Advance',incoming:0,outgoing:x.amount})),
       ...(db.refundPayouts||[]).map(x=>({date:x.date,mode:x.mode,ref:x.invoiceId,type:'Invoice Refund Payout',incoming:0,outgoing:x.amount})),
       ...expenses.flatMap(x=>[{date:x.date,mode:x.mode,ref:x.id,type:'Expense · '+x.name,incoming:0,outgoing:x.amount},...(x.returns?.length?x.returns.map(r=>({date:r.date,mode:r.mode,ref:x.id,type:'Expense Return · '+x.name,incoming:r.amount,outgoing:0})):x.returnAmount?[{date:x.returnDate,mode:x.returnMode,ref:x.id,type:'Expense Return · '+x.name,incoming:x.returnAmount,outgoing:0}]:[])]),
       ...db.transfers.flatMap(x=>[{date:x.date,mode:'Cash',ref:x.id,type:'Cash to Bank',incoming:0,outgoing:x.amount},{date:x.date,mode:'Bank',ref:x.id,type:'Cash to Bank',incoming:x.amount,outgoing:0}])
    ];
    const statement=mode=>{let running=mode==='Cash'?db.cashOpening:db.bankOpening;return financialRows.filter(x=>x.mode===mode).sort((a,b)=>a.date.localeCompare(b.date)).map(x=>{running+=x.incoming-x.outgoing;return {...x,balance:running}}).filter(x=>inRange(x.date)).reverse()};
    const profileComplete=()=>Boolean(String(currentProfile.franchiseName||'').trim()&&/^[6-9]\d{9}$/.test(String(currentProfile.mobile||''))&&String(currentProfile.address||'').trim()&&/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(String(currentProfile.gst||'')));
    const requireInvoiceProfile=()=>{if(profileComplete())return true;if(account.role!=='owner'&&!canAction('profile.update')){notify('Ask the franchise owner to complete the invoice profile (name, mobile, address, GST). Your invoice permission is separate.');return false;}open('profileRequired');return false;};
    const pageGo = p => { if(['New Sale','New Sale MRP'].includes(p)&&!requireInvoiceProfile())return; if(typeof window !== 'undefined' && window.innerWidth <= 800) setSidebar(false); if(!canPage(p))return notify('Access denied: ask the franchise owner for permission');setPage(p); setFilter(''); setDateFrom(''); setDateTo(''); if (p === 'New Sale' && canAction('sale.create')) {
        setCart([]);
        setCustomerTerm('');
        open('sale', { cash: 0, online: 0, utr: '', advancePaymentMode:'New Payment', advanceAmount:0,advanceReceiptId:'' });
    }
    else if (p === 'New Sale MRP' && canAction('mrp.create')){setMrpCart([]);open('mrpSale',{cash:0,online:0,discountPercent:0,customerName:'',mobile:'',distributorName:'',distributorMobile:''});}
    else if (p === 'Adjust Stock' && (canAction('stock.adjust')||canAction('stock.software.adjust'))) open('adjust',{stockType:canAction('stock.adjust')?'physical':'software'});
    else if (p === 'Add Product' && canAction('product.add'))
        open('product',{min:db.settings?.inventory?.defaultThreshold??0});
    else if (p === 'New Order' && canAction('order.create'))
        open('order', { mode: 'Bank', qty: 10, payment: 0 }); };
    const dateRange = () => <div className="date-range"><label>From <input aria-label="From date" type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}/></label><label>To <input aria-label="To date" type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}/></label>{DATE_FILTER_PAGES.has(page)&&<label className="date-range-search">Search <input aria-label="Search records beside date filter" placeholder="Customer, invoice, product..." value={filter} onChange={e=>setFilter(e.target.value)}/></label>}<button className="btn ghost" onClick={() => { setDateFrom(''); setDateTo(''); }}>All Dates</button></div>;
    const totals = values => <div className="total-strip">{values.map(([label, value]) => <div key={label}><small>{label}</small><b>{value}</b></div>)}</div>;
    const pointLabel = p => p.pointType || (['SP', 'BV', 'PV'].find(t => Number(p[t.toLowerCase()]) > 0)) || 'None';
    const pointValue = p => p.pointValue ?? Number(p[(pointLabel(p) || '').toLowerCase()] || 0);
    const pointText = (p, qty = 1) => pointLabel(p) === 'None' ? '—' : `${pointLabel(p)}: ${pointValue(p) * qty}`;
    const pointTotals = lines => ['SP','BV','PV'].map(t=>[t,sum(lines.filter(x=>pointLabel(product(x.productId))===t).map(x=>pointValue(product(x.productId))*x.qty))]).filter(([,v])=>v>0).map(([t,v])=>t+': '+v).join(' · ')||'—';
    const cartLineTable = (lines, setter, kind='sale') => {
        const priceFor = x => kind==='order'?product(x.productId).purchase:product(x.productId).sale;
        const rows=lines.map(x=>[product(x.productId).name,
          <input aria-label={'Quantity '+product(x.productId).name} className="inline-qty" type="number" min="1" step="1" value={x.qty} onChange={e=>{const v=e.target.value;setter(a=>a.map(it=>it.productId===x.productId?{...it,qty:v}:it));}}/>,
          money(priceFor(x)),kind==='order'?'—':pointText(product(x.productId),Number(x.qty)||0),money(priceFor(x)*(Number(x.qty)||0)),
          action('Remove',()=>setter(a=>a.filter(it=>it.productId!==x.productId)),'ghost')]);
        const qtyTotal=sum(lines.map(x=>Number(x.qty)||0));
        const priceTotal=sum(lines.map(x=>priceFor(x)));
        const grand=sum(lines.map(x=>priceFor(x)*(Number(x.qty)||0)));
        return <div className="table-wrap"><table><thead><tr>{['Product','Qty','Price','Point','Amount',''].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>):<tr><td colSpan="6" className="empty">Add products to continue</td></tr>}</tbody><tfoot><tr className="total-row"><td><b>Total</b></td><td><b>{qtyTotal} pcs</b></td><td><b>{money(priceTotal)}</b></td><td><b>{kind==='order'?'—':pointTotals(lines.map(x=>({...x,qty:Number(x.qty)||0})))}</b></td><td><b>{money(grand)}</b></td><td/></tr></tfoot></table></div>;
    };
    const addCartProduct = (setter,selectId,qtyId) => {
        const id=document.getElementById(selectId)?.value,qty=Number(document.getElementById(qtyId)?.value);
        if(!id||!Number.isInteger(qty)||qty<1)return notify('Product और valid Qty चुनें');
        setter(a=>{const old=a.find(x=>x.productId===id);return old?a.map(x=>x.productId===id?{...x,qty:Number(x.qty)+qty}:x):[...a,{productId:id,qty}]});
    };
    const utrOwner = value => {
      const key=String(value||'').trim().toUpperCase();if(!key)return null;
      const records=[
        ...db.payments.filter(p=>p.mode==='Bank').map(p=>({utr:p.utr,label:'Invoice '+p.invoiceId})),
        ...(db.advanceReceipts||[]).filter(r=>r.mode==='Bank').map(r=>({utr:r.utr||r.reference,label:'Advance Receipt '+r.id})),
        ...(db.orders||[]).filter(o=>o.paymentMode==='Bank'&&o.payment>0).map(o=>({utr:o.utr,label:'Purchase Order '+o.id})),
        ...(db.companyDuesPayments||[]).filter(p=>p.mode==='Bank').map(p=>({utr:p.utr||p.reference,label:'Company Dues Receipt '+p.id})),
        ...(db.paymentCorrections||[]).map(p=>({utr:p.oldUtr,label:'Invoice '+p.invoiceId}))
      ];return records.find(r=>r.utr&&String(r.utr).trim().toUpperCase()===key)||null;
    };
    const open = (name, init = {}) => {
        setModal(name);setDraft(['expenseAdd','expenseReturn'].includes(name)?{...init,requestId:crypto.randomUUID()}:init);
        if(name==='order'){setOrderCart([]);setCompanyTerm('');}
        if(name==='quotation'){setQuoteCart([]);setQuotationTerm('');}
        if(name==='refund'){setReturnQty({});setReturnSearch('');}
        
        if(name==='receive')setReceiveQty({});
        if(name==='delivery'||name==='postSaleDelivery'){setDeliver({});setDeliveryRecipient('');if(name==='delivery')setInstantDeliveryGrant('');}
        if(name==='replace')setReplacementQty({});
        if(name==='points')setPointSelection({});
    };
    const close = () => { setModal(null); setDraft({});if(modal==='postSaleDelivery')setInstantDeliveryGrant(''); };
    const field = (name, label, type = 'text', opts) => <label className="field"><span>{label}</span>{opts ? <select value={draft[name] ?? ''} onChange={e => setDraft(v => name==='advancePaymentMode'?({...v,advancePaymentMode:e.target.value,...(e.target.value==='Advance Payment'?{cash:0,online:0,utr:'',receipt:''}:{})}):({ ...v, [name]: e.target.value }))}><option value="">Select</option>{opts.map(o => <option key={typeof o === 'string' ? o : o.value} value={typeof o === 'string' ? o : o.value}>{typeof o === 'string' ? o : o.label}</option>)}</select> : <input type={type} value={draft[name] ?? ''} onChange={e => setDraft(v => ({ ...v, [name]: e.target.value }))}/>}</label>;
    const uploadAttachment=async(file,purpose)=>{
        if(!file)return;
        if(file.size>3_000_000)return notify('File limit 3 MB');
        try{
            const response=await fetch('/api/files',{method:'POST',headers:{'content-type':file.type,'x-file-purpose':purpose},body:file,credentials:'same-origin'});
            const out=await response.json();if(!response.ok)throw new Error(out.error||'Upload failed');
            setDraft(d=>({...d,[purpose==='logo'?'logo':purpose==='signature'?'signature':'receipt']:out.url}));notify('File uploaded securely');
        }catch(e){notify('Upload failed: '+e.message)}
    };
    const receiptField=()=> <label className="field"><span>Receipt / Deposit Proof (PNG, JPG, WEBP, PDF; max 3MB)</span><input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e=>uploadAttachment(e.target.files?.[0],'receipt')}/>{draft.receipt&&<small>Uploaded: {draft.receipt}</small>}</label>;
    // Every write goes through an authenticated Cloudflare Worker command.
    // No browser-calculated financial or stock delta is persisted directly.
    const committing = React.useRef(false);
    const commit = async (actionName, payload, success, done) => {
        if (!canAction(actionName) && !(actionName==='finance.manual'&&['finance.addCash','finance.addBank','finance.adjustCash','finance.adjustBank'].some(canAction)))return notify('Not permitted for this action',true);
        if (committing.current) return notify('Previous operation is still saving',true);
        committing.current = true;
        try {
            const response = await onCommand(actionName, payload);
            notify(success || 'Saved successfully');
            if (done) done(response.result || {});
        } catch (e) { if(actionName==='delivery.confirm'&&e.message.includes('delivery code'))setInstantDeliveryGrant('');notify('Not saved: ' + e.message,true); }
        finally { committing.current = false; }
    };
    const saveCustomer = () => commit('customer.add', {
        name:draft.name||'',mobile:draft.mobile||'',address:draft.address||'',distributorId:draft.distributorId||''
    },'Customer saved',close);
    const saveProduct = () => commit(draft.productId?'product.update':'product.add',{
        ...(draft.productId?{productId:draft.productId}:{stock:draft.stock||0,softwareStock:draft.softwareStock||0}),
        ...(draft.productId&&draft.softwareStockInitialized!==true?{softwareStock:draft.softwareStock??0}:{}),
        name:draft.name||'',sale:draft.sale,mrp:draft.mrp??draft.sale,purchase:draft.purchase||0,min:draft.min||0,
        pointType:draft.pointType||'None',pointValue:draft.pointValue||0
    },draft.productId?'Product updated successfully':'Product added',close);
    const openEditProduct=p=>open('product',{productId:p.id,name:p.name,sale:p.sale,mrp:p.mrp??p.sale,purchase:p.purchase,
      min:p.min,softwareStock:p.softwareStock??0,softwareStockInitialized:!!p.softwareStockInitialized,pointType:p.pointType||'None',pointValue:p.pointValue||0});
    const createSale = () => {if(!canAction('sale.create'))return notify('Invoice create/save permission is OFF. Ask the franchise owner.');if(!requireInvoiceProfile())return;return commit('sale.create',{
        customerName:draft.customerName||'',mobile:draft.mobile||'',address:draft.address||'',
        distributorId:draft.distributorId||'',quotationId:draft.quotationId||undefined,
        items:cart.map(x=>({productId:x.productId,qty:Number(x.qty)})),
        paymentMode:eligibleAdvance?(draft.advancePaymentMode||'New Payment'):'New Payment',
        cash:advanceOnly?0:(draft.cash||0),...(advanceOnly?{online:0,utr:''}:bankPayload()),receipt:advanceOnly?'':(draft.receipt||''),
        advances:eligibleAdvance&&draft.advancePaymentMode!=='New Payment'&&Number(draft.advanceAmount||0)>0 ? [{receiptId:draft.advanceReceiptId,amount:Number(draft.advanceAmount)}]:[]
    },'Sale invoice saved; choose product delivery',({invoiceId,initialDeliveryGrant}={})=>{setInstantDeliveryGrant(initialDeliveryGrant||'');setCart([]);setCustomerTerm('');close();if(invoiceId){if(!canAction('delivery.confirm')){setInstantDeliveryGrant('');notify(invoiceId+' saved · delivery pending');if(canPage('Sale List'))setPage('Sale List');return;}setActiveInvoice(invoiceId);setDeliver({});setDeliveryRecipient('');open('postSaleDelivery',{invoiceId,deliveryMode:'choose'});notify(invoiceId+' saved · delivery is still pending')}});};
    const createMrp=()=>{if(!requireInvoiceProfile())return;return commit(draft.editMrpBillId?'mrp.edit':'mrp.create',{
      ...(draft.editMrpBillId?{mrpBillId:draft.editMrpBillId}:{}),customerName:draft.customerName||'',mobile:draft.mobile||'',address:draft.address||'',distributorId:draft.distributorId||'',
      distributorName:draft.distributorName||'',distributorMobile:draft.distributorMobile||'',discountPercent:Number(draft.discountPercent||0),
      items:mrpCart.map(x=>({productId:x.productId,qty:Number(x.qty)})),...(draft.editMrpBillId?{}:{cash:Number(draft.cash||0),...bankPayload()})
    },draft.editMrpBillId?'MRP bill updated':'MRP bill saved; confirm delivery',({mrpBillId,initialDeliveryGrant}={})=>{if(draft.editMrpBillId){close();setMrpCart([]);return;}setMrpCart([]);setInstantDeliveryGrant(initialDeliveryGrant||'');close();setActiveInvoice(mrpBillId||'');setDeliver({});setDeliveryRecipient('');open('postSaleDelivery',{invoiceId:mrpBillId,deliveryMode:'choose'});});};
    const convertMrp=()=>commit('mrp.convert',{mrpBillId:draft.mrpBillId,returnMode:draft.returnMode||'Cash'},'MRP bill converted into DP sale',({invoiceId,refundAmount})=>{close();setPage('Sale List');notify('Created '+invoiceId+' · distributor return '+money(refundAmount))});
    const collectMrp=()=>commit('mrp.receive',{mrpBillId:draft.mrpBillId,cash:Number(draft.cash||0),...bankPayload()},'MRP payment received',close);
    const issueLegacyCode=i=>commit('delivery.code.issue',{invoiceId:i.id},'New 4-digit delivery code issued');
    const receiveAdvance=()=>commit('advance.receive',{customerId:draft.customerId,amount:draft.amount,mode:draft.mode||'Cash',utr:draft.utr||'',reference:draft.reference||''},'Advance receipt saved',({receiptId})=>{close();notify('Advance '+receiptId+' saved')});
    const addAdvanceCustomer=()=>commit('customer.add',{name:draft.newCustomerName||draft.advanceCustomerName||'',mobile:draft.newCustomerMobile||'',address:draft.newCustomerAddress||''},'Customer added',({customerId})=>setDraft(d=>({...d,customerId,advanceCustomerName:d.newCustomerName||d.advanceCustomerName,addingCustomer:false,newCustomerName:'',newCustomerMobile:'',newCustomerAddress:''})));
    const returnAdvance=()=>commit('advance.return',{receiptId:draft.receiptId,amount:draft.amount,mode:draft.mode||'Cash',reason:draft.reason||''},'Advance returned and balance adjusted',close);
    const receiveDue = () => commit('dues.receive',{
        invoiceId:draft.invoiceId,cash:draft.cash||0,...bankPayload(),receipt:draft.receipt||''
    },'Customer dues collection recorded',close);
    const confirmDelivery=()=>{
        const i=db.invoices.find(x=>x.id===activeInvoice)||(db.mrpBills||[]).find(x=>x.id===activeInvoice);if(!i)return notify('Invoice not selected');
        const qtys=i.items.map((x,index)=>Number(deliver[index]||0));
        if(!qtys.some(q=>q>0))return notify('Select at least one product to deliver');
        if(!deliveryRecipient.trim())return notify('Received By / Person Name is required');
        if(draft.deliveryProof!==true)return notify('Confirm that the selected products were physically handed over');
        if(!instantDeliveryGrant&&!/^\d{4}$/.test(String(draft.deliveryCode||'')))return notify('Enter the correct 4-digit invoice delivery code');
        commit('delivery.confirm',{invoiceId:i.id,recipientName:deliveryRecipient.trim(),proofConfirmed:true,deliveryCode:draft.deliveryCode||'',...(instantDeliveryGrant?{initialDeliveryGrant:instantDeliveryGrant}:{}),lines:qtys.map(qty=>({qty}))},
        'Physical stock reduced only for delivered quantity',()=>{setDeliver({});setDeliveryRecipient('');setActiveInvoice('');setInstantDeliveryGrant('');close()});
    };
    const createOrder = () => commit(draft.orderId?'order.edit':'order.create',{orderId:draft.orderId,
        companyName:draft.companyName||'',companyMobile:draft.companyMobile||'',
        companyEmail:draft.companyEmail||'',companyAddress:draft.companyAddress||'',
        mode:draft.mode||'Bank',utr:draft.utr||'',reference:draft.utr||'',
        ...(draft.orderId?{additionalPayment:Number(draft.additionalPayment||0)}:{payment:Number(draft.payment||0)}),
        items:orderCart.map(x=>({productId:x.productId,qty:Number(x.qty)}))
    },draft.orderId?'Purchase order updated':'Purchase order placed; stock unchanged',({orderId}={})=>{setOrderCart([]);close();if(orderId)notify(orderId+' created')});
    const receiveOrder = () => {
        const order=db.orders.find(o=>o.id===draft.orderId);
        if(!order)return notify('Select pending order');
        commit('purchase.receive',{
            orderId:order.id,companyInvoice:draft.companyInvoice||order.companyInvoice||'',
            reason:draft.reason||'Leakage',
            lines:order.items.map(x=>({productId:x.productId,
                good:Number(receiveQty[x.productId]?.good||0),leak:Number(receiveQty[x.productId]?.leak||0)}))
        },'Received good products added; leakage marked as company dues',()=>{setReceiveQty({});close()});
    };
    const replaceLeak=()=>{
        const claims=db.leakage.filter(x=>x.invoice===draft.companyInvoice&&x.qty>x.replaced);
        commit('leakage.replace',{lines:claims.map(c=>({id:c.id,qty:Number(replacementQty[c.id]||0)}))},
        'Good replacements added to stock',()=>{setReplacementQty({});close()});
    };
    const receiveCompanyDue=()=>commit('company.dues.receive',{orderId:draft.orderId,mode:draft.mode||'Bank',amount:draft.amount,utr:draft.utr||draft.reference||'',reference:draft.utr||draft.reference||''},'Company dues payment saved; balance updated',close);
    const transfer=()=>commit('cash.transfer',{amount:draft.amount,receipt:draft.receipt||''},
        'Cash decreased; bank increased (collection unchanged)',close);
    const adjust=()=>commit(draft.stockType==='software'?'stock.software.adjust':'stock.adjust',{productId:draft.productId,count:draft.count,reason:draft.reason,stockType:draft.stockType||'physical'},
        'Stock correction saved with audit entry',close);
    const startStockCheck=()=>{
      const products=db.products.filter(p=>Number(p.stock)>0);
      if(!products.length)return notify('No positive physical stock to verify');
      setStockCheckQty(Object.fromEntries(products.map(p=>[p.id,''])));
      open('stockCheck',{startedAt:new Date().toISOString(),lines:products.map(p=>({productId:p.id,productName:p.name,softwareQty:p.stock}))});
    };
    const saveStockCheck=()=>{
      const lines=draft.lines||[];
      if(!lines.length)return notify('Start a new Stock Check');
      if(lines.some(x=>stockCheckQty[x.productId]===undefined||stockCheckQty[x.productId]===''))return notify('Fill Physical Qty for every product (0 is allowed)');
      const rows=lines.map(x=>({...x,physicalQty:Number(stockCheckQty[x.productId])}));
      if(rows.some(x=>!Number.isSafeInteger(x.physicalQty)||x.physicalQty<0))return notify('Physical Qty must be zero or a positive whole number');
      if(rows.some(x=>Number(product(x.productId).stock)!==Number(x.softwareQty)))return notify('Stock changed during counting. Restart Stock Check before saving');
      commit('stock.check',{lines:rows,startedAt:draft.startedAt},'Stock Check report saved; actual stock was not changed',({stockCheckId})=>{close();setStockCheckQty({});if(stockCheckId)open('stockCheckView',{stockCheckId});});
    };
    const printStockCheck=(check,savePdf=false)=>{
      const ok=openStockCheckPrint(check,{profile:currentProfile,businessName:currentFranchise.name,savePdf});
      if(!ok)notify('Allow popups; select '+(savePdf?'Save as PDF':'your printer')+' in the print dialog');
    };
    const refund=()=>{
        if(!draft.invoiceId)return notify('Select invoice first');
        const i=db.invoices.find(x=>x.id===draft.invoiceId);
        if(!i)return notify('Invoice not found');
        const lines=i.items.map(x=>({productId:x.productId,qty:Number(returnQty[x.productId]||0)})).filter(x=>x.qty);
        if(draft.type!=='Exchange'&&refundToCustomer(i.id)>0&&!draft.refundDisbursed)return notify('Confirm actual customer refund was paid first');
        commit('return.create',{
            invoiceId:i.id,type:draft.type||'Refund',condition:draft.condition||'Good',
            mode:draft.mode||'Cash',amount:draft.type==='Exchange'?0:refundToCustomer(i.id),refundDisbursed:!!draft.refundDisbursed,lines,replacementProductId:draft.replacementProductId,replacementQty:draft.replacementQty
        },'Return recorded with selected Cash/Bank payout and stock movement',()=>{setReturnQty({});close()});
    };
    const selectedReturnValue=invoiceId=>{const inv=db.invoices.find(i=>i.id===invoiceId);return inv?sum(inv.items.map(x=>(Number(returnQty[x.productId])||0)*(x.price??product(x.productId).sale))):0;};
    const refundToCustomer=invoiceId=>{const inv=db.invoices.find(i=>i.id===invoiceId);return inv?Math.max(0,selectedReturnValue(invoiceId)-invoiceDue(inv)):0;};
    const pointUsed=()=>{const i=db.invoices.find(x=>x.id===draft.invoiceId);if(!i)return notify('Invoice not selected');const selected=i.items.filter(it=>Number(pointSelection[it.productId]||0)>0);if(!selected.length)return notify('Select at least one product quantity');for(const it of selected){const q=Number(pointSelection[it.productId]);if(!Number.isInteger(q)||q>it.qty-Number(it.pointUsedQty||0)||q>Number(product(it.productId).softwareStock||0))return notify('Check pending quantity and Company Software Stock for '+product(it.productId).name);}return commit('points.mark',{invoiceId:draft.invoiceId,pointId:draft.pointId||'',personName:draft.personName||'',quantities:Object.entries(pointSelection).filter(([,qty])=>Number(qty)>0).map(([productId,qty])=>({productId,qty:Number(qty)}))},
        'Invoice points marked used',close);};
    const closeCash=()=>commit('closing.create',{actual:draft.actual,reason:draft.reason||''},
        'Daily cash closing saved',close);
    const saveProfile=()=>commit('profile.update',{
        franchiseName:draft.franchiseName||'',mobile:draft.mobile||'',address:draft.address||'',ownerName:draft.ownerName||'',
        gst:draft.gst||'',email:draft.email||'',logo:draft.logo||'',signature:draft.signature||''
    },'Franchise profile updated',close);
    const editSale=()=>commit('sale.edit',{invoiceId:draft.editInvoiceId,items:cart.map(x=>({productId:x.productId,qty:Number(x.qty)})),cash:Number(draft.cash||0),...bankPayload(),receipt:draft.receipt||''},'Sale invoice edited; additional payment collected only if confirmed',()=>{setCart([]);close()});
    const openInvoiceRefund=(i,mode='Refund')=>{
        if(!i||!isActive(i)||isPointUsed(i)||hasReturns(i))return notify('This invoice is not eligible for a full refund');
        setRefundGoods(Object.fromEntries(i.items.map(it=>[it.productId,{good:'0',damaged:'0'}])));
        open('invoiceRefund',{invoiceId:i.id,mode,refundDisbursed:false,reason:'',payoutMode:'Bank',advanceDisposition:'Payout'});
    };
    const voidSale=(i,mode)=>openInvoiceRefund(i,mode);
    const invoiceNetReceipts=i=>netPayments.filter(p=>p.invoiceId===i.id);
    const completeInvoiceRefund=()=>{
        const i=db.invoices.find(x=>x.id===draft.invoiceId);if(!i)return notify('Choose an active invoice');
        const total=sum(invoiceNetReceipts(i).map(p=>p.amount))+(draft.advanceDisposition==='Release'?0:activeAdvanceForInvoice(db,i.id));
        if(total>0&&!draft.refundDisbursed)return notify('First confirm the refund was actually paid to the customer');
        if(!String(draft.reason||'').trim())return notify('Refund reason required');
        commit('sale.refund',{invoiceId:i.id,reason:draft.reason,refundDisbursed:!!draft.refundDisbursed,payoutMode:draft.payoutMode,advanceDisposition:draft.advanceDisposition},
            `${i.id} ${draft.mode}: refund recorded using selected Cash/Bank payout method`,()=>{setRefundGoods({});close()});
    };
    const openEditSale=i=>{setCart(i.items.map(x=>({productId:x.productId,qty:x.qty})));open('sale',{editInvoiceId:i.id,customerName:customer(i.customerId).name,mobile:customer(i.customerId).mobile,cash:0,online:0,utr:''});};
    const openEditQuote=q=>{setQuoteCart(q.items.map(x=>({productId:x.productId,qty:x.qty})));setQuotationTerm('');setDraft({quotationId:q.id,customerName:q.customerName,mobile:q.mobile,address:q.address,distributorId:q.distributorId});setModal('quotation');};
    const openEditOrder=o=>{const oldCart=o.items.map(it=>({productId:it.productId,qty:it.ordered}));const info=orderPaymentSummary(o,oldCart,db.products,db.companyDuesPayments||[]);setOrderCart(oldCart);setCompanyTerm('');setModal('order');setDraft({orderId:o.id,companyName:o.companyName,companyMobile:o.companyMobile,companyEmail:o.companyEmail,companyAddress:o.companyAddress,mode:o.paymentMode,utr:'',additionalPayment:info.due,paymentTouched:false,autoOrderTotal:info.total});};
    const voidOrder=(o,mode)=>{if(!window.confirm(`${mode} ${o.id}? All received physical units will be reversed. Supplier refund must be received for paid orders.`))return;const refundReceived=!!o.payment?window.confirm(`Has the supplier actually returned ${money(o.payment)} to your ${o.paymentMode} account? Click OK only after receiving funds.`):true;commit('order.void',{orderId:o.id,mode,refundReceived,reason:mode+' by '+account.name},'Order '+mode.toLowerCase())};
    const deletePendingOrder=o=>{const duePayments=(db.companyDuesPayments||[]).filter(p=>p.orderId===o.id);const refunded=Number(o.payment||0)+sum(duePayments.map(p=>p.amount));
      if(o.items.some(it=>it.good||it.leakage))return notify('Received / leakage order cannot be deleted from Order List');
      if(!window.confirm(`Delete ${o.id}? Original Cash/Bank supplier payment sources: ${money(refunded)}. This action cannot be repeated.`))return;
      if(refunded && !window.confirm('IMPORTANT: Confirm you have actually received the supplier refund before reversing the purchase outflow. OK = refund received; Cancel = do not delete.'))return;
      commit('order.delete',{orderId:o.id,supplierRefundReceived:refunded>0,reason:'Order deleted by '+account.name},'Order deleted; payment source reconciliation recorded');};
    const openEditPurchase=pu=>{const o=db.orders.find(o=>o.id===pu.orderId);if(!o)return;setReceiveQty(Object.fromEntries(o.items.map(it=>[it.productId,{good:it.good,leak:it.leakage}])));open('purchaseEdit',{purchaseId:pu.id,companyInvoice:pu.companyInvoice});};
    const updatePurchase=()=>{const pu=db.purchases.find(p=>p.id===draft.purchaseId),o=db.orders.find(o=>o.id===pu?.orderId);if(!o)return;commit('purchase.edit',{purchaseId:pu.id,companyInvoice:draft.companyInvoice,lines:o.items.map(it=>({productId:it.productId,good:Number(receiveQty[it.productId]?.good||0),leakage:Number(receiveQty[it.productId]?.leak||0)}))},'Purchase adjusted and stock reconciled',close)};
    const voidPurchase=(pu,mode)=>{if(!window.confirm(`${mode} purchase ${pu.id}? Good stock will be reversed and the order will return to pending.`))return;commit('purchase.void',{purchaseId:pu.id,mode},'Purchase '+mode.toLowerCase())};
    const deleteQuotation=q=>{
      if(q.convertedInvoice)return notify('Converted quotations cannot be deleted');
      if(!window.confirm(`Delete quotation ${q.id}? This will remove it from your active list and retain audit history.`))return;
      commit('quotation.delete',{quotationId:q.id},'Quotation deleted',close);
    };
    const createQuotation=()=>commit(draft.quotationId?'quotation.update':'quotation.create',{quotationId:draft.quotationId,
        customerName:draft.customerName||'',mobile:draft.mobile||'',address:draft.address||'',
        distributorId:draft.distributorId||'',items:quoteCart.map(x=>({productId:x.productId,qty:Number(x.qty)}))
    },draft.quotationId?'Quotation updated':'Quotation created',()=>{setQuoteCart([]);close()});
    const convertQuotation=q=>{
        if(q.convertedInvoice)return notify('Already converted to '+q.convertedInvoice);
        setPage('New Sale');setCart(q.items.map(x=>({productId:x.productId,qty:x.qty})));
        setCustomerTerm(q.customerName||'');setCustomerSuggestions(false);
        setDraft({customerName:q.customerName||'',mobile:q.mobile||'',address:q.address||'',
            distributorId:q.distributorId||'',quotationId:q.id,cash:0,online:0,utr:''});
        setModal('sale');notify('Quotation loaded · new Invoice Number will be assigned by the server');
    };
    // Sale/Delivery invoice rows share a private customer link, not an uploaded PDF.
    // All other record types retain the legacy Share Sheet / PDF attachment flow.
    const createInvoiceLink = async record => {
      if(!record?.invoiceId)return;
      setShareBusy(true);setInvoiceLink('');setInvoiceLinkError('');
      try{
        const response=await fetch('/api/invoice-shares',{method:'POST',credentials:'same-origin',cache:'no-store',
          headers:{'content-type':'application/json'},body:JSON.stringify({invoiceId:record.invoiceId})});
        const body=await response.json().catch(()=>({error:'Unexpected server response'}));
        if(!response.ok)throw Error(body.error||'Could not create invoice link');
        setInvoiceLink(invoiceUrl(window.location.origin,body.token));setInvoiceLinkExpiry(body.expiresAt);
      }catch(e){setInvoiceLinkError(e.message)}finally{setShareBusy(false)}
    };
    const openShare = record => {
      setShareRecord(record);setModal('sharePdf');setInvoiceLink('');setInvoiceLinkError('');
      setInvoiceLinkExpiry('');
      if(record.invoiceId)void createInvoiceLink(record);
    };
    const invoiceMessage = shareRecord&&invoiceLink?invoiceShareMessage(shareRecord,invoiceLink,currentProfile.franchiseName||currentFranchise.name):'';
    const sendInvoiceLinkToWhatsApp=()=>{
      if(!invoiceLink||!shareRecord)return;
      const phone=sharePhone(shareRecord.mobile);
      if(!phone)return notify('Enter a valid customer WhatsApp mobile number');
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(invoiceMessage)}`,'_blank','noopener,noreferrer');
      notify('WhatsApp opened. Confirm sending the invoice message there.');
    };
    const revokeInvoiceLink=async()=>{
      if(!invoiceLink||shareBusy)return;
      setShareBusy(true);
      try{
        const token=invoiceLink.split('/').pop();
        const response=await fetch('/api/invoice-shares/revoke',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({token})});
        const body=await response.json().catch(()=>({error:'Unexpected response'}));
        if(!response.ok)throw Error(body.error||'Could not revoke invoice link');
        setInvoiceLink('');setInvoiceLinkError('Invoice link revoked. Create a new link if needed.');
        notify('Invoice link revoked');
      }catch(e){notify(e.message)}finally{setShareBusy(false)}
    };
    const copyInvoiceText=async text=>{
      try{await navigator.clipboard.writeText(text);notify('Copied to clipboard')}
      catch{notify('Clipboard permission denied; select and copy the text manually')}
    };
    const shareAction = async () => {
      if(!shareRecord||shareBusy)return;
      if(shareRecord.invoiceId){sendInvoiceLinkToWhatsApp();return;}
      setShareBusy(true);
      try {
        const r=await sendRecordPdf(shareRecord);
        if(r.cancelled){notify('Sharing cancelled');return;}
        if(r.shared)notify('PDF shared using device Share Sheet');
        else notify(r.chatOpened?'PDF downloaded. Attach it in the WhatsApp chat.':'PDF downloaded. Contact mobile missing; attach manually in WhatsApp.');
        close();setShareRecord(null);
      }catch(e){notify('PDF could not be generated: '+e.message)}
      finally{setShareBusy(false)}
    };
    const pointSummary = inv => unusedPointTotals(inv.items,!!inv.pointUsed);
    const customerInvoiceShare=inv=>{
      const closed=!isActive(inv);
      const refundEvent=(db.invoiceRefundHistory||[]).find(x=>x.invoiceId===inv.id);
      return {type:'Sale Invoice',invoiceId:inv.id,title:'Sale Invoice '+inv.id,reference:inv.id,
      contact:customer(inv.customerId).name,mobile:customer(inv.customerId).mobile,date:inv.date,
      fields:[['Invoice Status',inv.status||'Active'],['Invoice Total',money(inv.total)],
        ...(closed?[['Payment Reversed',money(refundEvent?.amount||0)],['Original Cash Refunded',money(refundEvent?.methodTotals?.Cash||0)],['Original Bank Refunded',money(refundEvent?.methodTotals?.Bank||0)]]:[['Received',money(inv.paid)]]),
        ['Payment Dues',money(invoiceDue(inv))]],
      lines:inv.items.map(it=>({label:product(it.productId).name,detail:`Qty ${it.qty} · Price ${money(it.price)} · Amount ${money(it.qty*it.price)} · Delivered ${it.delivered} · ${closed?'Delivery Closed':'Pending '+Math.max(0,it.qty-it.delivered)}`})),
      totals:closed?[]:[['Unused Points Products Amount',money(pointSummary(inv).amount)],['Remaining Points To Use',pointSummary(inv).points+' Points']]};
    };
    const orderShare=o=>({type:'Company Order',title:'Company Order '+o.id,reference:o.id,contact:o.companyName,mobile:o.companyMobile,date:o.date,
      fields:[['Order Total',money(o.orderTotal)],['Already Paid',money(Number(o.payment||0)+companyPaid(o.id))],['Company Dues',money(companyDue(o))]],
      lines:o.items.map(it=>({label:product(it.productId).name,detail:`Ordered ${it.ordered} · Received ${it.good} · Leakage ${it.leakage} · Pending ${it.missing}`}))});
    const purchaseShare=pu=>{const o=db.orders.find(x=>x.id===pu.orderId);return {type:'Purchase Invoice',title:'Purchase Invoice '+pu.id,reference:pu.id,contact:o?.companyName||'Company',mobile:o?.companyMobile||'',date:pu.date,
      fields:[['Order',pu.orderId],['Company Invoice',pu.companyInvoice||'—']],lines:(pu.items||[]).map(it=>({label:product(it.productId).name,detail:`Good ${it.good} · Leakage ${it.leakage} · Price ${money(it.price)}`})),
      totals:[['Good Qty',sum((pu.items||[]).map(x=>x.good))],['Leakage Qty',sum((pu.items||[]).map(x=>x.leakage))]]};};
    const invoiceStyleRecord=(record,kind)=>{
      const isQuotation=kind==='QUOTATION';
      const order=kind==='PURCHASE ORDER'?record:kind==='PURCHASE INVOICE'?db.orders.find(o=>o.id===record.orderId):null;
      const details=isQuotation?(record.items||[]).map(it=>({productId:it.productId,qty:Number(it.qty),price:Number(it.price??product(it.productId).sale)})):
        kind==='PURCHASE ORDER'?(record.items||[]).map(it=>({productId:it.productId,qty:Number(it.ordered),price:Number(it.price??product(it.productId).purchase)})):
        (record.items||[]).map(it=>({productId:it.productId,qty:Number(it.good)+Number(it.leakage),price:Number(it.price??product(it.productId).purchase)}));
      const amount=isQuotation?Number(record.amount||0):kind==='PURCHASE ORDER'?Number(record.orderTotal||0):sum(details.map(it=>it.qty*it.price));
      const payments=order?[...(Number(order.payment||0)>0?[{mode:order.paymentMode,amount:Number(order.payment||0)}]:[]),...(db.companyDuesPayments||[]).filter(p=>p.orderId===order.id).map(p=>({mode:p.mode,amount:Number(p.amount||0)}))]:[];
      const paid=sum(payments.map(p=>p.amount));
      return {invoice:{id:record.id,date:record.date,total:amount,paid:isQuotation?0:paid,items:details},paymentBreakdown:isQuotation?null:{cash:sum(payments.filter(p=>p.mode==='Cash').map(p=>p.amount)),bank:sum(payments.filter(p=>p.mode==='Bank').map(p=>p.amount)),paid,dues:Math.max(0,amount-paid)},customer:isQuotation?{name:record.customerName,mobile:record.mobile,address:record.address||''}:{name:order?.companyName||'Company',mobile:order?.companyMobile||'',address:order?.companyAddress||''},profile:currentProfile,franchiseName:currentFranchise.name,items:details.map(it=>({...it,name:product(it.productId).name,delivered:0,pointType:product(it.productId).pointType||'None',pointValue:Number(product(it.productId).pointValue||0)})),documentType:kind,nonSaleDocument:true,printFormat:invoicePrintFormat||db.settings?.printing?.saleFormat||'A4 Detailed',printSettings:db.settings?.printing||{},billingSettings:db.settings?.billing||{}};
    };
    const printInvoiceStyle=(record,kind)=>{if(!openInvoicePrint(invoiceStyleRecord(record,kind)))notify('Allow popups to print '+kind)};
    const printAdvanceReceipt=(r)=>{const c=customer(r.customerId);const returns=(db.advanceReturns||[]).filter(x=>x.receiptId===r.id);const returned=returns.reduce((n,x)=>n+Number(x.amount||0),0);const doc={invoice:{id:r.id,date:r.date,total:r.amount,paid:r.amount},watermark:returned>0?'RETURN':'',customer:{name:c.name,mobile:c.mobile,address:c.address||''},profile:currentProfile,franchiseName:currentFranchise.name,items:[],nonSaleDocument:true,documentType:'ADVANCE RECEIPT',printFormat:invoicePrintFormat||db.settings?.printing?.saleFormat||'A4 Detailed',printSettings:db.settings?.printing||{},billingSettings:db.settings?.billing||{}};if(!openInvoicePrint(doc))notify('Allow popups to print advance receipt')};
    const quoteShare=q=>({type:'Quotation',title:'Quotation '+q.id,reference:q.id,contact:q.customerName,mobile:q.mobile,date:q.date,
      fields:[['Total',money(q.amount)]],lines:(q.items||[]).map(it=>({label:product(it.productId).name,detail:`Qty ${it.qty} · Amount ${money(Number(it.qty)*Number(it.price??product(it.productId).sale))}`}))});
    const deliveryShare=(inv,type)=>({...customerInvoiceShare(inv),type,title:type+' - '+inv.id,
      fields:[['Invoice',inv.id],['Delivery Status',pending(inv)?pending(inv)+' Pieces Pending':'Delivered'],['Customer',customer(inv.customerId).name]],
      lines:inv.items.map(it=>({label:product(it.productId).name,detail:`Delivered ${it.delivered} pcs · Pending ${Math.max(0,it.qty-it.delivered)} pcs`}))});
    const leakageShare=claim=>{const o=db.orders.find(x=>x.id===claim.orderId)||{};return {type:'Leakage Claim',title:'Leakage Claim '+claim.id,
      reference:claim.id,contact:o.companyName||'Company',mobile:o.companyMobile||'',date:o.date,
      fields:[['Company Invoice',claim.invoice],['Product',product(claim.productId).name],['Leakage',claim.qty+' pcs'],['Replaced',claim.replaced+' pcs'],['Company Pending',(claim.qty-claim.replaced)+' pcs'],['Reason',claim.reason]]};};
    const returnShare=r=>{const inv=db.invoices.find(i=>i.id===r.invoiceId);return {type:'Return / Refund',title:'Return for '+r.invoiceId,reference:r.invoiceId,
      contact:customer(inv?.customerId).name,mobile:customer(inv?.customerId).mobile,date:r.date,
      fields:[['Product',product(r.productId).name],['Returned Quantity',r.qty+' pcs'],['Refund Value',money(r.amount)],['Dues Adjusted',money(r.duesAdjusted||0)],['Return Type',r.type]]};};
    const whatsAppButton=record=><button type="button" className="whatsapp-share-button" title={'Preview PDF and share on WhatsApp - '+record.reference} aria-label={'WhatsApp PDF '+record.reference} onClick={()=>openShare(record)}><WhatsAppLogo size={18}/><span className="sr-only">WhatsApp PDF</span></button>;
        const metric = (label, value, icon, cls = '', sub = '') => { const Icon = icon; return <div className={'metric ' + cls}><div className="metric-icon"><Icon size={24}/></div><div><small>{label}</small><strong>{value}</strong>{sub && <span>{sub}</span>}</div></div>; };
    const table = (heads, rows, preparedReport) => {
      const exportReport=()=>preparedReport||listExportData(page,db,{from:dateFrom,to:dateTo,search:filter,stockType:stockTab});
      return <>
      {EXPORT_PAGES.includes(page)&&<div className="list-export-actions" aria-label={'Export '+page}>
        <span>Export all matching records ({exportReport().rows.length})</span>
        {action('Download CSV',()=>downloadListCsv(exportReport()),'outline')}
        {action('Download PDF',()=>downloadListPdf(exportReport()),'outline')}
      </div>}
      <PaginatedTable heads={heads} rows={rows} resetKey={[page,filter,dateFrom,dateTo,tab].join('|')}/>
    </>;
    };
    const actionPermissionLabels={
      '+ Create Sale':'sale.create','Open New Sale Form':'sale.create','+ New Order':'order.create','+ Create Order':'order.create','Open Order Form':'order.create',
      '+ New Quotation':'quotation.create','+ Add Product':'product.add','Add Product':'product.add','+ Start Stock Check':'stock.check',
      'Receive Dues':'dues.receive','Receive Dues Payment':'dues.receive','Confirm Delivery':'delivery.confirm','Confirm Delivered Products':'delivery.confirm',
      'Receive Advance':'advance.receive','+ Receive Advance':'advance.receive','Return Advance':'advance.return',
      'Cash → Bank':'cash.transfer','Transfer Cash to Bank':'cash.transfer',
      '+ Add Expense':'expense.add','Save Expense':'expense.add','Expense Return':'expense.return','Confirm Expense Return':'expense.return',
      'Save Invoice':'sale.create','Mark Selected Product Points Used':'points.mark','Edit Profile':'profile.update','Correct':'payment.correct','Save Staff Permissions':'staff.permissions'
    };
    const action=(label,fn,variant='primary')=>{
      const permission=actionPermissionLabels[label];if(permission&&!canAction(permission))return null;
      return <button type="button" className={'btn '+variant} onClick={fn}>{label}</button>;
    };
    const actionMenu=(entries)=><details className="action-dropdown"><summary onClick={e=>{if(!e.currentTarget.parentElement.open)document.querySelectorAll('details.action-dropdown[open]').forEach(el=>{if(el!==e.currentTarget.parentElement)el.open=false;});}}>Actions ▾</summary><div className="action-dropdown-menu">{entries.map(([label,fn,variant])=><button type="button" key={label} className={'btn '+(variant||'outline')} onClick={e=>{e.currentTarget.closest('details').open=false;fn();}}>{label}</button>)}</div></details>;
    const pill = (t, color = 'amber') => <span className={'pill ' + color}>{t}</span>;
    const title = (heading, desc, button) => <div className="section-heading"><div><h2>{heading}</h2><p>{desc}</p></div>{button}</div>;
    let body;
    if (page === 'Dashboard')
        body = <><div className="support-strip"><strong>24/7 Customer Support</strong><a href="tel:+918789703395" aria-label="Call 8789703395">☎ 8789703395</a><a href="https://wa.me/918789703395" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp 8789703395"><WhatsAppLogo size={19}/> 8789703395</a></div>{title('Welcome, ' + currentFranchise.manager, `Franchise: ${currentProfile.franchiseName || currentFranchise.name} · ${today()}`, <span className="datechip"><CalendarDays size={16}/> Live Dashboard</span>)}{dateRange()}<div className="metric-grid two">{metric('Cash in Hand', money(cash), Banknote, 'green')}{metric('Bank / Account Balance', money(bank), Landmark, 'indigo')}</div><div className="metric-grid four">{metric('Total Sale (Selected Dates)', money(rangeSales), Receipt, 'blue', db.invoices.filter(i => inRange(i.date)).length + ' invoices')}{metric('New Sale Payment', money(rangeNewPaid), Wallet, 'teal')}{metric('Dues Collection Payment', money(rangeDuesPaid), Coins, 'purple')}{metric('Advance Payment Received', money(rangeSummary.advancePaymentReceived), Wallet, 'indigo')}{metric('Total Payment Received', money(rangeSummary.totalPaymentReceived), Wallet, 'orange')}</div><div className="metric-grid four">{metric('Customer Payment Dues', money(due), AlertTriangle, 'rose')}{metric('Expense Outstanding',money(outstandingExpense),Wallet,'rose')}{metric('Pending Product Delivery', pendingPcs + ' pcs', Truck, 'violet')}{metric('Leakage Company Dues', sum(db.leakage.filter(x=>x.status!=='Void').map(x => x.qty - x.replaced)) + ' pcs', Package, 'yellow')}{metric('Low Stock Products', low.length, Boxes, 'slate')}</div><div className="dashboard-panels"><section className="panel"><h3>Sales & Collection Overview</h3><div className="legend"><span>■ New Sale</span><span>■ New Sale Payment</span><span>■ Dues Collection</span></div><div className="bars">{trendDays.map(day=>{const sales=sum(db.invoices.filter(i=>i.date===day&&isActive(i)).map(i=>i.total));const received=sum(netPayments.filter(p=>p.date===day&&p.type==='sale').map(p=>p.amount));const dues=sum(netPayments.filter(p=>p.date===day&&p.type==='dues').map(p=>p.amount));const mx=Math.max(1,...trendDays.flatMap(d=>[sum(db.invoices.filter(i=>i.date===d).map(i=>i.total)),sum(netPayments.filter(p=>p.date===d&&p.type==='sale').map(p=>p.amount)),sum(netPayments.filter(p=>p.date===d&&p.type==='dues').map(p=>p.amount))]));return <div className="bar-group" key={day}><div className="bar bluebar" title={'Sales '+money(sales)} style={{height:Math.round(sales/mx*92)+'%'}}/><div className="bar greenbar" title={'Sale payments '+money(received)} style={{height:Math.round(received/mx*92)+'%'}}/><div className="bar amberbar" title={'Dues collection '+money(dues)} style={{height:Math.round(dues/mx*92)+'%'}}/><small>{day.slice(5)}</small></div>})}</div><p className="muted tiny">Last 7 days, using saved invoices and collection records</p></section><section className="panel"><div className="panel-head"><h3>Low Stock Alerts</h3>{action('View All', () => pageGo('Low Stock Alert'), 'ghost')}</div>{table(['Product', 'Stock', 'Minimum', 'Status'], low.slice(0, 5).map(p => [p.name, p.stock, p.min, pill(p.stock === 0 ? 'Out of Stock' : 'Low Stock', p.stock === 0 ? 'red' : 'amber')]))}</section></div><div className="metric-grid two">{metric('Points Used This Month',monthPointUsed,ClipboardList,'indigo')}{metric('Total Physical Stock',money(stockValue),Boxes,'teal')}{metric('Total Company Software Stock',money(sum(db.products.map(p=>Number(p.softwareStock||0)*Number(p.purchase||0)))),Boxes,'indigo')}</div>
        <section className="panel"><h3>Most Sold Products</h3>{table(['Product','Sold Qty'],mostSold.map(x=>[x.name,x.qty+' pcs']))}</section>
        <section className="panel"><h3>Quick Actions</h3><div className="quick">{[['New Sale', 'New Sale', Receipt], ['Deliver Products', 'Product Delivery', Truck], ['Receive Dues', 'Customer Dues', Coins], ['New Order', 'New Order', Building2], ['Leakage Claims', 'Leakage Claims', AlertTriangle], ['Cash to Bank', 'Cash & Bank', ArrowRightLeft], ['Reports', 'Reports', BarChart3]].filter(([,target])=>canPage(target)).map(([label, target, Icon]) => <button key={label} onClick={() => pageGo(target)}><Icon size={22}/><span>{label}</span></button>)}</div></section></>;
    else if(page==='Add Expense') body=<>{title('Add Expense','Record a Cash / Bank expense') }<section className="panel">{action('+ Add Expense',()=>open('expenseAdd',{mode:'Cash'}))}</section></>;
    else if(page==='Expense List') body=<>{title('Expense List','Unreturned expenses only; returned records remain in audit history')}{dateRange()}{table(['Date','Expense','Reason','Amount','Returned','Remaining','Paid From','Actions'],expenses.filter(x=>x.status!=='Returned'&&inRange(x.date)&&(x.id+x.name+x.reason).toLowerCase().includes(filter.toLowerCase())).map(x=>[x.date,x.name,x.reason,money(x.amount),money(x.returnAmount||0),money(Math.max(0,x.amount-(x.returnAmount||0))),x.mode,<div className="buttons">{action('View / Print',()=>{openInvoicePrint({invoice:{id:x.id,date:x.date,total:x.amount,paid:x.amount},customer:{name:x.name},profile:currentProfile,franchiseName:currentFranchise.name,items:[{name:x.reason||'Expense',qty:1,price:x.amount,pointType:'None',pointValue:0,delivered:1}],nonSaleDocument:true,documentType:'EXPENSE RECEIPT',paymentBreakdown:{cash:x.mode==='Cash'?x.amount:0,bank:x.mode==='Bank'?x.amount:0,paid:x.amount,dues:0},printFormat:db.settings?.printing?.saleFormat||'A4 Detailed',printSettings:db.settings?.printing||{},billingSettings:db.settings?.billing||{}})},'outline')}{action('Expense Return',()=>open('expenseReturn',{expenseId:x.id,mode:'Cash',returnType:'All',amount:''}),'outline')}</div>]))}{totals([['Outstanding Expenses (Filtered)',money(sum(expenses.filter(x=>x.status!=='Returned'&&inRange(x.date)&&(x.id+x.name+x.reason).toLowerCase().includes(filter.toLowerCase())).map(x=>Math.max(0,x.amount-(x.returnAmount||0)))))]])}</>;
    else if (page === 'New Sale')
        body=<>{title('New Sale', 'Create one invoice. Stock changes only on confirmed delivery.',action('+ Create Sale',()=>open('sale',{cash:0,online:0,utr:''})))}<section className="panel"><h3>Sale Invoice Form</h3><p>Fill in the customer, add products, and receive split Cash/Bank payment using the open invoice form.</p>{action('Open New Sale Form',()=>open('sale',{cash:0,online:0,utr:''}))}</section>
         <section className="panel"><h3>Recent Sale Invoices</h3><p className="hint">Most recent invoices first. Full invoice details open from the View button.</p>{table(['Invoice','Date','Customer','Amount','Payment Due','View'],[...db.invoices].sort((a,b)=>String(b.at||b.createdAt||b.date).localeCompare(String(a.at||a.createdAt||a.date))).slice(0,8).map(i=>[i.id,i.date,customer(i.customerId).name,money(i.total),money(invoiceDue(i)),action('View Invoice',()=>open('invoice',{invoiceId:i.id}),'outline')]))}</section></>;
    else if(page==='New Sale MRP')
      body=<>{title('New Sale MRP','Customer MRP invoice with discount; DP sale is created after Return & Convert',action('+ Create MRP Bill',()=>{if(!requireInvoiceProfile())return;setMrpCart([]);open('mrpSale',{cash:0,online:0,discountPercent:0});}))}<section className="panel"><h3>MRP Billing</h3><p>Enter customer/distributor and quantity, apply MRP discount, collect actual Cash/Bank. Invoice creation does not deduct stock.</p></section></>;
    else if(page==='MRP Bill List')
      body=<>{title('MRP Bill List','Customer MRP bills are distinct from DP Sale Invoices')}{dateRange()}{table(['MRP Bill','Date','Customer','MRP Total','Discount','Customer Bill','Received','DP Total','Delivery','Status','Actions'],(db.mrpBills||[]).filter(m=>inRange(m.date)&&(m.id+customer(m.customerId).name).toLowerCase().includes(filter.toLowerCase())).map(m=>[m.id,m.date,customer(m.customerId).name,money(m.mrpTotal),money(m.discountAmount),money(m.total),money(m.paid),money(m.dpTotal),m.items.reduce((n,x)=>n+x.delivered,0)+'/'+m.items.reduce((n,x)=>n+x.qty,0)+' pcs',pill(m.status==='Converted'?'Converted':m.status==='Refunded'?'Refunded':'Unconverted',m.status==='Converted'?'green':m.status==='Refunded'?'red':'amber'),<div className="record-actions">{action('View / Print',()=>open('mrpInvoice',{mrpBillId:m.id}),'outline')}{m.status==='Active'&&actionMenu([...(canAction('mrp.edit')&&m.items.every(it=>!Number(it.delivered||0))?[['Edit',()=>{setMrpCart(m.items.map(it=>({productId:it.productId,qty:it.qty})));const c=customer(m.customerId);open('mrpSale',{editMrpBillId:m.id,customerName:c.name,mobile:c.mobile,address:c.address||'',distributorName:m.distributorName||'',distributorMobile:m.distributorMobile||'',discountPercent:m.discountPercent||0,cash:0,online:0})},'outline']]:[]),...(canAction('mrp.refund')?[['Refund',()=>open('mrpRefund',{mrpBillId:m.id,payoutMode:'Cash',reason:'',refundDisbursed:false}),'danger']]:[])])}{m.status==='Active'&&Number(m.paid)<Number(m.total)&&action('Receive Dues',()=>open('mrpPayment',{mrpBillId:m.id,cash:0,online:0,utr:''}),'outline')}{m.status==='Active'&&canAction('mrp.convert')&&action('Convert to Sale',()=>open('mrpConvert',{mrpBillId:m.id,returnMode:'Cash'}),'primary')}{m.status==='Converted'&&<small>Linked: {m.convertedInvoiceId}</small>}</div>]))}</>;
    else if (page === 'Sale List' || page === 'Sale Invoice')
        body = <>{title('Sale List','All invoices · use Full Invoice Return for refunds',action('+ New Sale',()=>pageGo('New Sale')))}{dateRange()}
          {table(['Invoice','Customer / Mobile','Amount','Payment','Delivery / Return','Action','WhatsApp'],filteredInvoices.map(i=>[
           i.id,<>{customer(i.customerId).name}<br/><small>{customer(i.customerId).mobile}</small></>,
           money(i.total),isActive(i)?pill(invoiceDue(i)?'Due '+money(invoiceDue(i)):'Paid',invoiceDue(i)?'amber':'green'):pill(i.status,'red'),
           !isActive(i)?pill(i.status,'red'):hasReturns(i)?pill('Return','amber'):pill(pending(i)?'Pending '+pending(i):'Delivered',pending(i)?'amber':'green'),
           <div className="record-actions">
             {!isActive(i)?action('View / Print',()=>open('invoice',{invoiceId:i.id}),'ghost'):hasReturns(i)?action('Return Details',()=>open('returnDetails',{invoiceId:i.id}),'outline'):action('View / Print',()=>open('invoice',{invoiceId:i.id}),'ghost')}
             {isActive(i)&&pending(i)>0&&action('Deliver Pending',()=>{setActiveInvoice(i.id);open('delivery',{invoiceId:i.id})},'outline')}
             {(canAction('sale.edit')||canAction('sale.refund'))&&isActive(i)&&!hasReturns(i)&&!isPointUsed(i)&&actionMenu([...(canAction('sale.edit')?[['Edit',()=>openEditSale(i),'outline']]:[]),...(canAction('sale.refund')?[['Full Invoice Return',()=>openInvoiceRefund(i,'Refund'),'outline']]:[])])}
           </div>,whatsAppButton(customerInvoiceShare(i))
          ]))}
          {totals([['Active Invoices',filteredInvoices.filter(isActive).length],['Total Sale',money(sum(filteredInvoices.filter(isActive).map(i=>i.total)))],['Payment Dues',money(sum(filteredInvoices.map(invoiceDue)))],['Returned Invoices',filteredInvoices.filter(hasReturns).length]])}</>;
    
    else if (page === 'Customer History' || page === 'Customers & Ledger')
        body = <>{title('Customer History', 'Customer search, purchase and payment history', action('+ Add Customer', () => open('customer')))}<PaginatedCards resetKey={[page,filter].join('|')} items={db.customers.filter(c => (c.name + c.mobile).toLowerCase().includes(filter.toLowerCase()))} renderItem={c => <div className="panel customer-card" key={c.id}><div className="avatar">{c.name[0]}</div><h3>{c.name}</h3><p>{c.mobile} · {c.distributorId || 'No distributor ID'}</p><strong>Payment Due: {money(sum(db.invoices.filter(i => i.customerId === c.id).map(invoiceDue)))}</strong>{action('View History', () => open('ledger', { customerId: c.id }), 'outline')}</div>}/></>;
    else if (page==='Product Delivery'||page==='Pending Product Delivery')
        body=<>{title(page,page==='Product Delivery'?'One invoice per row · confirm only pending product quantities':'Find pending customer deliveries even when stock is available')}{dateRange()}
        {page==='Pending Product Delivery'&&<div className="tabbar">{[['available','Stock Available'],['out','Out of Stock'],['all','All Pending']].map(([k,label])=><button key={k} className={tab===k?'selected':''} onClick={()=>setTab(k)}>{label}</button>)}</div>}
        {table(['Invoice','Customer / Mobile','Products & Delivery Status','Pending Qty','Action','WhatsApp'],pendingInvoices.filter(i=>inRange(i.date)&&
          (page==='Product Delivery'||tab==='all'||i.items.some(it=>it.qty>it.delivered&&(tab==='available'?product(it.productId).stock>0:product(it.productId).stock<=0)))&&
          (i.id+customer(i.customerId).name+customer(i.customerId).mobile).toLowerCase().includes(filter.toLowerCase())
        ).map(i=>[i.id,<>{customer(i.customerId).name}<br/><small>{customer(i.customerId).mobile}</small></>,
          <details className="product-status-details"><summary>View {i.items.length} Products</summary>{i.items.map(it=><div className="product-status-row" key={it.productId}><b>{product(it.productId).name}</b> {it.qty<=it.delivered?pill('Delivered','green'):pill('Pending '+(it.qty-it.delivered)+' pcs','amber')} <small>Stock: {product(it.productId).stock}</small></div>)}</details>,
          pending(i)+' pcs',action('Open Delivery',()=>{setActiveInvoice(i.id);open('delivery',{invoiceId:i.id})},'outline'),whatsAppButton(deliveryShare(i,page))
        ]))}{totals([['Pending Pieces',sum(pendingInvoices.filter(i=>inRange(i.date)).map(pending))],['Pending Invoices',pendingInvoices.filter(i=>inRange(i.date)).length]])}</>;
        else if (page === 'Customer Dues')
        body = <>{title('Customer Dues', 'Collect old invoice dues; recorded on actual receipt date')}{dateRange()}{table(['Invoice', 'Customer', 'Mobile', 'Invoice Total', 'Received', 'Due', 'Action','WhatsApp'], db.invoices.filter(i => inRange(i.date) && invoiceDue(i) > 0 && (i.id + customer(i.customerId).name + customer(i.customerId).mobile).toLowerCase().includes(filter.toLowerCase())).map(i => [i.id, customer(i.customerId).name, customer(i.customerId).mobile, money(i.total), money(i.paid), pill(money(invoiceDue(i)), 'red'), action('Receive Dues', () => open('dues', { invoiceId: i.id, cash: '', online: '', utr: '' }), 'outline'),whatsAppButton(customerInvoiceShare(i))]))}{totals([['Total Dues (Filtered)',money(sum(db.invoices.filter(i => inRange(i.date)&&invoiceDue(i)>0&&(i.id+customer(i.customerId).name+customer(i.customerId).mobile).toLowerCase().includes(filter.toLowerCase())).map(invoiceDue)))]])}</>;
    else if (page==='Quotation')
        body=<>{title('Quotation','Edit existing quotations or convert them into sales',action('+ New Quotation',()=>open('quotation')))}{dateRange()}
          {table(['Quotation','Date','Customer / Mobile','Qty','Amount','Actions','WhatsApp'],(db.quotations||[]).filter(q=>!q.convertedInvoice&&q.status!=='Deleted'&&inRange(q.date)&&(q.id+q.customerName+(q.mobile||'')).toLowerCase().includes(filter.toLowerCase())).map(q=>[
             q.id,q.date,<>{q.customerName}<br/><small>{q.mobile||'—'}</small></>,sum((q.items||[]).map(it=>it.qty)),money(q.amount),<div className="record-actions">
              {action('View / Print',()=>{printInvoiceStyle(q,'QUOTATION')},'outline')}
              {(canAction('quotation.update')||canAction('quotation.delete'))&&actionMenu([...(canAction('quotation.update')?[['Edit',()=>openEditQuote(q),'outline']]:[]),...(canAction('quotation.delete')?[['Delete',()=>deleteQuotation(q),'danger']]:[])])}
              {action('Convert to Sale',()=>convertQuotation(q),'primary')}
            </div>,whatsAppButton(quoteShare(q))
          ]))}{totals([['Open Quotations',(db.quotations||[]).filter(q=>!q.convertedInvoice&&q.status!=='Deleted'&&inRange(q.date)).length]])}</>;
    
    else if (page==='Add Product'||page==='Stock'||page==='Products & Stock'||page==='Low Stock Alert'||page==='Low Stock Alerts'||page==='Adjust Stock')
        body=<>{title(page==='Low Stock Alert'?'Low Stock Alert':'Stock','Physical and Company Software Stock are separate product quantities',page==='Stock'||page==='Add Product'?<div className="buttons">{action('+ Add Product',()=>pageGo('Add Product'))}{(canAction('stock.adjust')||canAction('stock.software.adjust'))&&action('Adjust Stock',()=>open('adjust',{stockType:stockTab}),'outline')}</div>:null)}<div className="buttons stock-tabs"><button type="button" className={'btn '+(stockTab==='physical'?'primary':'outline')} onClick={()=>setStockTab('physical')}><strong>Physical Stock</strong></button><button type="button" className={'btn '+(stockTab==='software'?'primary':'outline')} onClick={()=>setStockTab('software')}><strong>Company Software Stock</strong></button></div>{table(['Product','Sale Price','Purchase Price','Point Type',stockTab==='physical'?'Physical Qty':'Software Qty','Stock Value','Total Points','Stock Alert Minimum Qty','Status','Action'],db.products.filter(p=>!(page==='Low Stock Alert'||page==='Low Stock Alerts')||p.stock<=p.min).filter(p=>p.name.toLowerCase().includes(filter.toLowerCase())).map(p=>{const qty=stockTab==='physical'?p.stock:(p.softwareStockInitialized?p.softwareStock:'Not Set');return [p.name,money(p.sale),money(p.purchase),pointText(p),qty,money(Number(qty||0)*p.purchase),Number(qty||0)*Number(p.pointValue||0),p.min,pill(stockTab==='software'&&!p.softwareStockInitialized?'Not Initialized':Number(qty)===0?'Out of Stock':Number(qty)<=p.min?'Low Stock':'Healthy',stockTab==='software'&&!p.softwareStockInitialized?'amber':Number(qty)===0?'red':Number(qty)<=p.min?'amber':'green'),canAction('product.update')?action('Edit',()=>openEditProduct(p),'outline'):'—']}))}{totals([['Products',db.products.length],['Total '+(stockTab==='physical'?'Physical':'Software')+' Qty',sum(db.products.map(p=>stockTab==='physical'?p.stock:Number(p.softwareStock||0)))+' pcs'],['Total Stock Value',money(sum(db.products.map(p=>(stockTab==='physical'?p.stock:Number(p.softwareStock||0))*p.purchase)))],['Total '+(stockTab==='physical'?'Physical':'Software')+' Stock Points',sum(db.products.map(p=>(stockTab==='physical'?Number(p.stock||0):(p.softwareStockInitialized?Number(p.softwareStock||0):0))*Number(p.pointValue||0)))],['Low Physical Stock',low.length]])}</>;
    else if(page==='Stock Check')
      body=<>{title('Stock Check','Compare actual physical stock without changing Book Stock',canAction('stock.check')?action('+ Start Stock Check',startStockCheck):null)}
        <div className="panel"><h3>Stock Verification</h3><p>Only products with software stock greater than 0 are included. Physical quantities must be entered, including 0 where counted. Submitting creates a report but never changes stock.</p></div>
        {table(['Check ID','Date / Time','Checked By','Products','Matched','Short PCS','Extra PCS','Report'],(db.stockChecks||[]).map(ch=>[ch.id,ch.at?new Date(ch.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):ch.date,ch.checkedBy,ch.summary.totalChecked,ch.summary.matched,ch.summary.totalShortPcs,ch.summary.totalExtraPcs,action('View / Print',()=>open('stockCheckView',{stockCheckId:ch.id}),'outline')]))}
      </>;
        else if(page==='New Order')
        body=<>{title('New Company Order','Create an order only; received stock appears in Order Received List.',action('+ Create Order',()=>open('order',{mode:'Bank',payment:0})))}<section className="panel"><h3>New Purchase Order</h3><p>Company details, products, quantities and Cash/Bank payment are entered in the order form.</p>{action('Open Order Form',()=>open('order',{mode:'Bank',payment:0}))}</section>
        <section className="panel"><h3>Recent Company Order Invoices</h3><p className="hint">Newest first; recent orders are visible here without changing the Order List.</p>{table(['Order No','Date','Company','Total','Status','View'],[...db.orders].sort((a,b)=>String(b.at||b.updatedAt||b.date).localeCompare(String(a.at||a.updatedAt||a.date))).slice(0,8).map(o=>[o.id,o.date,o.companyName,money(o.orderTotal),o.status,action('View / Print',()=>printInvoiceStyle(o,'PURCHASE ORDER'),'outline')]))}</section></>;
    else if(page==='Order List'||page==='Company Purchase')
        body=<>{title('Order List','Orders with pending quantities. Only View Invoice shows individual products.',action('+ New Order',()=>pageGo('New Order')))}{dateRange()}
        {table(['Order No','Date','Company','Ordered Qty','Received Qty','Pending Qty','Payment','Actions','WhatsApp'],db.orders.filter(o=>!['Cancelled','Deleted'].includes(o.status)&&o.items.some(it=>it.missing>0)&&inRange(o.date)&&(o.id+o.companyName).toLowerCase().includes(filter.toLowerCase())).map(o=>[
           o.id,o.date,o.companyName,sum(o.items.map(it=>it.ordered)),sum(o.items.map(it=>it.good+it.leakage)),sum(o.items.map(it=>it.missing)),money(orderPaidAmount(o,db.companyDuesPayments||[])),
           <div className="record-actions">{action('View / Print',()=>printInvoiceStyle(o,'PURCHASE ORDER'),'outline')}{action('Receive',()=>open('receive',{orderId:o.id,companyInvoice:o.companyInvoice||''}),'primary')}{(canAction('order.edit')||canAction('order.delete'))&&actionMenu([...(canAction('order.edit')?[['Edit',()=>openEditOrder(o),'outline']]:[]),...(canAction('order.delete')?[['Delete',()=>deletePendingOrder(o),'danger']]:[])])}</div>,whatsAppButton(orderShare(o))
        ]))}{totals([['Pending Orders',db.orders.filter(o=>!['Cancelled','Deleted'].includes(o.status)&&o.items.some(it=>it.missing>0)&&inRange(o.date)&&(o.id+o.companyName).toLowerCase().includes(filter.toLowerCase())).length],['Pending Pieces',sum(db.orders.filter(o=>!['Cancelled','Deleted'].includes(o.status)&&o.items.some(it=>it.missing>0)&&inRange(o.date)&&(o.id+o.companyName).toLowerCase().includes(filter.toLowerCase())).flatMap(o=>o.items.map(it=>it.missing)))],['Total Amount',money(sum(db.orders.filter(o=>!['Cancelled','Deleted'].includes(o.status)&&o.items.some(it=>it.missing>0)&&inRange(o.date)&&(o.id+o.companyName).toLowerCase().includes(filter.toLowerCase())).map(o=>Number(o.orderTotal||0))))]])}</>;
    else if(page==='Purchase List')
        body=<>{title('Order Received List','Partially received items keep the same Purchase Invoice number')}{dateRange()}
        {table(['Purchase Invoice','Date','Order No','Company Invoice','Total Qty','Good Qty','Leakage Qty','Pending Qty','Amount','Actions','WhatsApp'],(db.purchases||[]).filter(p=>!['Cancelled','Deleted'].includes(p.status)&&inRange(p.date)&&(p.id+p.orderId+(p.companyInvoice||'')).toLowerCase().includes(filter.toLowerCase())).map(p=>{
          const o=db.orders.find(x=>x.id===p.orderId);return [p.id,p.date,p.orderId,p.companyInvoice||'—',sum((o?.items||p.items).map(it=>it.ordered??it.good+it.leakage)),sum(p.items.map(it=>it.good)),sum(p.items.map(it=>it.leakage)),sum((o?.items||[]).map(it=>it.missing)),money(purchaseReceivedAmount(p,db.products)),
          <div className="record-actions">{action('View / Print',()=>printInvoiceStyle(p,'PURCHASE INVOICE'),'outline')}{canAction('purchase.edit')&&actionMenu([['Edit',()=>openEditPurchase(p),'outline']])}</div>,whatsAppButton(purchaseShare(p))];
        }))}
        {totals([['Purchase Invoices',(db.purchases||[]).filter(p=>!['Cancelled','Deleted'].includes(p.status)&&inRange(p.date)&&(p.id+p.orderId+(p.companyInvoice||'')).toLowerCase().includes(filter.toLowerCase())).length],['Good Stock Received',sum((db.purchases||[]).filter(p=>!['Cancelled','Deleted'].includes(p.status)&&inRange(p.date)&&(p.id+p.orderId+(p.companyInvoice||'')).toLowerCase().includes(filter.toLowerCase())).flatMap(p=>p.items.map(it=>it.good)))],['Leakage Pieces',sum((db.purchases||[]).filter(p=>!['Cancelled','Deleted'].includes(p.status)&&inRange(p.date)&&(p.id+p.orderId+(p.companyInvoice||'')).toLowerCase().includes(filter.toLowerCase())).flatMap(p=>p.items.map(it=>it.leakage)))],['Total Amount',money(sum((db.purchases||[]).filter(p=>!['Cancelled','Deleted'].includes(p.status)&&inRange(p.date)&&(p.id+p.orderId+(p.companyInvoice||'')).toLowerCase().includes(filter.toLowerCase())).map(p=>purchaseReceivedAmount(p,db.products))))]])}</>;
    
    else if(page==='Leakage Claims')
        body=<>{title('Leakage Claims','Leakage products not in physical stock · Replacement by Company Invoice')}{dateRange()}{table(['Claim','Company Invoice','Product','Leakage','Replaced','Company Due','Reason','Action','WhatsApp'],db.leakage.filter(l=>l.status!=='Void'&&inRange(db.orders.find(o=>o.id===l.orderId)?.date||today())&&(l.invoice+product(l.productId).name).toLowerCase().includes(filter.toLowerCase())).map(l=>[l.id,l.invoice,product(l.productId).name,l.qty,l.replaced,pill((l.qty-l.replaced)+' pcs',l.qty===l.replaced?'green':'red'),l.reason,l.qty>l.replaced?action('Receive Replacement',()=>open('replace',{companyInvoice:l.invoice,locked:true}),'outline'):'Resolved',whatsAppButton(leakageShare(l))]))}</>;
        else if(page==='Advance Payment Received')
        body=<>{title('Advance Payment Received','Create, print, use and return customer advances',action('+ Receive Advance',()=>open('advanceReceive',{customerId:'',amount:'',mode:'Cash',reference:''})))}{dateRange()}
        {table(['Receipt No','Date','Customer / Mobile','Received Via','Received','Used','Available','Status','Actions'],(db.advanceReceipts||[]).filter(r=>inRange(r.date)&&(r.id+customer(r.customerId).name+customer(r.customerId).mobile).toLowerCase().includes(filter.toLowerCase())).map(r=>{
          const allocated=sum((db.advanceAllocations||[]).filter(a=>a.receiptId===r.id).map(a=>Math.max(0,a.amount-(a.released||0)-(a.refunded||0))));
          const available=advanceReceiptAvailable(db,r);
          const returned=sum((db.advanceReturns||[]).filter(a=>a.receiptId===r.id).map(a=>a.amount));
          return [r.id,r.date,customer(r.customerId).name+' · '+customer(r.customerId).mobile,r.mode,money(r.amount),money(allocated),<strong>{money(available)}</strong>,pill(available===0?'Fully Used / Returned':allocated?'Partially Used':'Unused',available?'amber':'green'),<div className="record-actions">{action('View Receipt',()=>open('advanceView',{receiptId:r.id}),'outline')}{available>0&&canAction('advance.return')&&action('Return Advance',()=>open('advanceReturn',{receiptId:r.id,amount:'',mode:'Cash',reason:''}),'ghost')}</div>];
        }))}{totals([['Advance Received',money(sum((db.advanceReceipts||[]).map(x=>x.amount)))],['Total Available',money(sum((db.advanceReceipts||[]).map(x=>advanceReceiptAvailable(db,x))))],['Net Advance Collected',money(reportSummary(db).advancePaymentReceived)]])}</>;
        else if(page==='Company Dues')
        body=<>{title('Company Dues','Outstanding company order payments · deduct from Cash or Bank when actually paid')}{dateRange()}
        {table(['Order','Company','Order Total','Paid','Outstanding','Action','WhatsApp'],db.orders.filter(o=>!['Cancelled','Deleted'].includes(o.status)&&companyDue(o)>0&&inRange(o.date)&&(o.id+o.companyName).toLowerCase().includes(filter.toLowerCase())).map(o=>[
          o.id,o.companyName,money(o.orderTotal),money(Number(o.payment||0)+companyPaid(o.id)),pill(money(companyDue(o)),'red'),action('Pay Company Dues',()=>open('companyDue',{orderId:o.id,amount:'',mode:'Bank',utr:'',reference:''}),'outline'),whatsAppButton(orderShare(o))
        ]))}{totals([['Total Company Dues',money(sum(db.orders.filter(o=>!['Cancelled','Deleted'].includes(o.status)).map(companyDue)))],['Outstanding Orders',db.orders.filter(o=>!['Cancelled','Deleted'].includes(o.status)&&companyDue(o)>0).length]])}</>;
        else if(page==='Cash & Bank')
        body=<>{title('Cash & Bank','Date-wise transaction statements, transfers and refunds',<div className="buttons">{role==='Owner'&&db.payments.length===0&&db.orders.length===0&&action('Set Opening Balances',()=>open('opening',{cash:db.cashOpening||0,bank:db.bankOpening||0}),'outline')}{['Add Cash','Add Bank Amount','Adjust Cash','Adjust Bank'].filter(kind=>canAction(({'Add Cash':'finance.addCash','Add Bank Amount':'finance.addBank','Adjust Cash':'finance.adjustCash','Adjust Bank':'finance.adjustBank'})[kind])).map(kind=>action(kind,()=>open('manualBalance',{kind,mode:kind.includes('Bank')?'Bank':'Cash',direction:'Increase',amount:'',reason:'',reference:''}),'outline'))}{canAction('cash.transfer')&&action('Cash → Bank',()=>open('transfer'),'primary')}</div>)}
          {dateRange()}<div className="metric-grid two">{metric('Cash in Hand',money(cash),Banknote,'green')}{metric('Bank Balance',money(bank),Landmark,'indigo')}</div>
          {['Cash','Bank'].map(mode=><section className="panel" key={mode}><h3>{mode} Statement</h3>
            {table(['Date','Type','Reference','Received','Paid Out','Running Balance'],statement(mode).map(x=>[x.date,x.type,x.ref,money(x.incoming),money(x.outgoing),money(x.balance)]))}
            {totals([['Received',money(sum(statement(mode).map(x=>x.incoming)))],['Paid Out',money(sum(statement(mode).map(x=>x.outgoing)))],['Net',money(sum(statement(mode).map(x=>x.incoming-x.outgoing)))]])}</section>)}
        </>;
    
    else if(page==='Daily Cash Closing')
        body=<>{title('Daily Cash Closing','Review cash closing statements by date',action('Close Today',()=>open('closing',{actual:''})))}{dateRange()}
        <div className="metric-grid two">{metric('Expected Cash',money(cash),Banknote,'green')}{metric('Closings (selected dates)',db.closings.filter(x=>inRange(x.date)).length,ClipboardList,'blue')}</div>
        {table(['Date','Expected','Actual','Difference','Reason','By'],db.closings.filter(x=>inRange(x.date)).map(c=>[c.date,money(c.expected),money(c.actual),money(c.difference),c.reason,c.by]))}</>;
    
    else if(page==='Return / Refund / Exchange')
        body=<>{title('Return / Refund / Exchange','Original payment mode, audit history and one-time refund protection',action('+ Record Partial Return',()=>open('refund',{mode:'Cash',type:'Refund',condition:'Good'})))}{dateRange()}
        <h3>Pending Full Invoice Refund</h3>
        {table(['Invoice','Customer','Received','Delivery','Action'],db.invoices.filter(i=>isActive(i)&&!hasReturns(i)&&!isPointUsed(i)&&inRange(i.date)&&(i.id+customer(i.customerId).name+customer(i.customerId).mobile).toLowerCase().includes(filter.toLowerCase())).map(i=>[i.id,customer(i.customerId).name,money(sum(invoiceNetReceipts(i).map(p=>p.amount))),pending(i)+' pcs pending',account.role==='owner'?action('Refund Invoice',()=>openInvoiceRefund(i,'Refund'),'outline'):'Owner only']))}
        <h3>Full Return / Refund History</h3>
        {table(['Date','Invoice','Status','New Sale Reversed','Dues Reversed','Advance Refunded','Cash Refunded','Bank Refunded','By'],(db.invoiceRefundHistory||[]).filter(r=>inRange(r.date)&&(r.invoiceId+String(r.performedBy||'')).toLowerCase().includes(filter.toLowerCase())).map(r=>[r.date,r.invoiceId,pill(r.kind,'amber'),money(r.saleAmount),money(r.duesAmount),money(r.advanceAmount),money(r.methodTotals?.Cash),money(r.methodTotals?.Bank),r.performedBy]))}
        <h3>Product-wise Return History</h3>
        {table(['Date','Invoice','Product','Qty','Type','Refund','Dues Adjusted','WhatsApp'],db.returns.filter(r=>inRange(r.date)&&!isPointUsed(db.invoices.find(i=>i.id===r.invoiceId)||{pointUsed:false,items:[]})).map(r=>[r.date,r.invoiceId,product(r.productId).name,r.qty,r.type,money(r.amount),money(r.duesAdjusted||0),whatsAppButton(returnShare(r))]))}
        <p className="hint">Refunds reverse payment entries from original sources. Delivered stock returns only when good goods are physically received.</p></>;
    
    else if(page==='Pending Point')
        body=<>{title('Pending Point','Invoice products whose eligible points are not yet used')}{dateRange()}
        {table(['Invoice','Date','Customer','Unused Products Amount','Remaining Points','Status','Action','WhatsApp'],db.invoices.filter(i=>pointsRemaining(i)&&inRange(i.date)&&(i.id+customer(i.customerId).name).toLowerCase().includes(filter.toLowerCase())).map(i=>[
          i.id,i.date,customer(i.customerId).name,<strong>{money(pointSummary(i).amount)}</strong>,<strong>{pointSummary(i).points} Points</strong>,
          pill(i.items.some(it=>it.pointUsed||Number(it.pointUsedQty)>0)?'Partially Used':'Unused',i.items.some(it=>it.pointUsed||Number(it.pointUsedQty)>0)?'blue':'amber'),action('Mark Product Points',()=>open('points',{invoiceId:i.id,personName:'',pointId:''}),'outline'),whatsAppButton({...customerInvoiceShare(i),type:'Pending Point',title:'Pending Points - '+i.id})
        ]))}{totals([['Invoices With Pending Points',db.invoices.filter(i=>pointsRemaining(i)&&inRange(i.date)&&(i.id+customer(i.customerId).name).toLowerCase().includes(filter.toLowerCase())).length],['Total Amount',money(sum(db.invoices.filter(i=>pointsRemaining(i)&&inRange(i.date)&&(i.id+customer(i.customerId).name).toLowerCase().includes(filter.toLowerCase())).map(i=>pointSummary(i).amount)))],['Total Point',sum(db.invoices.filter(i=>pointsRemaining(i)&&inRange(i.date)&&(i.id+customer(i.customerId).name).toLowerCase().includes(filter.toLowerCase())).map(i=>pointSummary(i).points))+' Points']])}</>;
    else if(page==='Required Stock'){
        body=<>{title('Required Stock','All pending invoice points · Company Software Stock shortages only')}
          {shortage.missingProducts>0&&<p className="hint" role="alert">Some pending products are missing from the master; restore their master DP/SP before using these totals for an order.</p>}
          {shortage.rows.length?table(['Product','Pending Qty','Available Company Software Stock','Required Qty','Amount','SP'],shortage.rows.map(r=>[r.product,r.pendingQty,r.available,r.requiredQty,r.missing?'—':money(r.amount),r.missing?'—':Number(r.sp.toFixed(8))])):<section className="panel"><p className="empty">No required stock. Company Software Stock is sufficient for all pending invoice points.</p></section>}
          {totals([['Total Quantity',shortage.totalQuantity],['Total Amount',money(shortage.totalAmount)],['Total SP',shortage.totalSP]])}</>;
    }
    else if(page==='Approved Point List'){
        const approved=listExportData('Approved Point List',db,{from:dateFrom,to:dateTo,search:filter,stockType:stockTab});
        body=<>{title('Approved Point List','Latest approval first · India time (IST)')}<section className="panel"><strong style={{fontSize:20}}>Company Software Stock: {money(sum(db.products.map(p=>Number(p.softwareStock||0)*Number(p.purchase||0))))}</strong><p className="hint">Calculated as product-wise Software Stock Qty × Purchase Price. Uninitialized legacy products are excluded. No manual Set/Edit financial balance.</p></section>{dateRange()}
         <p className="hint">{dateFrom||dateTo?'Approval date range: '+(dateFrom||'Any start')+' to '+(dateTo||'Any end'):'All Dates · All months and years'}</p>
         {table(approved.heads,approved.rows,approved)}
         {totals(approved.totals.map(([k,v])=>[k,k==='Total Point'?v+' Points':v]))}
        </>;
    }

    else if (page === 'Staff & Permissions')
        body = <>{title('Staff & Permissions','Separate authenticated staff logins and server-enforced roles',role==='Owner'?action('+ Create Staff Login',()=>{setStaffGrants([]);open('staff',{role:'cashier'})}):null)}<section className="panel"><h3>Signed-in User</h3><p>{account.name} · {account.mobile||'Mobile not set'} · {account.role}</p><p className="hint">Only owners create Staff Logins. Manager and Cashier have restricted permissions.</p>{table(['Staff','Login Mobile','Role','Status','Action'],db.staff.map(x=>[x.name,x.mobile||'—',x.role,x.status,role==='Owner'?<div className="record-actions">{action('Set Mobile',()=>open('staffMobile',{staffId:x.id,staffName:x.name,mobile:x.mobile||''}),'outline')}{action('Permissions',()=>{setStaffGrants(Array.isArray(x.permissions)?x.permissions:[]);open('staffPermissions',{staffId:x.id,staffName:x.name})},'outline')}{action(x.status==='Active'?'Disable':'Enable',()=>commit('staff.status',{staffId:x.id,active:x.status!=='Active'},'Staff access updated'))}</div>:'—']))}</section></>;
    else if (page === 'Audit History')
        body = <>{title('Audit History', 'Server-recorded activity with a date and authenticated actor')}{table(['Date', 'Action', 'Details', 'By'], db.audit.map(a => [a.date, a.action, a.detail, a.by]))}</>;
    else if (page === 'Reports')
        body = <>{title('Reports', 'Sale, actual collections, advance, dues and pending delivery — synchronized')}{dateRange()}<div className="metric-grid four">{metric('Total Sales', money(rangeSummary.totalSale), Receipt, 'blue')}{metric('Payments Received', money(rangeSummary.totalPaymentReceived), Wallet, 'green')}{metric('Customer Dues', money(rangeSummary.customerDues), Coins, 'rose')}{metric('Pending Delivery', rangeSummary.pendingDelivery + ' pcs', Truck, 'purple')}</div><section className="panel"><h3>Payment Received Breakdown</h3>{totals([['New Sale',money(rangeSummary.newSalePayment)],['Dues',money(rangeSummary.duesCollectionPayment)],['Advance',money(rangeSummary.advancePaymentReceived)]])}</section><section className="panel"><h3>Collections by Payment Mode</h3>{table(['Mode', 'Total Received'], [['Cash', money(cashIn)], ['Bank', money(bankIn)]])}</section><section className="panel"><h3>Invoice-wise Points</h3>{table(['Invoice', 'Product-wise Points', 'Used On ID'], db.invoices.map(i => [i.id, i.items.map(x => pointText(product(x.productId), x.qty)).filter(t => t !== '—').join(' · ') || '—', i.pointId || 'Unused']))}</section></>;
    else if (page === 'WhatsApp Connection')
        body = <>{title('WhatsApp Connection', 'Official WhatsApp Business onboarding is not configured')}<section className="panel whatsapp"><WhatsAppLogo size={52}/><h2>Franchise WhatsApp</h2>{pill('Not Connected', 'amber')}<p>Official WhatsApp Business connection requires authorized Meta onboarding and approved templates. Messaging is not enabled; you can copy invoice text below.</p>{action('Preview Invoice Message', () => open('whatsapp', { invoiceId: db.invoices[0]?.id }), 'outline')}</section></>;
    else if (page === 'Settings')
        body = <SettingsPage settings={db.settings||NO_SETTINGS} profile={currentProfile} franchiseName={currentFranchise.name} account={account} onSave={(section,values)=>onCommand('settings.update',{section,values})} onProfile={()=>pageGo('My Profile')} latestInvoice={db.invoices.length?(()=>{const invoice=db.invoices[0];return {invoice,customer:customer(invoice.customerId),items:invoice.items.map(x=>({...x,name:product(x.productId).name})),deliveryHistory:db.deliveryHistory.filter(h=>h.invoiceId===invoice.id)}})():null}/>;
    else if (page === 'My Profile')
        body = <>{title('My Profile', 'Franchise details shown at the top of every Sale Invoice', action('Edit Profile', () => open('profile', { franchiseName: currentProfile.franchiseName || currentFranchise.name, address: currentProfile.address || '', gst: currentProfile.gst || '', mobile: currentProfile.mobile || '', email: currentProfile.email || '', ownerName: currentProfile.ownerName || '', logo: currentProfile.logo || '', signature:currentProfile.signature||'' })))}<div className="panel profile-overview">{currentProfile.logo && <img src={currentProfile.logo} className="profile-logo" alt="Franchise logo"/>}<h2>{currentProfile.franchiseName || currentFranchise.name}</h2><p>{currentProfile.address || 'Address not set'}</p><p>GST No: <b>{currentProfile.gst || '—'}</b></p><p>Mobile: <b>{currentProfile.mobile || '—'}</b></p><p>Email: <b>{currentProfile.email || '—'}</b></p>{currentProfile.signature&&<div><small>Authorised Signature</small><img src={currentProfile.signature} alt="Authorised Signature" className="signature-preview"/></div>}<p className="hint">These details will appear on all printed Sale Invoices.</p><p><strong>Login Recovery Email:</strong> {account.recoveryEmail||'Not configured'}</p><p className="hint">Recovery email belongs to this exact login account (owner/staff), not to all franchise users.</p><button className="btn outline" type="button" onClick={()=>open('recoveryEmail',{email:account.recoveryEmail||'',password:''})}>Set My Recovery Email</button><div className="profile-actions"><button className="btn outline" onClick={()=>open('password')}>Change My Password</button><button className="btn ghost" onClick={onLogout}><LogOut size={16}/> Sign Out</button></div></div></>;
    const invoice = db.invoices.find(i => i.id === (draft.invoiceId || ((modal === 'delivery'||modal==='postSaleDelivery') ? activeInvoice : '')))||(db.mrpBills||[]).find(i=>i.id === (draft.invoiceId || ((modal==='delivery'||modal==='postSaleDelivery')?activeInvoice:''))); 
    const chosenCustomer = customer(draft.customerId);
    const chosenProduct = product(draft.productId);
    return <div className="app">{sidebar&&<button type="button" className="mobile-scrim" aria-label="Close navigation" onClick={()=>setSidebar(false)} />}<aside id="franchise-nav" className={'sidebar ' + (!sidebar ? 'collapsed' : '')}><div className="brand"><img className="app-logo" src="/mlm-bill-logo.png" alt="MLM BILL SOFTWARE" />{sidebar && <div className="app-brand-caption">Franchise Billing</div>}</div><div className="nav-scroll">{visibleNavGroups.map(g => { const Icon = g.icon; return <div className="nav-group" key={g.name}>{g.children ? <><button className={'nav-item group-head ' + (g.children.some(x => x[1] === page) ? 'group-active' : '')} onClick={() => { setGroups(v=>({[g.name]:!v[g.name]})); if (!sidebar)
        setSidebar(true); }}><Icon size={19}/>{sidebar && <span>{g.name}</span>}{sidebar && (groups[g.name] ? <ChevronDown size={16} className="nav-arrow"/> : <ChevronRight size={16} className="nav-arrow"/>)}</button>{sidebar && groups[g.name] && <div className="submenu">{g.children.map(([name, target]) => <button key={name} className={'nav-item sub-item ' + (page === target ? 'active' : '')} onClick={() => pageGo(target)}>{name}{target === 'Low Stock Alert' && <em>{low.length}</em>}</button>)}</div>}</> : <button className={'nav-item ' + (page === g.page ? 'active' : '')} onClick={() => pageGo(g.page)}><Icon size={19}/>{sidebar && <span>{g.name}</span>}</button>}</div>; })}</div><div className="sidebar-bottom"><span style={{color:'#ffdddd',fontSize:11,padding:12}}>MLM BILL SOFTWARE · Licensed Account</span><button type="button" className="nav-item sidebar-logout" onClick={onLogout}><LogOut size={19}/>{sidebar&&<span>Logout</span>}</button></div></aside><div className="main"><header className="topbar"><button className="icon-button" aria-label="Toggle navigation" aria-expanded={sidebar} aria-controls="franchise-nav" onClick={() => setSidebar(!sidebar)}><Menu size={22}/></button>{!DATE_FILTER_PAGES.has(page)&&<div className="topsearch"><Search size={18}/><input placeholder="Search on this page..." value={filter} onChange={e => setFilter(e.target.value)}/></div>}<div className="top-right"><span className="plan-days-left">{account.licenseUntil?Math.max(0,Math.ceil((new Date(account.licenseUntil+'T23:59:59+05:30').getTime()-Date.now())/86400000))+' days left':'Plan expiry unavailable'}</span><span className="franchise-label">{currentProfile.franchiseName||account.franchiseName||currentFranchise.name}</span><button type="button" className="profile-shortcut" aria-label="Open My Profile" onClick={()=>pageGo("My Profile")}><UserCircle size={22}/></button></div></header><main className="content"><ListRowsContext.Provider value={Number(db.settings?.general?.rowsPerPage||10)}>{body}</ListRowsContext.Provider></main><footer className="footer">{currentProfile.franchiseName || currentFranchise.name} · Powered by MLM BILL SOFTWARE</footer></div>{toast && <div className={'toast'+(toast.error?' toast-error':'')} role={toast.error?'alert':'status'}>{toast.error?<AlertTriangle size={17}/>:<Check size={17}/>} {toast.message}</div>}
        {modal && <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget)
            close(); }}><div className="dialog"><div className="dialog-head"><h2>{({ profile: 'My Profile', quotation: draft.quotationId?'Edit Quotation':'New Quotation', customer: 'Add Customer', product: draft.productId?'Edit Product':'Add Product', sale: draft.editInvoiceId?'Edit Sale Invoice':'New Sale Invoice', invoice: 'Invoice Details', ledger: 'Customer Ledger', delivery: 'Confirm Product Delivery', postSaleDelivery:'Invoice Saved — Confirm Product Delivery',mrpSale:'New MRP Bill',mrpConvert:'Return & Convert to DP Sale',mrpInvoice:'Customer MRP Bill',mrpPayment:'Receive MRP Bill Dues',profileRequired:'Create your profile',stockCheck:'Start Stock Check',stockCheckView:'Saved Stock Check Report', dues: 'Receive Customer Dues', companyDue:'Pay Company Dues', order: draft.orderId?'Edit Company Order':'New Company Order', receive: 'Receive Company Products', replace: 'Receive Leakage Replacement', password:'Change My Password',opening:'Set Opening Cash & Bank',transfer: 'Cash to Bank Transfer', paymentCorrect:'Correct Invoice Payment', manualBalance:'Manual Cash / Bank Ledger Entry', adjust: 'Stock Adjustment', refund: 'Return / Refund / Exchange', invoiceRefund:'Full Invoice Return', points: 'Mark Invoice Points Used', closing: 'Daily Cash Closing', staff: 'Add Staff',staffPermissions:'Staff Access Permissions', whatsapp: 'WhatsApp Message Preview', sharePdf: 'Share Invoice Link / WhatsApp PDF',orderInvoice:'View Company Order',purchaseInvoice:'Purchase Invoice',purchaseEdit:'Correct Purchase Receipt',returnDetails:'Returned Products',expenseAdd:'Add Expense',expenseReturn:'Expense Return',recoveryEmail:'My Login Recovery Email' })[modal]}</h2><button onClick={close}>✕</button></div><div className="dialog-body">
        {modal==='sharePdf'&&shareRecord?.invoiceId&&<div className="share-preview invoice-link-share">
          <p className="hint">Customer का Invoice Link बनाया गया है। Link खोलने पर सिर्फ इस Invoice की Details और Download PDF button मिलेगा। Link 30 दिन तक मान्य है।</p>
          <div className="fixed-invoice"><b>{shareRecord.title}</b><p>{shareRecord.reference} · {shareRecord.contact}</p>
            <label className="field">Customer WhatsApp Mobile<input type="tel" value={shareRecord.mobile||''} onChange={e=>setShareRecord(r=>({...r,mobile:e.target.value}))} placeholder="Customer mobile"/></label></div>
          {invoiceLinkError&&<p className="saas-error">{invoiceLinkError}</p>}
          {shareBusy&&<p className="hint">Secure Invoice Link बना रहे हैं…</p>}
          {invoiceLink&&<><label className="field">Invoice Link<input aria-label="Invoice Link" readOnly value={invoiceLink}/></label>
            <p className="hint">Expires: {new Date(invoiceLinkExpiry).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} · Anyone possessing this link can view this single invoice.</p>
            <label className="field">WhatsApp Message Preview<textarea rows={12} readOnly value={invoiceMessage}/></label>
            <div className="buttons">{action('Open WhatsApp with Message',sendInvoiceLinkToWhatsApp)}
              {action('Copy Invoice Link',()=>copyInvoiceText(invoiceLink),'outline')}
              {action('Copy Full Message',()=>copyInvoiceText(invoiceMessage),'outline')}
              {action('View Customer Invoice',()=>window.open(invoiceLink,'_blank','noopener,noreferrer'),'outline')}
              {action('Revoke This Link',revokeInvoiceLink,'outline')}
            </div></>}
          {!shareBusy&&!invoiceLink&&action('Retry Create Link',()=>createInvoiceLink(shareRecord),'outline')}
          <div className="buttons">{action('Close',close,'ghost')}</div>
        </div>}
        {modal==='sharePdf'&&shareRecord&&!shareRecord.invoiceId&&<div className="share-preview"><p className="hint">PDF इसी Row की Details से बनेगा। भेजने से पहले नीचे जाँचें।</p><div className="fixed-invoice"><b>{shareRecord.title}</b><p>{shareRecord.reference} · {shareRecord.contact}</p><label className="field">WhatsApp Mobile (editable for this share only)<input type="tel" inputMode="tel" value={shareRecord.mobile||''} placeholder="Customer / company WhatsApp number" onChange={e=>setShareRecord(r=>({...r,mobile:e.target.value}))}/></label></div><div className="share-lines">{(shareRecord.fields||[]).map(([k,v],i)=><div key={i}><span>{k}</span><b>{v}</b></div>)}{(shareRecord.lines||[]).map((x,i)=><div key={'p'+i}><span>{x.label}</span><b>{x.detail}</b></div>)}{(shareRecord.totals||[]).map(([k,v],i)=><div key={'t'+i}><strong>{k}</strong><strong>{v}</strong></div>)}</div><p className="hint">Supported Mobile: PDF Share Sheet खोलें और WhatsApp चुनें। Desktop: PDF Download होगा; WhatsApp Chat में इसे Attach करें। Chat Link PDF को अपने आप Attach नहीं करता।</p><div className="buttons">{action(shareBusy?'Preparing PDF...':'Confirm & Share PDF',shareAction)}{action('Print Record',()=>{if(!openRecordPrint(shareRecord,{printing:db.settings?.printing||{},profile:currentProfile,businessName:currentFranchise.name}))notify('Allow pop-ups to open print dialog')},'outline')}{action('Close',close,'ghost')}</div></div>}
        {modal==='advanceReceive'&&<><h3>New Advance Payment Receipt</h3>
          <label className="field"><span>Customer Name or Mobile *</span><input value={draft.advanceCustomerName||''} placeholder="Start typing customer name or mobile..." autoComplete="off" onChange={e=>{setDraft(d=>({...d,advanceCustomerName:e.target.value,customerId:''}));setAdvanceSuggestions(true);}}/>
            {advanceSuggestions&&(draft.advanceCustomerName||'').trim()&&<div className="customer-suggest" role="listbox" aria-label="Matching advance customers">
              {db.customers.filter(c=>(c.name+' '+c.mobile).toLowerCase().includes((draft.advanceCustomerName||'').toLowerCase())).slice(0,8).map(c=><button key={c.id} type="button" role="option" aria-selected={false} onClick={()=>{setDraft(d=>({...d,customerId:c.id,advanceCustomerName:c.name,addingCustomer:false}));setAdvanceSuggestions(false)}}>{c.name} · {c.mobile} · {c.address||'No address'}</button>)}
            </div>}
          </label>
          <div className="buttons">{action(draft.addingCustomer?'Hide New Customer Form':'+ Add New Customer',()=>setDraft(d=>({...d,addingCustomer:!d.addingCustomer,newCustomerName:d.advanceCustomerName||''})),'outline')}</div>
          {draft.addingCustomer&&<div className="panel"><h4>Add Customer while receiving Advance</h4><div className="formgrid">{field('newCustomerName','Customer Name *')}{field('newCustomerMobile','Mobile Number *')}{field('newCustomerAddress','Customer Address *')}</div>{action('Save & Select Customer',addAdvanceCustomer)}</div>}
          {draft.customerId&&<p><b>{customer(draft.customerId).name}</b> · {customer(draft.customerId).mobile} · {customer(draft.customerId).address||'—'}</p>}
          <div className="formgrid">{field('amount','Advance Received (₹)','number')}{field('mode','Received Via','text',['Cash','Bank'])}{draft.mode==='Bank'&&field('utr','Bank UTR / Transaction Reference No. *')}{draft.mode==='Bank'&&draft.utr&&utrOwner(draft.utr)&&<p className="validation-error">UTR Already Used - {utrOwner(draft.utr).label}</p>}</div>
          {!draft.customerId&&<p className="validation-error">Select an existing customer from suggestions or save a new customer before receiving advance.</p>}{action('Save Advance Receipt',receiveAdvance)}
        </>}
        {modal==='advanceReturn'&&(()=>{const r=(db.advanceReceipts||[]).find(x=>x.id===draft.receiptId);return r?<><div className="fixed-invoice"><b>{r.id} — {customer(r.customerId).name}</b><p>Available Return Amount: <strong>{money(advanceReceiptAvailable(db,r))}</strong></p></div>{field('amount','Amount to Return (₹)','number')}{field('mode','Refund Via','text',['Cash','Bank'])}{field('reason','Reason *')}{action('Confirm Return Advance',()=>{if(!window.confirm('Confirm this money was actually returned to the customer?'))return;returnAdvance()})}</>:null})()}
        {modal==='advanceView'&&(()=>{const r=(db.advanceReceipts||[]).find(x=>x.id===draft.receiptId);if(!r)return null;const allocations=(db.advanceAllocations||[]).filter(a=>a.receiptId===r.id);const used=sum(allocations.map(a=>Math.max(0,a.amount-(a.released||0)-(a.refunded||0))));const returned=sum((db.advanceReturns||[]).filter(a=>a.receiptId===r.id).map(a=>a.amount));const record={type:'Advance Payment Receipt',title:'Advance Payment Receipt',reference:r.id,contact:customer(r.customerId).name,mobile:customer(r.customerId).mobile,date:r.date,fields:[['Customer Address',customer(r.customerId).address||'—'],['Received Via',r.mode],...(r.mode==='Bank'?[['Bank UTR / Transaction No.',r.utr||r.reference||'—']]:[]),['Total Advance Received',money(r.amount)],['Total Returned',money(returned)]],lines:allocations.map(a=>({label:a.invoiceId,detail:'Used '+money(Math.max(0,a.amount-(a.released||0)-(a.refunded||0)))+' · '+a.date})),totals:[['Total Used',money(used)],['Available Advance',money(advanceReceiptAvailable(db,r))]]};return <><div className="fixed-invoice"><b>{currentProfile.franchiseName||currentFranchise.name}</b><p>{currentProfile.ownerName||''} · {currentProfile.mobile||''}</p><p>{currentProfile.address||''} · {currentProfile.email||''} · GST {currentProfile.gst||'—'}</p><b>{r.id}</b><p>{customer(r.customerId).name} · {r.date} · {r.mode==='Bank'?'UTR '+(r.utr||r.reference||'—'):'Cash'}</p></div>{table(['Invoice','Date','Used','Released','Refunded'],allocations.map(a=>[a.invoiceId,a.date,money(Math.max(0,a.amount-(a.released||0)-(a.refunded||0))),money(a.released),money(a.refunded)]))}{totals(record.totals)}{action('Print / Save Receipt',()=>{printAdvanceReceipt(r)})}</>})()}
        {modal === 'customer' && <>{field('name', 'Customer Name')}{field('mobile', 'Mobile Number')}{field('address', 'Address')}{field('distributorId', 'Distributor ID (optional)')}{action('Save Customer', saveCustomer)}</>}
        {modal==='product'&&<div className="formgrid">{field('name','Product Name')}{field('sale','DP Price (Normal Sale)','number')}{field('mrp','MRP Price','number')}{field('purchase','Purchase Price','number')}{!draft.productId&&field('stock','Opening Physical Quantity (pcs)','number')}{(!draft.productId||!draft.softwareStockInitialized)&&field('softwareStock','Opening Company Software Stock Qty (pcs)','number')}{field('min','Stock Alert Minimum Qty','number')}{field('pointType','Single Point Type','text',['None','SP','BV','PV'])}{draft.pointType&&draft.pointType!=='None'&&field('pointValue',draft.pointType+' per Piece','number')}<p className="full hint">{draft.productId?'Historical invoice prices stay unchanged. Software opening quantity can only be initialized once.':'Physical Stock and Company Software Stock are maintained separately.'}</p><div className="full">{action(draft.productId?'Update Product':'Save Product',saveProduct)}</div></div>}
                {modal==='mrpSale'&&<>
          {draft.editMrpBillId&&<p className="hint">Editing {draft.editMrpBillId}. Existing customer and all received payments are retained. Editing is allowed only before delivery.</p>}
          <div className="formgrid"><label className="field"><span>Customer Name *</span><input value={draft.customerName||''} placeholder="Type customer name..." onChange={e=>setDraft(v=>({...v,customerName:e.target.value,customerSelected:false}))}/>{draft.customerName&&!draft.customerSelected&&<div className="customer-suggest">{db.customers.filter(c=>c.name.toLowerCase().includes(draft.customerName.toLowerCase())).slice(0,8).map(c=><button key={c.id} type="button" onClick={()=>setDraft(v=>({...v,customerName:c.name,mobile:c.mobile,address:c.address||'',distributorId:c.distributorId||'',customerSelected:true}))}>{c.name} · {c.mobile}</button>)}</div>}</label>{field('mobile','Customer Mobile *')}{field('address','Address')}{field('distributorName','Distributor Name')}{field('distributorMobile','Distributor Mobile')}</div>
          <div className="inline"><label className="field"><span>Add MRP Product</span><select id="mrp-product-select" defaultValue=""><option value="">Select Product</option>{db.products.map(p=><option key={p.id} value={p.id}>{p.name} · MRP {money(p.mrp??p.sale)} · DP {money(p.sale)}</option>)}</select></label><label className="field"><span>Qty</span><input id="mrp-product-qty" type="number" min="1" defaultValue="1"/></label><button className="btn outline align-bottom" onClick={()=>addCartProduct(setMrpCart,'mrp-product-select','mrp-product-qty')}>+ Add</button></div>
          {table(['Product','Qty','DP / Pc','MRP / Pc','MRP Amount','Remove'],mrpCart.map(x=>[product(x.productId).name,<input type="number" min="1" value={x.qty} onChange={e=>setMrpCart(a=>a.map(v=>v.productId===x.productId?{...v,qty:e.target.value}:v))}/>,money(product(x.productId).sale),money(product(x.productId).mrp??product(x.productId).sale),money((product(x.productId).mrp??product(x.productId).sale)*Number(x.qty||0)),action('Remove',()=>setMrpCart(a=>a.filter(v=>v.productId!==x.productId)),'ghost')]))}
          {(()=>{const mrpTotal=sum(mrpCart.map(x=>Number(product(x.productId).mrp??product(x.productId).sale)*Number(x.qty||0))),dpTotal=sum(mrpCart.map(x=>Number(product(x.productId).sale)*Number(x.qty||0))),percent=Number(draft.discountPercent||0),final=Math.round(mrpTotal*(100-percent))/100,received=Number(draft.cash||0)+bankTotal();return <><div className="formgrid">{field('discountPercent','Discount % (0–100)','number')}{!draft.editMrpBillId&&field('cash','Cash Received','number')}</div>{!draft.editMrpBillId&&bankEditor()}{totals([['MRP Total',money(mrpTotal)],['Discount',money(mrpTotal-final)],['Customer Bill',money(final)],['Total DP',money(dpTotal)],['Payment Received',money(received)],['Customer Balance',money(final-received)]])}{final<dpTotal&&<p className="validation-error">Discounted bill below DP; change discount before saving.</p>}</>})()}
          {action(draft.editMrpBillId?'Save MRP Changes':'Save MRP Bill & Choose Delivery',createMrp)}
        </>}
        {modal==='profileRequired'&&<><p className="validation-error">Create your profile before making an invoice. Franchise Name, valid Mobile Number, Address and GST Number are required.</p>{action('Create Profile',()=>open('profile',{franchiseName:currentProfile.franchiseName||'',ownerName:currentProfile.ownerName||'',mobile:currentProfile.mobile||'',address:currentProfile.address||'',gst:currentProfile.gst||'',logo:currentProfile.logo||'',signature:currentProfile.signature||''}),'primary')}</>}{modal==='mrpConvert'&&(()=>{const m=(db.mrpBills||[]).find(x=>x.id===draft.mrpBillId);if(!m)return null;const amount=Number(m.paid||0)-Number(m.dpTotal||0);return <><div className="fixed-invoice"><b>{m.id}</b><p>Customer received: {money(m.paid)}</p><p>DP total: {money(m.dpTotal)}</p><p>MRP outstanding: {money(Math.max(0,Number(m.total)-Number(m.paid)))} (not included in received payment)</p><h3>Return to Distributor: {money(Math.max(0,amount))}</h3></div>{amount>0&&field('returnMode','Refund / Return From','text',['Cash','Bank'])}<p className="hint">One atomic Save: Distributor Return recorded and linked DP Sale created. Payment and delivered stock cannot be counted again.</p>{amount<0?<p className="validation-error">Short payment {money(-amount)} must be received before conversion.</p>:action('Return & Convert to Sale',()=>{if(window.confirm('Confirm refund has actually been paid to distributor?'))convertMrp()})}</>})()}
        {modal==='mrpRefund'&&(()=>{const m=(db.mrpBills||[]).find(x=>x.id===draft.mrpBillId);if(!m)return null;return <><p>Full MRP Refund: <b>{m.id}</b></p><p>Amount actually received: <b>{money(m.paid)}</b>. All delivered products will be restored to physical stock. Action cannot be repeated.</p>{Number(m.paid)>0&&field('payoutMode','Refund Paid From','text',['Cash','Bank'])}{field('reason','Refund Reason *')}{action('Confirm Full MRP Refund',()=>{if(!window.confirm('Have you actually paid the full refund and received all delivered products?'))return;commit('mrp.refund',{mrpBillId:m.id,payoutMode:draft.payoutMode||'Cash',refundDisbursed:true,reason:draft.reason||''},'MRP bill refunded',close)})}</>})()}
        {modal==='mrpPayment'&&(()=>{const m=(db.mrpBills||[]).find(x=>x.id===draft.mrpBillId);return m?<><h3>{m.id} · Customer Outstanding {money(Math.max(0,m.total-m.paid))}</h3><div className="formgrid">{field('cash','Cash Received','number')}</div>{bankEditor()}{action('Save MRP Payment',collectMrp)}</>:null})()}
        {modal==='mrpInvoice'&&(()=>{const m=(db.mrpBills||[]).find(x=>x.id===draft.mrpBillId);if(!m)return null;const doc={invoice:{...m,deliveryCode:m.deliveryCode},customer:customer(m.customerId),profile:currentProfile,franchiseName:currentFranchise.name,documentType:'CUSTOMER MRP INVOICE',items:m.items.map(x=>({...x,name:product(x.productId).name})),deliveryHistory:db.deliveryHistory.filter(h=>h.invoiceId===m.id||h.originalMrpBillId===m.id),invoicePayments:db.payments.filter(p=>p.invoiceId===m.id||p.originalMrpBillId===m.id),showAdvancePaymentMethod:(db.advanceReceipts||[]).some(r=>r.customerId===m.customerId),printSettings:db.settings?.printing||{},printFormat:invoicePrintFormat||db.settings?.printing?.saleFormat||'A4 Detailed',billingSettings:db.settings?.billing||{}};return <><div className="fixed-invoice"><b>Customer MRP Bill {m.id}</b><p>MRP {money(m.mrpTotal)} − Discount {money(m.discountAmount)} = {money(m.total)} · Paid {money(m.paid)}</p><p>Delivery Code: <strong>{m.deliveryCode}</strong> · {m.status==='Converted'?'DP Sale '+m.convertedInvoiceId:m.status==='Refunded'?'Refunded':'Unconverted'}</p></div><label className="field"><span>Format</span><select value={invoicePrintFormat||db.settings?.printing?.saleFormat||'A4 Detailed'} onChange={e=>setInvoicePrintFormat(e.target.value)}>{['A4 Standard','A4 Detailed','A4 Minimal','Thermal Compact 58mm','Thermal Compact 80mm','Thermal Detailed 80mm'].map(f=><option key={f}>{f}</option>)}</select></label><iframe title="Customer MRP Bill Preview" className="invoice-preview-frame" srcDoc={invoicePrintableDocument(doc)}/>{action('Print / Save as PDF',()=>openInvoicePrint(doc),'outline')}</>})()}
        {modal==='sale'&&<>
        <div className="document-meta"><div><small>Invoice Date & Time</small><b>{draft.editInvoiceId?db.invoices.find(i=>i.id===draft.editInvoiceId)?.date:dateTime()}</b></div><div><small>Invoice No.</small><b>{draft.editInvoiceId||nextNumber('INV-',db.invoices,1,0)}</b></div></div>
        {draft.quotationId&&<p className="hint">Converted from Quotation <b>{draft.quotationId}</b>. New Invoice Number will be used on Save.</p>}
        {draft.editInvoiceId?<div className="fixed-invoice"><strong>{draft.customerName}</strong><p>Mobile: {draft.mobile}</p><small>Invoice correction: product quantities only. Already delivered excess is returned to physical stock.</small></div>:<div className="formgrid"><div className="field full"><span>Customer Name *</span><input placeholder="Type customer name..." autoComplete="off" value={draft.customerName||''} onChange={e=>{setDraft(v=>({...v,customerName:e.target.value,customerId:'',mobile:'',address:'',advancePaymentMode:'New Payment',advanceReceiptId:'',advanceAmount:0}));setCustomerSuggestions(true)}}/>{customerSuggestions&&(draft.customerName||'').trim()&&<div className="customer-suggest">{db.customers.filter(c=>c.name.toLowerCase().includes((draft.customerName||'').toLowerCase())).slice(0,6).map(c=><button key={c.id} onClick={()=>{setDraft(v=>({...v,customerId:c.id,customerName:c.name,mobile:c.mobile,address:c.address||'',distributorId:c.distributorId||''}));setCustomerSuggestions(false)}}>{c.name} · {c.mobile}</button>)}</div>}</div>{field('mobile','Mobile Number *')}{field('address','Address')}{field('distributorId','Distributor ID (optional)')}</div>}
        <div className="inline"><label className="field"><span>Product</span><select id="add-product-select" defaultValue=""><option value="">Select Product</option>{db.products.map(p=><option key={p.id} value={p.id}>{p.name} · {money(p.sale)}</option>)}</select></label><label className="field"><span>Quantity</span><input id="add-product-qty" type="number" min="1" defaultValue="1"/></label><button className="btn outline align-bottom" onClick={()=>addCartProduct(setCart,'add-product-select','add-product-qty')}>+ Add Product</button></div>
        {!draft.editInvoiceId&&eligibleAdvance&&<section className="split-box"><h3>Payment Method</h3><div className="formgrid">{eligibleAdvance&&field('advancePaymentMode','Payment Option','text',['New Payment','Advance Payment','Advance + New Payment'])}</div>
        {eligibleAdvance&&draft.advancePaymentMode!=='New Payment'&&<><div className="dues-highlight">Available Customer Advance: <strong>{money(advanceCustomerId?sum(advanceByCustomer(advanceCustomerId).map(r=>r.available)):0)}</strong></div><div className="formgrid">{field('advanceReceiptId','Select Advance Receipt','text',(advanceCustomerId?advanceByCustomer(advanceCustomerId):[]).filter(r=>r.available>0).map(r=>({value:r.id,label:r.id+' · '+money(r.available)+' available'})))}{field('advanceAmount','Advance to Adjust (₹)','number')}</div><p className="hint">Advance already received; adjustment does not increase Cash/Bank or Total Payment Received again.</p></>}
        </section>}
        {cartLineTable(cart,setCart)}
        {draft.editInvoiceId&&(()=>{
          const orig=db.invoices.find(x=>x.id===draft.editInvoiceId);
          const revised=sum(cart.map(it=>Number(orig?.items.find(x=>x.productId===it.productId)?.price??product(it.productId).sale)*Number(it.qty||0)));
          const paid=Number(orig?.paid||0),due=Math.max(0,revised-paid);
          return <section className="split-box"><h3>Additional Product Payment</h3><div className="total-strip"><div><small>Revised Total</small><b>{money(revised)}</b></div><div><small>Already Paid</small><b>{money(paid)}</b></div><div><small>Now Payable</small><b>{money(due)}</b></div></div><p className="hint">Amount below is auto-filled but is NOT received until Save. You may enter a partial amount or 0.</p>
          <div className="formgrid"><label className="field"><span>Cash Received (editable)</span><input type="number" min="0" step="0.01" value={draft.cash??0} onChange={e=>setDraft(d=>({...d,cash:e.target.value,salePaymentTouched:true}))}/></label></div>
          {bankEditor()}<p className="hint">New Payment: <b>{money(Number(draft.cash||0)+bankTotal())}</b> · Remaining Due after save: <b>{money(Math.max(0,due-Number(draft.cash||0)-bankTotal()))}</b></p></section>;
        })()}
        {!draft.editInvoiceId&&!advanceOnly&&<section className="split-box"><h3>New Cash / Online Payment</h3><div className="formgrid">{field('cash','Cash Amount','number')}</div>{bankEditor()}<p className="hint">Invoice Total: <b>{money(sum(cart.map(x=>product(x.productId).sale*(Number(x.qty)||0))))}</b> · Advance Applied: <b>{money(advAllocatedInSale)}</b> · New Payment: <b>{money(Number(draft.cash||0)+bankTotal())}</b> · Dues: <b>{money(Math.max(0,sum(cart.map(x=>product(x.productId).sale*(Number(x.qty)||0)))-Number(draft.cash||0)-bankTotal()-advAllocatedInSale))}</b></p>{Number(draft.online||0)>0&&draft.utr&&utrOwner(draft.utr)&&<p className="validation-error">UTR Already Used - {utrOwner(draft.utr).label}</p>}</section>}
        {advanceOnly&&<div className="split-box"><b>Advance Only</b><p className="hint">Cash / Online fields are hidden. No new payment will be recorded. Any remaining invoice amount stays as dues.</p></div>}
        <p className="hint">Invoice creation does not deduct physical stock. On edit, delivered quantity corrections restore stock and overpayments are refunded to their original payment modes.</p>{draft.editInvoiceId?action('Save Invoice Changes',editSale):action('Create Sale Invoice',createSale)}</>}
                {modal==='invoice'&&invoice&&(()=>{
          const printable={invoice,customer:customer(invoice.customerId),profile:currentProfile,franchiseName:currentFranchise.name,
            deliveryHistory:db.deliveryHistory.filter(h=>h.invoiceId===invoice.id),pointUsageEvents:(db.pointUsageEvents||[]).filter(e=>e.invoiceId===invoice.id),invoicePayments:invoiceNetReceipts(invoice),showAdvancePaymentMethod:(db.advanceReceipts||[]).some(r=>r.customerId===invoice.customerId),invoiceAdvances:(db.advanceAllocations||[]).filter(a=>a.invoiceId===invoice.id),refundEvent:(db.invoiceRefundHistory||[]).find(x=>x.invoiceId===invoice.id)||null,printSettings:db.settings?.printing||{},printFormat:invoicePrintFormat||db.settings?.printing?.saleFormat||'A4 Detailed',billingSettings:db.settings?.billing||{},
            items:invoice.items.map(x=>{const p=product(x.productId);return {
              productId:x.productId,name:x.name||p.name,qty:x.qty,delivered:x.delivered,price:x.price??p.sale,
              pointType:x.pointType||pointLabel(p),pointValue:x.pointValue??pointValue(p),pointUsedQty:x.pointUsedQty||0,pointUsed:x.pointUsed||invoice.pointUsed,pointId:x.pointId||invoice.pointId,pointPerson:x.pointPerson||invoice.pointPerson,pointUsedAt:x.pointUsedAt||invoice.pointUsedAt,pointUsageId:x.pointUsageId||'',productId:x.productId
            }})};
          return <>
            <label className="field"><span>Printer / Invoice Format (Preview and Print)</span><select value={invoicePrintFormat||db.settings?.printing?.saleFormat||'A4 Detailed'} onChange={e=>setInvoicePrintFormat(e.target.value)}>{['A4 Standard','A4 Detailed','A4 Minimal','Thermal Compact 58mm','Thermal Compact 80mm','Thermal Detailed 80mm'].map(f=><option key={f}>{f}</option>)}</select></label>
            <iframe className="invoice-preview-frame" title="Sales Invoice Preview" srcDoc={invoicePrintableDocument(printable)} />
            {canAction('payment.correct')&&<section className="panel"><h4>Payment History &amp; Corrections</h4>{db.payments.filter(p=>p.invoiceId===invoice.id).map(p=><div className="setting-line" key={p.id}><div><b>{p.type==='dues'?'Dues Collection':'New Sale'} · {p.mode} · {money(p.amount)}</b><small>{p.date} · {p.utr||'No UTR'}</small></div>{action('Correct',()=>open('paymentCorrect',{paymentId:p.id,amount:p.amount,mode:p.mode,utr:p.utr||'',reason:''}),'outline')}</div>)}{db.payments.filter(p=>p.invoiceId===invoice.id).length===0&&<p className="hint">No received payment</p>}</section>}
            <p className="invoice-filename">Save as PDF filename: <strong>{invoicePdfName(printable)}.pdf</strong></p>
            <div className="buttons invoice-actions">{action('Save as PDF / Print Invoice',()=>{if(!openInvoicePrint(printable))notify('Allow pop-ups to print invoice')},'outline')}{action('Share Invoice Link on WhatsApp',()=>openShare(customerInvoiceShare(invoice)),'outline')}</div>
          </>;
        })()}
                {modal === 'ledger' && <><h3>{customer(draft.customerId).name} · {customer(draft.customerId).mobile}</h3><h4>Total Due: {money(sum(db.invoices.filter(i => i.customerId === draft.customerId).map(invoiceDue)))}</h4>{table(['Invoice', 'Total', 'Received', 'Due', 'Pending Product'], db.invoices.filter(i => i.customerId === draft.customerId).map(i => [i.id, money(i.total), money(i.paid), money(invoiceDue(i)), pending(i) + ' pcs']))}<h4>Delivery History</h4>{table(['Date / Time','Product','Qty','Received By'],db.deliveryHistory.filter(x=>db.invoices.some(i=>i.id===x.invoiceId&&i.customerId===draft.customerId)).map(h=>[h.at?new Date(h.at).toLocaleString('en-IN'):h.date,product(h.productId).name,h.qty,h.recipientName||'—']))}<h4>Payment History</h4>{table(['Date', 'Invoice', 'Amount', 'Mode'], db.payments.filter(p => p.customerId === draft.customerId).map(p => [p.date, p.invoiceId, money(p.amount), p.mode]))}</>}
        {modal==='postSaleDelivery'&&invoice&&<>
          <div className="fixed-invoice"><b>Invoice {invoice.id} saved successfully</b><p>Customer: {customer(invoice.customerId).name} · {customer(invoice.customerId).mobile}</p><p>Delivery Code: <strong>{invoice.deliveryCode||'—'}</strong></p><p>Status: <strong>{pending(invoice)>0?'Product Delivery Pending':'Fully Delivered'}</strong></p></div>
          <div className="table-wrap"><table><thead><tr><th>Product</th><th>Invoice Qty</th><th>Already Delivered</th><th>Pending</th></tr></thead><tbody>{invoice.items.map(it=><tr key={it.productId}><td>{product(it.productId).name}</td><td>{it.qty}</td><td>{it.delivered}</td><td>{it.qty-it.delivered}</td></tr>)}</tbody></table></div>
          {draft.deliveryMode!=='now'?<div className="buttons">{action('Deliver Now',()=>setDraft(d=>({...d,deliveryMode:'now'})))}{action('Deliver Later',()=>{close();notify('Invoice saved; all undelivered products remain in Pending Product Delivery')},'outline')}</div>:<>
             <p className="hint">Select only physically handed-over quantities. Receiver name is required before confirmation.</p>
             {!instantDeliveryGrant&&field('deliveryCode','4-digit Delivery Code *')}
             <label className="field delivery-receiver"><span>Received By / Person Name *</span><input value={deliveryRecipient} placeholder="Actual receiver name" onChange={e=>setDeliveryRecipient(e.target.value)}/></label>
             <div className="delivery-lines">{invoice.items.map((it,index)=><div key={it.productId} className="delivery-line"><b>{product(it.productId).name}</b><small>Pending {it.qty-it.delivered} pcs · Available Stock {product(it.productId).stock}</small><input aria-label={'Deliver '+product(it.productId).name} type="number" min="0" max={it.qty-it.delivered} value={deliver[index]??'0'} onChange={e=>setDeliver(v=>({...v,[index]:e.target.value}))}/></div>)}</div>
             <label className="stock-proof-checkbox"><input type="checkbox" checked={!!draft.deliveryProof} onChange={e=>setDraft(d=>({...d,deliveryProof:e.target.checked}))}/> I confirm the entered products were physically handed over to this receiver.</label>
             <div className="buttons">{action('Confirm Delivered Products',confirmDelivery)}{action('Deliver Later',()=>{close();notify('Remaining products stay pending; stock unchanged for pending quantities')},'outline')}</div>
          </>}
          <p className="hint">Closing this popup does not automatically mark products Delivered. Invoice remains saved.</p>
        </>}
        {modal==='stockCheck'&&<>
          <div className="fixed-invoice"><b>Physical Stock Verification</b><p>Started: {draft.startedAt?new Date(draft.startedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'} · By: {account.name}</p><small>Count the actual pieces only. Software quantity and any difference are shown after Submit.</small></div>
          <div className="table-wrap"><table><thead><tr><th>Product</th><th>Physical Qty (pcs) *</th></tr></thead><tbody>{(draft.lines||[]).map(it=><tr key={it.productId}><td>{it.productName}</td><td><input type="number" min="0" step="1" aria-label={'Physical '+it.productName} value={stockCheckQty[it.productId]??''} placeholder="Required (0 allowed)" className="inline-qty" onChange={e=>setStockCheckQty(p=>({...p,[it.productId]:e.target.value}))}/></td></tr>)}</tbody></table></div>
          <p className="hint">Fill Physical Qty for all products. Stock comparison, Short and Extra will be available only in the saved report.</p>
          {action('Submit Stock Check (No Stock Change)',saveStockCheck)}
        </>}
        {modal==='stockCheckView'&&(()=>{const ch=(db.stockChecks||[]).find(x=>x.id===draft.stockCheckId);if(!ch)return <p>Report unavailable</p>;return <><div className="fixed-invoice"><b>{ch.id} · {currentProfile.franchiseName||currentFranchise.name}</b><p>{ch.at?new Date(ch.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):ch.date} · Checked by {ch.checkedBy}</p></div>
          {table(['Product','Software Qty','Physical Qty','Difference','Result'],ch.rows.map(x=>[x.productName,x.softwareQty,x.physicalQty,(x.difference>0?'+':'')+x.difference,x.status]))}
          {totals([['Total Checked',ch.summary.totalChecked],['Matched Products',ch.summary.matched],['Short Products',ch.summary.shortProducts],['Extra Products',ch.summary.extraProducts],['Total Short PCS',ch.summary.totalShortPcs],['Total Extra PCS',ch.summary.totalExtraPcs]])}
          <div className="buttons">{action('Download PDF / Save as PDF',()=>printStockCheck(ch,true))}{action('Print Report',()=>printStockCheck(ch,false),'outline')}</div><p className="hint">In the system print dialog, choose “Save as PDF” for a PDF file. This report does not adjust physical stock.</p></>})()}
        {modal==='delivery'&&invoice&&<>
  <label className="stock-proof-checkbox"><input type="checkbox" checked={!!draft.deliveryProof} onChange={e=>setDraft(d=>({...d,deliveryProof:e.target.checked}))}/> I confirm the products were physically delivered to the named receiver.</label>
  <div className="fixed-invoice"><b>{invoice.id}</b> · {customer(invoice.customerId).name} · {customer(invoice.customerId).mobile}<br/><small>Delivery date and time are recorded automatically on confirmation.</small></div>
  {!invoice.deliveryCode&&canAction('delivery.code.issue')&&action('Issue 4-digit Code for Legacy Invoice',()=>issueLegacyCode(invoice),'outline')}
  <label className="field"><span>4-digit Invoice Delivery Code *</span><input maxLength={4} inputMode="numeric" placeholder="e.g. 0482" value={draft.deliveryCode||''} onChange={e=>setDraft(d=>({...d,deliveryCode:e.target.value.replace(/\D/g,'').slice(0,4)}))}/></label>
  <label className="field delivery-receiver"><span>Received By / Person Name * (for every selected product)</span><input aria-label="Received By / Person Name" type="text" autoComplete="name" value={deliveryRecipient} placeholder="Enter actual receiver name" onChange={e=>setDeliveryRecipient(e.target.value)}/></label>
  <div className="delivery-lines">{invoice.items.map((x,i)=><div className="delivery-line" key={x.productId}><div><b>{product(x.productId).name}</b><small>Delivered {x.delivered} · Pending {x.qty-x.delivered} · Stock {product(x.productId).stock}</small></div>{x.qty>x.delivered?<div className="delivery-line-controls"><label>Deliver Qty<input aria-label={'Deliver '+product(x.productId).name} type="number" min="0" max={x.qty-x.delivered} value={deliver[i]??'0'} onChange={e=>setDeliver(d=>({...d,[i]:e.target.value}))}/></label></div>:<strong>Delivered</strong>}</div>)}</div>
  <div className="buttons">{action('All Remaining',()=>setDeliver(Object.fromEntries(invoice.items.map((x,i)=>[i,String(x.qty-x.delivered)]))),'outline')}{action('Confirm Delivery',confirmDelivery)}</div>
  <p className="hint">One receiver name applies to every product delivered in this operation. The invoice groups those products into one dated statement. Only delivered quantity reduces physical stock.</p>
  </>}
  {modal==='dues'&&<>{invoice?<div className="fixed-invoice"><b>Invoice: {invoice.id}</b><p>{customer(invoice.customerId).name} · {customer(invoice.customerId).mobile}</p><p>Invoice Total: {money(invoice.total)} · Received: {money(invoice.paid)}</p><div className="dues-highlight">TOTAL OUTSTANDING DUES: <strong>{money(invoiceDue(invoice))}</strong></div><small>Invoice selection locked for this receipt.</small></div>:field('invoiceId','Select Invoice','text',db.invoices.filter(i=>invoiceDue(i)>0).map(i=>({value:i.id,label:i.id+' · '+customer(i.customerId).name})))}<p className="hint">Dues Collection Date: {today()}</p><div className="formgrid">{field('cash','Cash Received','number')}</div>{bankEditor()}{action('Receive Dues Payment',receiveDue)}</>}
                {modal==='companyDue'&&(()=>{const o=db.orders.find(x=>x.id===draft.orderId);if(!o)return null;return <><div className="fixed-invoice"><b>Order {o.id}</b><p>{o.companyName}</p><div className="dues-highlight">COMPANY PAYMENT DUE: <strong>{money(companyDue(o))}</strong></div></div><div className="formgrid">{field('amount','Payment Amount (₹)','number')}{field('mode','Pay From','text',['Cash','Bank'])}{draft.mode==='Bank'?field('utr','Bank Payment UTR *'):field('reference','Payment Reference / Receipt')}{draft.mode==='Bank'&&draft.utr&&utrOwner(draft.utr)&&<p className="validation-error">UTR Already Used - {utrOwner(draft.utr).label}</p>}</div>{action('Confirm Company Dues Payment',receiveCompanyDue)}</>})()}
                {modal==='order'&&<><div className="document-meta"><div><small>Order Date</small><b>{today()}</b></div><div><small>Order No.</small><b>{draft.orderId||nextNumber('PO-',db.orders,1)}</b></div></div><div className="formgrid"><div className="field full"><span>Company Name *</span><input autoComplete="off" value={draft.companyName||''} onChange={e=>{setDraft(d=>({...d,companyName:e.target.value}));setCompanyTerm(e.target.value)}} placeholder="Start typing company name"/>
  {companyTerm&&<div className="customer-suggest">{Array.from(new Map(db.orders.map(o=>[String(o.companyName||'').toLowerCase(),o])).values()).filter(o=>String(o.companyName||'').toLowerCase().includes(companyTerm.toLowerCase())).slice(0,6).map(o=><button key={o.id} type="button" onClick={()=>{setDraft(d=>({...d,companyName:o.companyName,companyMobile:o.companyMobile,companyEmail:o.companyEmail,companyAddress:o.companyAddress}));setCompanyTerm('')}}>{o.companyName} · {o.companyMobile}</button>)}</div>}</div>{field('companyMobile','Company Mobile *')}{field('companyEmail','Company Email')}{field('companyAddress','Company Address')}</div>
        <div className="inline"><label className="field"><span>Add Product</span><select id="order-product-select" defaultValue=""><option value="">Select Product</option>{db.products.map(p=><option key={p.id} value={p.id}>{p.name} · {money(p.purchase)}</option>)}</select></label><label className="field"><span>Qty</span><input type="number" id="order-product-qty" defaultValue="1" min="1"/></label><button className="btn outline align-bottom" onClick={()=>addCartProduct(setOrderCart,'order-product-select','order-product-qty')}>+ Add Product</button></div>
        {cartLineTable(orderCart,setOrderCart,'order')}{(()=>{const order=db.orders.find(o=>o.id===draft.orderId),info=orderPaymentSummary(order,orderCart,db.products,db.companyDuesPayments||[]);return <>
        <div className="order-payment-summary"><div>Updated Order Total <strong>{money(info.total)}</strong></div>{draft.orderId&&<><div>Previously Paid (protected) <strong>{money(info.alreadyPaid)}</strong></div><div>Remaining Payment (Due) <strong>{money(info.due)}</strong></div></>}</div>
        <div className="formgrid"><label className="field"><span>{draft.orderId?'Additional Company Payment (auto-filled from remaining due)':'Company Order Payment (auto-fill; partial allowed)'}</span><input type="number" min="0" max={draft.orderId?info.due:info.total} step="0.01" value={draft.orderId?(draft.additionalPayment??''):(draft.payment??'')} onChange={e=>setDraft(d=>({...d,[d.orderId?'additionalPayment':'payment']:e.target.value,paymentTouched:true}))}/></label>{field('mode','Payment From','text',['Cash','Bank'])}{draft.mode==='Bank'&&Number(draft.orderId?draft.additionalPayment:draft.payment)>0&&field('utr','Bank Payment UTR *')}{draft.mode==='Bank'&&draft.utr&&utrOwner(draft.utr)&&<p className="validation-error">UTR Already Used - {utrOwner(draft.utr).label}</p>}</div>
        {draft.orderId&&<><p className="hint">पहले से Paid {money(info.alreadyPaid)} दुबारा Debit नहीं होगा। Additional Payment {money(Number(draft.additionalPayment||0))} ही Cash/Bank से कटेगा और अलग Payment History में Save होगा।</p><div className="order-pay-history"><strong>Payment History</strong><div>Original Order Payment: {money(order?.payment||0)} ({order?.paymentMode||'—'})</div>{(db.companyDuesPayments||[]).filter(p=>p.orderId===draft.orderId).map(p=><div key={p.id}>{p.date} · {p.mode} · {money(p.amount)} {p.source==='order-edit'?'(Edit Order)':''}</div>)}</div></>}
        </>})()}<p className="hint">Order save होने पर Stock बिल्कुल नहीं बढ़ेगा। Receive के बाद Purchase Invoice बनेगा।</p>{action(draft.orderId?'Save Order Changes':'Create Order',createOrder)}</>}
                {modal==='receive'&&<>{!draft.orderId&&field('orderId','Select Pending Order','text',db.orders.filter(o=>!['Cancelled','Deleted'].includes(o.status)&&o.items.some(x=>x.missing>0)).map(o=>({value:o.id,label:o.id+' · '+(o.companyName||'Company')})))}{db.orders.find(o=>o.id===draft.orderId)&&<><div className="fixed-invoice"><b>Order: {draft.orderId}</b><p>{db.orders.find(o=>o.id===draft.orderId)?.companyName||'Company'}</p></div>{field('companyInvoice','Company Invoice Number *')}{field('reason','Leakage Reason')}<div className="table-wrap"><table><thead><tr><th>Product</th><th>Pending Qty</th><th>Good / OK Qty</th><th>Leakage Qty</th></tr></thead><tbody>{db.orders.find(o=>o.id===draft.orderId).items.filter(x=>x.missing>0).map(it=><tr key={it.productId}><td>{product(it.productId).name}</td><td>{it.missing}</td><td><input aria-label={'Good '+product(it.productId).name} className="inline-qty" type="number" min="0" max={it.missing} value={receiveQty[it.productId]?.good??'0'} onChange={e=>setReceiveQty(p=>({...p,[it.productId]:{...p[it.productId],good:e.target.value}}))}/></td><td><input aria-label={'Leakage '+product(it.productId).name} className="inline-qty" type="number" min="0" max={it.missing} value={receiveQty[it.productId]?.leak??'0'} onChange={e=>setReceiveQty(p=>({...p,[it.productId]:{...p[it.productId],leak:e.target.value}}))}/></td></tr>)}</tbody></table></div><p className="hint">Good qty Stock में Add होगी; Leakage केवल Company Claim में Add होगी। Partial Receive पर पहले वाला Purchase Invoice Number ही बना रहेगा।</p>{action('Confirm Product Receive',receiveOrder)}</>}</>}
                {modal==='replace'&&<><div className="fixed-invoice"><b>Company Invoice: {draft.companyInvoice||'—'}</b><p>All pending leakage products for this invoice are listed below.</p></div><div className="table-wrap"><table><thead><tr><th>Product</th><th>Leakage</th><th>Replaced</th><th>Company Due</th><th>Good Replacement Now</th></tr></thead><tbody>{db.leakage.filter(c=>c.status!=='Void'&&c.invoice===draft.companyInvoice&&c.qty>c.replaced).map(c=><tr key={c.id}><td>{product(c.productId).name}</td><td>{c.qty}</td><td>{c.replaced}</td><td>{c.qty-c.replaced}</td><td><input aria-label={'Replacement '+product(c.productId).name} className="inline-qty" min="0" max={c.qty-c.replaced} type="number" value={replacementQty[c.id]??'0'} onChange={e=>setReplacementQty(p=>({...p,[c.id]:e.target.value}))}/></td></tr>)}</tbody></table></div>{action('Receive Good Replacement',replaceLeak)}</>}
                {modal === 'password' && <>{field('oldPassword','Current Password','password')}{field('newPassword','New Password (12+ chars)','password')}{action('Change Password',async()=>{try{await onChangePassword(draft.oldPassword,draft.newPassword)}catch(e){notify(e.message)}})}</>}
        {modal==='manualBalance'&&<>
          <div className="fixed-invoice"><b>{draft.kind}</b><p>Account: {draft.mode} · Current Balance: {money(draft.mode==='Bank'?bank:cash)}</p></div>
          {draft.kind?.startsWith('Adjust')&&field('direction','Adjustment Type','text',['Increase','Decrease'])}
          {field('amount','Amount (₹)','number')}{field('reason','Reason / Source *')}{field('reference','Bank Reference / Remarks (optional)')}
          <div className="fixed-invoice">New Balance (preview): <b>{money((draft.mode==='Bank'?bank:cash)+(draft.kind?.startsWith('Adjust')&&draft.direction==='Decrease'?-1:1)*Number(draft.amount||0))}</b></div>
          <p className="hint">Manual entries update Cash/Bank only. New Sale Payment, Dues Collection and Total Payment Received do not change.</p>
          {action('Confirm Manual Ledger Entry',()=>{
            if(!draft.reason?.trim())return notify('Reason is required');
            if(!(Number(draft.amount)>0))return notify('Enter a positive amount');
            if(!window.confirm('Confirm '+draft.kind+' '+money(draft.amount)+'? This change will be audited.'))return;
            commit('finance.manual',{mode:draft.mode,kind:draft.kind?.startsWith('Add')?'MANUAL_ADD':'MANUAL_ADJUSTMENT',direction:draft.direction||'Increase',amount:Number(draft.amount),reason:draft.reason,reference:draft.reference||''},'Manual balance entry saved; collection cards unchanged',close)
          })}
        </>}
        {modal==='paymentCorrect'&&(()=>{
          const payment=db.payments.find(x=>x.id===draft.paymentId);
          if(!payment)return <p>Payment not found</p>;
          const oldAmount=Number(payment.amount||0);
          const updated=Number(draft.amount||0);
          return <><div className="fixed-invoice"><b>Invoice {payment.invoiceId}</b><p>Original {payment.type==='dues'?'Dues Collection':'New Sale'} Payment: {money(oldAmount)} {payment.mode}</p><p>New Payment: <b>{money(updated)}</b> {draft.mode}</p><small>Amount difference: {money(updated-oldAmount)}. The original payment date is preserved for Dashboard reporting.</small></div>
           {field('amount','Corrected Received Amount (₹)','number')}{field('mode','Corrected Payment Method','text',['Cash','Bank'])}{draft.mode==='Bank'&&field('utr','UTR Number *')}{field('reason','Correction Reason *')}
           <p className="hint">This operation updates invoice paid amount, payment classification and Cash/Bank balances atomically. Old values remain in audit history.</p>
           {action('Confirm Payment Correction',()=>{
             if(!draft.reason?.trim())return notify('Correction reason required');
             if(!window.confirm(`Correct ${payment.invoiceId} payment from ${money(oldAmount)} to ${money(updated)}?`))return;
             commit('payment.correct',{paymentId:payment.id,mode:draft.mode,amount:updated,utr:draft.utr||'',reason:draft.reason},'Payment corrected with audit history',close);
           })}
          </>;
        })()}
        {modal === 'opening' && <>{field('cash','Opening Cash (₹)','number')}{field('bank','Opening Bank (₹)','number')}{action('Save Opening Balances',()=>commit('finance.opening',{cash:draft.cash,bank:draft.bank},'Opening balances recorded',close))}</>}
        {modal === 'transfer' && <><p>Cash: <b>{money(cash)}</b> → Bank: <b>{money(bank)}</b></p>{field('amount', 'Transfer Amount', 'number')}{field('receipt', 'Deposit Receipt / Reference')}{receiptField()}{action('Transfer Cash to Bank', transfer)}</>}
        {modal === 'adjust' && <>{field('stockType','Stock Type','text',[{value:'physical',label:'Physical Stock'},{value:'software',label:'Company Software Stock'}])}{field('productId', 'Product', 'text', db.products.map(p => ({ value: p.id, label: p.name + ' · Current ' + (draft.stockType==='software'?(p.softwareStock??0):p.stock) })))}{field('count', 'Actual Counted Stock', 'number')}{field('reason', 'Adjustment Reason')}{(draft.stockType==='software'?canAction('stock.software.adjust'):canAction('stock.adjust'))&&action('Save Stock Adjustment', adjust)}</>}
        {modal==='refund'&&<>
          {!invoice?<><label className="field"><span>Search Invoice Number / Customer</span><input value={returnSearch} onChange={e=>setReturnSearch(e.target.value)} placeholder="Search an active invoice"/></label>
          <div className="pick-invoice">{db.invoices.filter(i=>isActive(i)&&!hasReturns(i)&&!isPointUsed(i)&&(i.id+customer(i.customerId).name).toLowerCase().includes(returnSearch.toLowerCase())).slice(0,20).map(i=><button key={i.id} className="pick-row" onClick={()=>openInvoiceRefund(i,'Refund')}><b>{i.id}</b><span>{customer(i.customerId).name} · {money(i.total)}</span></button>)}</div></>:<p>Full Invoice Return is available in Sale List.</p>}
          <p className="hint">Partial Return or individual Product/Qty selection is not available. Delivered pieces only will be restored to physical stock.</p>
        </>}
                {modal==='invoiceRefund'&&(()=>{
                    const i=db.invoices.find(x=>x.id===draft.invoiceId);
                    if(!i)return <p>Invoice not found.</p>;
                    const receipts=invoiceNetReceipts(i);
                    const salePaid=sum(receipts.filter(x=>x.type==='sale').map(x=>x.amount));
                    const duesPaid=sum(receipts.filter(x=>x.type==='dues').map(x=>x.amount));
                    const bankPaid=sum(receipts.filter(x=>x.mode==='Bank').map(x=>x.amount));
                    const advancePaid=activeAdvanceForInvoice(db,i.id);
                    const cashPaid=sum(receipts.filter(x=>x.mode==='Cash').map(x=>x.amount));
                    const setGoods=(pid,key,value)=>setRefundGoods(prev=>({...prev,[pid]:{...prev[pid],[key]:value}}));
                    return <>
                      <div className="fixed-invoice"><b>Invoice {i.id} — {customer(i.customerId).name}</b><p>{draft.mode==='Refund'?'Full Refund':draft.mode} · Existing paid amount {money(salePaid+duesPaid)}</p><small>Changing this status is permanent. No duplicate refund or stock credit is allowed.</small></div>
                      <div className="total-strip"><div><small>Reverse New Sale Payment</small><b>{money(salePaid)}</b></div><div><small>Reverse Dues Collection</small><b>{money(duesPaid)}</b></div><div><small>Total Received Reversal</small><b>{money(salePaid+duesPaid)}</b></div></div>
                      <div className="total-strip"><div><small>Original Cash Receipts</small><b>{money(cashPaid)}</b></div><div><small>Original Bank Receipts</small><b>{money(bankPaid)}</b></div><div><small>Outstanding Due Cleared</small><b>{money(invoiceDue(i))}</b></div></div>
                      <p className="dues-highlight">Advance used on this Invoice: <strong>{money(advancePaid)}</strong></p>{advancePaid>0&&field('advanceDisposition','Advance Allocation','text',[{label:'Refund Advance to Customer',value:'Payout'},{label:'Release Back to Advance Balance (No Cash Payout)',value:'Release'}])}{field('payoutMode','Refund Via','text',['Cash','Bank'])}<p className="hint">Cash/Bank payout is based on the selected Refund Via, not original collection mode. Release back to advance creates no cash payout for that portion.</p>                      <h3>Full Invoice Return — all delivered pieces will be restored</h3>
                      <div className="table-wrap"><table><thead><tr><th>Product</th><th>Invoice Qty</th><th>Delivered / Stock Return</th><th>Pending Closed</th></tr></thead><tbody>{i.items.map(it=><tr key={it.productId}><td>{product(it.productId).name}</td><td>{it.qty}</td><td>{it.delivered}</td><td>{it.qty-it.delivered}</td></tr>)}</tbody></table></div>
                      <p className="hint">Full Invoice only. Delivered quantity is credited to physical stock once. Undelivered items never increase stock.</p>
                      {field('reason','Reason for Full Return *')}
                      {salePaid+duesPaid+(draft.advanceDisposition==='Release'?0:advancePaid)>0&&<label className="point-check"><input type="checkbox" checked={!!draft.refundDisbursed} onChange={e=>setDraft(d=>({...d,refundDisbursed:e.target.checked}))}/> I confirm the actual refund has been paid using the selected Cash/Bank method.</label>}
                      {action('Confirm Full Invoice Return',completeInvoiceRefund)}
                    </>;
                })()}
                {modal==='points'&&invoice&&<>
   <div className="fixed-invoice"><b>Invoice: {invoice.id}</b><p>{customer(invoice.customerId).name}</p><small>Invoice locked. Choose only products whose points are still unused.</small></div>
   {field('personName','Person Using Points *')}{field('pointId','Distributor ID *')}
   <label className="point-check"><input type="checkbox" checked={invoice.items.filter(it=>pointEligible(invoice,it)&&!it.pointUsed).length>0&&invoice.items.filter(it=>pointEligible(invoice,it)&&!it.pointUsed).every(it=>Number(pointSelection[it.productId])===Math.min(it.qty-Number(it.pointUsedQty||0),Number(product(it.productId).softwareStock||0)))} onChange={e=>setPointSelection(Object.fromEntries(invoice.items.filter(it=>pointEligible(invoice,it)&&!it.pointUsed&&Number(it.qty)>Number(it.pointUsedQty||0)).map(it=>[it.productId,e.target.checked?Math.min(it.qty-Number(it.pointUsedQty||0),Number(product(it.productId).softwareStock||0)):0])))} /> All Select (remaining Qty)</label>
   <div className="table-wrap"><table><thead><tr><th>Product</th><th>Pending Qty</th><th>Company Software Stock</th><th>Use Qty</th><th>Use Amount</th><th>Use Points</th></tr></thead><tbody>{invoice.items.filter(it=>pointEligible(invoice,it)&&!it.pointUsed&&Number(it.qty)>Number(it.pointUsedQty||0)).map(it=>{
     const left=Math.max(0,it.qty-Number(it.pointUsedQty||0)),selected=Number(pointSelection[it.productId]||0);
     return <tr key={it.productId}><td>{product(it.productId).name}</td><td>{left}</td><td>{Number(product(it.productId).softwareStock||0)}</td><td><input type="number" min="0" max={Math.min(left,Number(product(it.productId).softwareStock||0))} step="1" disabled={!left} value={pointSelection[it.productId]??0} style={{width:80}} onChange={e=>setPointSelection(v=>({...v,[it.productId]:e.target.value}))}/></td><td>{money(it.price*selected)}</td><td>{it.pointType}: {it.pointValue*selected}</td></tr>;
   })}</tbody></table></div>
   <div className="unused-point-bold-totals"><strong>Total Amount (Unused Point Products): {money(pointSummary(invoice).amount)}</strong><strong>Remaining Points To Use: {pointSummary(invoice).points} Points</strong></div>
   <div className="selected-point-amount">SELECTED PRODUCTS AMOUNT: <strong>{money(sum(invoice.items.map(it=>it.price*Number(pointSelection[it.productId]||0))))}</strong></div>
   <div className="selected-point-amount">SELECTED PRODUCT POINTS: <strong>{sum(invoice.items.map(it=>Number(it.pointValue||0)*Number(pointSelection[it.productId]||0)))} Points</strong></div>
   {action('Mark Selected Product Points Used',pointUsed)}
   </>}
                
                {modal==='recoveryEmail'&&<>{field('email','My Recovery Email','email')}{field('password','Confirm Current Login Password','password')}{action('Save Recovery Email',async()=>{try{await onSaveRecoveryEmail(draft.email,draft.password);notify('Recovery email saved. Sign in again to refresh account details.');close()}catch(e){notify(e.message)}})}</>}
                {modal==='expenseAdd'&&<>{field('name','Name')}{field('reason','Reason')}{field('amount','Amount (₹)','number')}{field('mode','Paid From','text',['Cash','Bank'])}{action('Save Expense',()=>commit('expense.add',{name:draft.name,reason:draft.reason,amount:draft.amount,mode:draft.mode,requestId:draft.requestId},'Expense saved',close))}</>}
                {modal==='expenseReturn'&&(()=>{const e=expenses.find(x=>x.id===draft.expenseId);if(!e)return null;const remaining=Math.max(0,Number(e.amount||0)-Number(e.returnAmount||0));return <><p>Expense <b>{e.id}</b> · Remaining returnable: <b>{money(remaining)}</b></p>{field('returnType','Return Amount','text',[{value:'All',label:'All Amount'},{value:'Manual',label:'Manual Amount'}])}{(draft.returnType||'All')==='Manual'&&field('amount','Manual Return Amount (₹)','number')}{field('mode','Return To','text',['Cash','Bank'])}{action('Confirm Expense Return',()=>commit('expense.return',{expenseId:e.id,mode:draft.mode,returnType:draft.returnType||'All',amount:(draft.returnType||'All')==='Manual'?draft.amount:remaining,requestId:draft.requestId},'Expense returned',close))}</>})()}
                {modal === 'closing' && <><p>System Expected Cash: <b>{money(cash)}</b></p>{field('actual', 'Actual Counted Cash', 'number')}{field('reason', 'Difference Reason (if any)')}{action('Save Daily Closing', closeCash)}</>}
        {modal === 'staff' && <>{field('name','Staff Name')}{field('mobile','Staff Login Mobile (10 digits)','tel')}{field('password','Initial Password (12+ characters)','password')}{field('role','Staff Role','text',['manager','cashier'])}<StaffPermissionEditor selected={staffGrants} onChange={setStaffGrants}/>{action('Create Staff Login',()=>commit('staff.create',{name:draft.name,mobile:draft.mobile,password:draft.password,role:draft.role,permissions:staffGrants},'Staff Login created',close))}</>}
        {modal === 'staffMobile' && <><p>Staff: <b>{draft.staffName}</b></p>{field('mobile','Indian Mobile Number (10 digits)','tel')}{action('Save Mobile Number',()=>commit('staff.mobile',{staffId:draft.staffId,mobile:draft.mobile},'Staff login mobile updated; old sessions revoked',close))}</>}
        {modal === 'staffPermissions' && <><p>Staff: <b>{draft.staffName}</b>. Save only the options this employee should access.</p><StaffPermissionEditor selected={staffGrants} onChange={setStaffGrants}/>{action('Save Staff Permissions',()=>commit('staff.permissions',{staffId:draft.staffId,permissions:staffGrants},'Staff access updated; employee must sign in again to refresh permissions',close))}</>}
        {modal === 'whatsapp' && <><p className="hint">Preview only — no message is actually sent.</p><div className="message-preview">Hello {customer(invoice?.customerId).name}, your invoice {invoice?.id} is ready. Total {money(invoice?.total)}, received {money(invoice?.paid)}, due {money(invoice ? invoiceDue(invoice) : 0)}. Thank you!</div>{action('Copy Message', () => { navigator.clipboard?.writeText(`Hello ${customer(invoice?.customerId).name}, invoice ${invoice?.id}, total ${money(invoice?.total)}, due ${money(invoice ? invoiceDue(invoice) : 0)}.`); notify('Message copied'); }, 'outline')}</>}{modal === 'profile' && <><div className="formgrid">{field('franchiseName', 'Franchise Name *')}{field('ownerName','Owner / Contact Person')}{field('mobile', 'Mobile Number')}{field('address', 'Address')}{field('gst', 'GST Number')}{field('email', 'Email / Gmail', 'email')}<label className="field full"><span>Franchise Logo</span><input type="file" accept="image/*" onChange={e => uploadAttachment(e.target.files?.[0],'logo')}/></label>{draft.logo && <img src={draft.logo} alt="Logo preview" className="profile-logo"/>}<label className="field full"><span>Authorised Signature (PNG/JPG/WEBP, max 3 MB)</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>uploadAttachment(e.target.files?.[0],'signature')}/></label>{draft.signature&&<div className="field full"><img src={draft.signature} alt="Authorised signature preview" className="signature-preview"/>{action('Remove Signature',()=>setDraft(d=>({...d,signature:''})),'ghost')}</div>}</div>{action('Save Profile', saveProfile)}</>}        {modal==='quotation'&&<><div className="document-meta"><div><small>Quotation Date</small><b>{today()}</b></div><div><small>Quotation No.</small><b>{draft.quotationId||nextNumber('QT-',db.quotations||[],4)}</b></div></div><div className="formgrid"><div className="field full"><span>Customer Name *</span><input value={draft.customerName||''} placeholder="Start typing..." onChange={e=>{setDraft(p=>({...p,customerName:e.target.value,mobile:'',address:''}));setQuotationTerm(e.target.value)}}/>{quotationTerm&&<div className="customer-suggest">{db.customers.filter(c=>c.name.toLowerCase().includes(quotationTerm.toLowerCase())).slice(0,5).map(c=><button key={c.id} onClick={()=>{setDraft(p=>({...p,customerName:c.name,mobile:c.mobile,address:c.address||'',distributorId:c.distributorId||''}));setQuotationTerm('')}}>{c.name} · {c.mobile}</button>)}</div>}</div>{field('mobile','Mobile No *')}{field('address','Address')}{field('distributorId','Distributor ID')}</div><div className="inline"><label className="field"><span>Product</span><select id="quote-product-select" defaultValue=""><option value="">Select Product</option>{db.products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label className="field"><span>Qty</span><input id="quote-product-qty" type="number" min="1" defaultValue="1"/></label><button className="btn outline align-bottom" onClick={()=>addCartProduct(setQuoteCart,'quote-product-select','quote-product-qty')}>+ Add</button></div>{cartLineTable(quoteCart,setQuoteCart)}<p className="hint">Quotation का कोई Stock या Payment Effect नहीं है। Convert to Sale से नया Running Invoice Number मिलेगा।</p>{action(draft.quotationId?'Save Quotation Changes':'Create Quotation',createQuotation)}</>}
        {modal==='orderInvoice'&&(()=>{const o=db.orders.find(o=>o.id===draft.orderId);if(!o)return null;return <div className="invoice-paper"><div className="document-meta"><div><small>Order Date</small><b>{o.date}</b></div><div><small>Order No.</small><b>{o.id}</b></div></div><h2>Company Purchase Order</h2><p><b>{o.companyName||'Company'}</b> · {o.companyMobile||'—'} · {o.companyEmail||'—'}</p><p>{o.companyAddress||'—'}</p>{table(['Product','Ordered','Price','Total','Good Received','Leakage','Pending'],o.items.map(x=>[product(x.productId).name,x.ordered,money(x.price??product(x.productId).purchase),money(x.ordered*(x.price??product(x.productId).purchase)),x.good,x.leakage,x.missing]))}<h3>Total Order Value: {money(o.orderTotal??sum(o.items.map(x=>x.ordered*(x.price??product(x.productId).purchase))))}</h3><p>Paid: {money(o.payment)} · Status: {o.status} · Company Invoice: {o.companyInvoice||'Not received yet'}</p></div>})()}{modal==='purchaseInvoice'&&(()=>{const pu=(db.purchases||[]).find(x=>x.id===draft.purchaseId);if(!pu)return null;const o=db.orders.find(x=>x.id===pu.orderId)||{};return <div className="invoice-paper"><div className="document-meta"><div><small>Receipt Date</small><b>{pu.date}</b></div><div><small>Purchase Invoice No.</small><b>{pu.id}</b></div></div><h2>Purchase Receipt Invoice</h2><p>Order: {pu.orderId} · Company: {o.companyName||'Company'}</p><p>Company Invoice: <b>{pu.companyInvoice}</b></p>{table(['Product','Good Qty','Leakage Qty','Purchase Price','Stock Added Value'],pu.items.map(x=>[product(x.productId).name,x.good,x.leakage,money(x.price??product(x.productId).purchase),money(x.good*(x.price??product(x.productId).purchase))]))}{totals([['Total Qty',sum((o.items||pu.items).map(x=>x.ordered??x.good+x.leakage))],['Good Pieces',sum(pu.items.map(x=>x.good))],['Leakage Qty',sum(pu.items.map(x=>x.leakage))],['Pending Qty',sum((o.items||[]).map(x=>x.missing))],['Good Stock Value',money(sum(pu.items.map(x=>x.good*(x.price??product(x.productId).purchase))))]])}</div>})()}

{modal==='purchaseEdit'&&(()=>{const pu=db.purchases.find(p=>p.id===draft.purchaseId),o=db.orders.find(o=>o.id===pu?.orderId);if(!o)return null;return <><div className="fixed-invoice">Purchase Invoice: <b>{pu.id}</b> · Order: {o.id}</div>{field('companyInvoice','Company Invoice Number')}<div className="table-wrap"><table><thead><tr><th>Product</th><th>Ordered</th><th>Good Qty</th><th>Leakage Qty</th><th>Pending (Calculated)</th></tr></thead><tbody>{o.items.map(it=>{const good=Number(receiveQty[it.productId]?.good??it.good),leak=Number(receiveQty[it.productId]?.leak??it.leakage);return <tr key={it.productId}><td>{product(it.productId).name}</td><td>{it.ordered}</td><td><input className="inline-qty" type="number" min="0" value={receiveQty[it.productId]?.good??it.good} onChange={e=>setReceiveQty(p=>({...p,[it.productId]:{...p[it.productId],good:e.target.value}}))}/></td><td><input className="inline-qty" type="number" min="0" value={receiveQty[it.productId]?.leak??it.leakage} onChange={e=>setReceiveQty(p=>({...p,[it.productId]:{...p[it.productId],leak:e.target.value}}))}/></td><td>{it.ordered-good-leak}</td></tr>})}</tbody></table></div><p className="hint">Edit changes physical stock only by the corrected Good Qty difference. Already delivered quantities cannot be reversed.</p>{action('Save Purchase Correction',updatePurchase)}</>})()}
{modal==='returnDetails'&&(()=>{const i=db.invoices.find(x=>x.id===draft.invoiceId);if(!i)return null;return <><div className="fixed-invoice"><b>Return for {i.id}</b><p>Customer: {customer(i.customerId).name}</p></div>{table(['Date','Product','Returned Qty','Condition','Refund','Mode'],db.returns.filter(r=>r.invoiceId===i.id).map(r=>[r.date,product(r.productId).name,r.qty,r.condition,money(r.amount),r.mode]))}{totals([['Remaining Due',money(invoiceDue(i))],['Total Returned',sum(db.returns.filter(r=>r.invoiceId===i.id).map(r=>r.qty))]])}</>})()}


                </div></div></div>}</div>;
}

