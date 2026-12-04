/** Authoritative tenant-scoped business commands. No trust is placed in browser totals,
 * stock balances, invoice numbers, dates, customer IDs, permissions or payment balances.
 * Money is validated in integer paise internally (the legacy UI displays rupees).
 */
import {normalizeStaffGrants} from './permissions.js';
export class BusinessError extends Error { constructor(message, status=400){super(message);this.status=status;} }
const bad=(message,status)=>{throw new BusinessError(message,status)};
const str=(x,max=200,required=true)=>{if(typeof x!=='string'||x.length>max||(required&&!x.trim()))bad('Invalid text field');return x.trim()};
const num=(x,max=1e10)=>{const n=Number(x);if(!Number.isFinite(n)||n<0||n>max)bad('Invalid numeric value');return n};
const whole=(x,max=1000000)=>{const n=num(x,max);if(!Number.isSafeInteger(n))bad('Quantity must be a whole number');return n};
const money=(x)=>{const n=num(x,100000000);const cents=Math.round(n*100);if(Math.abs(n*100-cents)>0.00001||!Number.isSafeInteger(cents))bad('Amount must have at most two decimal places');return cents};
const rs=(cents)=>cents/100;
const plus=(values)=>values.reduce((a,v)=>a+v,0);
const uid=(prefix)=>`${prefix}-${crypto.randomUUID()}`;
const dateIST=(at)=>new Date(at).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
const nowIST=(at)=>new Date(at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour12:true});
const serial=(prefix,items,start=0,digits=1)=>prefix+String(Math.max(start,...items.map(x=>Number(String(x.id||'').replace(/\D/g,''))||0))+1).padStart(digits,'0');
const find=(rows,id,entity)=>rows.find(x=>x.id===id)||bad(`${entity} not found`,404);
const product=(s,id)=>find(s.products,id,'Product');
const invoice=(s,id)=>find(s.invoices,id,'Invoice');
const inactive=i=>['Cancelled','Deleted','Refunded'].includes(i.status);
const returned=(s,i)=>s.returns.some(r=>r.invoiceId===i.id);
const hasUsedPoints=i=>!!i.pointUsed||i.items.some(it=>it.pointUsed||Number(it.pointUsedQty||0)>0);
const eligiblePoint=it=>['SP','BV','PV'].includes(it.pointType)&&Number(it.pointValue)>0;
const pointLeft=(i,it)=>i.pointUsed||it.pointUsed?0:Math.max(0,Number(it.qty||0)-Number(it.pointUsedQty||0));
const softwareQty=p=>whole(p.softwareStock??0);
function changeSoftware(p,delta){
 const next=softwareQty(p)+delta;
 if(next<0)bad(`Insufficient Company Software Stock for ${p.name} (available ${softwareQty(p)})`,409);
 p.softwareStock=whole(next);p.softwareStockInitialized=true;
}
const newDeliveryCode=()=>String(crypto.getRandomValues(new Uint32Array(1))[0]%10000).padStart(4,'0');
const validDeliveryCode=x=>typeof x==='string'&&/^\d{4}$/.test(x);
function grantInitialDelivery(i,actor,at){
 const token=crypto.randomUUID();i.initialDeliveryGrant={token,actorId:actor.id,expiresAt:at+5*60000};return token;
}
const safeActive=i=>{if(inactive(i))bad('Invoice is cancelled or deleted',409);};
const returnedUnits=(s,i,pid)=>plus(s.returns.filter(r=>r.invoiceId===i.id&&r.productId===pid).map(r=>r.qty));
const companyPaid=(s,orderId)=>plus((s.companyDuesPayments||[]).filter(p=>p.orderId===orderId).map(p=>money(p.amount)));
const orderOutstanding=(s,o)=>Math.max(0,money(o.orderTotal||0)-money(o.payment||0)-companyPaid(s,o.id));
const replacementQty=(s,o,pid)=>plus(s.leakage.filter(c=>c.orderId===o.id&&c.productId===pid&&c.status!=='Void').map(c=>c.replaced||0));
const normalizeUTR=x=>String(x||'').trim().toUpperCase();
export function utrEntries(s){
 const rows=[];
 const push=(utr,kind,ref,recordId)=>{const key=normalizeUTR(utr);if(key)rows.push({key,kind,ref,recordId});};
 for(const p of s.payments||[])if(p.mode==='Bank')push(p.utr,'Invoice',p.invoiceId,p.id);
 for(const r of s.advanceReceipts||[])if(r.mode==='Bank')push(r.utr||r.reference,'Advance Receipt',r.id,r.id);
 for(const o of s.orders||[])if(o.paymentMode==='Bank'&&Number(o.payment||0)>0)push(o.utr,'Purchase Order',o.id,o.id);
 for(const p of s.companyDuesPayments||[])if(p.mode==='Bank')push(p.utr||p.reference,'Company Dues Receipt',p.id,p.id);
 // Reserve historical UTRs even after a payment correction, so they cannot be reused.
 for(const c of s.paymentCorrections||[])push(c.oldUtr,'Invoice',c.invoiceId,c.id+':old');
 return rows;
}
function bankUTR(s,value,exceptRecordId=''){
 const key=normalizeUTR(value);
 if(!/^[A-Z0-9_\-/.]{5,90}$/.test(key))bad('Bank payment requires a valid UTR / Transaction Reference (5-90 characters)');
 const used=utrEntries(s).find(x=>x.key===key&&x.recordId!==exceptRecordId);
 if(used)bad(`UTR Already Used - ${used.kind} ${used.ref}`,409);
 return key;
}

// ADVANCE_LEDGER_V1 — advance cash movements are receipts/returns; allocation never moves cash.
const advanceAllocActive=a=>Math.max(0,money(a.amount)-money(a.released||0)-money(a.refunded||0));
const advanceRemaining=(s,receiptId)=>{
 const r=find(s.advanceReceipts||[],receiptId,'Advance receipt');
 return money(r.amount)-plus((s.advanceReturns||[]).filter(x=>x.receiptId===receiptId).map(x=>money(x.amount)))
 -plus((s.advanceAllocations||[]).filter(x=>x.receiptId===receiptId).map(advanceAllocActive));
};
const invoiceAdvance=(s,invoiceId)=>plus((s.advanceAllocations||[]).filter(x=>x.invoiceId===invoiceId).map(advanceAllocActive));
const advanceFromInvoice=(s,i,cents,behavior,date,actor,refundId='')=>{
 let left=cents; const records=[];
 for(const a of (s.advanceAllocations||[]).filter(x=>x.invoiceId===i.id)){
  const available=advanceAllocActive(a),v=Math.min(left,available);if(!v)continue;
  if(behavior==='Release')a.released=rs(money(a.released||0)+v);
  else{
   a.refunded=rs(money(a.refunded||0)+v);
   s.advanceReturns.unshift({id:uid('AVR'),receiptId:a.receiptId,invoiceId:i.id,amount:rs(v),date,mode:'Invoice refund allocation',kind:'INVOICE_REFUND',refundId,by:actor.name});
  }
  records.push({receiptId:a.receiptId,allocationId:a.id,amount:rs(v),behavior});left-=v;if(!left)break;
 }
 if(left)bad('Advance allocation insufficient',409);
 return records;
};
export const availableAdvance=(s,receiptId)=>rs(advanceRemaining(s,receiptId));
export const totalAdvanceForCustomer=(s,customerId)=>rs(plus((s.advanceReceipts||[]).filter(r=>r.customerId===customerId).map(r=>advanceRemaining(s,r.id))));
export function reportSnapshot(s,from='',to=''){
 const inRange=d=>(!from||d>=from)&&(!to||d<=to),active=i=>!inactive(i),sumBy=(rows,key='amount')=>plus(rows.filter(x=>inRange(x.date)).map(x=>money(x[key]||0)));
 const sale=rs(sumBy((s.payments||[]).filter(x=>x.type==='sale'))-sumBy((s.paymentReversals||[]).filter(x=>x.type==='sale')));
 const dues=rs(sumBy((s.payments||[]).filter(x=>x.type==='dues'))-sumBy((s.paymentReversals||[]).filter(x=>x.type==='dues')));
 const advance=rs(sumBy(s.advanceReceipts||[])-sumBy(s.advanceReturns||[]));
 return {totalSale:rs(plus((s.invoices||[]).filter(i=>active(i)&&inRange(i.date)).map(i=>money(i.total)))),newSalePayment:sale,duesCollectionPayment:dues,advancePaymentReceived:advance,totalPaymentReceived:Math.round((sale+dues+advance)*100)/100,customerDues:rs(plus((s.invoices||[]).filter(i=>active(i)&&inRange(i.date)).map(i=>Math.max(0,money(i.total)-money(i.paid))))),pendingDelivery:plus((s.invoices||[]).filter(i=>active(i)&&inRange(i.date)).flatMap(i=>i.items.map(x=>Math.max(0,x.qty-x.delivered))))};
}
// Financial reversals retain original receipts for auditing and deduct funds from the originating account.
function reverseInvoicePayments(s,i,cents,date,reason,payoutId=''){
 if(cents<=0)return [];
 s.paymentReversals??=[];
 const original=s.payments.filter(p=>p.invoiceId===i.id);
 let remaining=cents;
 const allocations=[];
 for(const p of original){
  const unreversed=money(p.amount)-plus(s.paymentReversals.filter(x=>x.paymentId===p.id).map(x=>money(x.amount)));
  const amount=Math.min(Math.max(0,unreversed),remaining);
  if(amount){allocations.push({payment:p,amount});remaining-=amount;}
  if(!remaining)break;
 }
 if(remaining)bad('Cannot reverse more than received payments',409);
 const cash=plus(allocations.filter(x=>x.payment.mode==='Cash').map(x=>x.amount));
 const bank=plus(allocations.filter(x=>x.payment.mode==='Bank').map(x=>x.amount));
 if(!payoutId){if(cash)requireFunds(s,'Cash',cash);if(bank)requireFunds(s,'Bank',bank);}
 for(const {payment:p,amount} of allocations){
  s.paymentReversals.unshift({id:uid('REV'),invoiceId:i.id,paymentId:p.id,mode:p.mode,type:p.type,amount:rs(amount),date,at:new Date().toISOString(),originalDate:p.date,reason,originalUtr:p.utr||'',payoutId});
 }
 return allocations.map(({payment:p,amount})=>({paymentId:p.id,source:p.type,method:p.mode,amount:rs(amount),receivedDate:p.date}));
}
function checkPurchaseMutable(s,o){
 if(['Cancelled','Deleted'].includes(o.status))bad('Purchase order is void',409);
 // Replacement claims remain auditable; reversals check actual available physical stock.
}
function reviseReceivedLines(s,o,updates){
 checkPurchaseMutable(s,o);
 if(!Array.isArray(updates)||updates.length!==o.items.length)bad('Provide all purchase items');
 const proposed=o.items.map(it=>{
  const x=updates.find(x=>x.productId===it.productId);
  if(!x)bad('Missing purchase item');
  const good=whole(x.good),leakage=whole(x.leakage),replaced=replacementQty(s,o,it.productId);
  if(good+leakage>it.ordered)bad('Received quantity exceeds original order');
  const retainedReplacement=Math.min(leakage,replaced);
  const stockDelta=good-it.good+retainedReplacement-replaced;
  return {it,good,leakage,replaced,retainedReplacement,stockDelta};
 });
 for(const {it,stockDelta} of proposed){if(stockDelta<0&&product(s,it.productId).stock < -stockDelta)bad('Cannot reverse received stock already delivered. Correct deliveries first.',409)}
 for(const {it,good,leakage,retainedReplacement,stockDelta} of proposed){
  product(s,it.productId).stock+=stockDelta;
  it.good=good;it.leakage=leakage;it.missing=it.ordered-good-leakage;
  const claims=s.leakage.filter(c=>c.orderId===o.id&&c.productId===it.productId&&c.status!=='Void');
  for(const c of claims)c.status='Void'; // Preserve original correction history.
  if(leakage)s.leakage.unshift({id:uid('LKG'),orderId:o.id,invoice:o.companyInvoice,productId:it.productId,qty:leakage,replaced:retainedReplacement,reason:'Corrected purchase leakage',status:retainedReplacement===leakage?'Resolved':retainedReplacement?'Partial':'Pending'});
 }
 o.status=o.items.every(it=>it.missing===0)?'Received':o.items.some(it=>it.good+it.leakage>0)?'Partial':'Ordered';
}
function refreshPurchase(s,o){
 const pu=(s.purchases||[]).find(p=>p.orderId===o.id&&!['Cancelled','Deleted'].includes(p.status));
 if(!pu)return;
 pu.items=o.items.filter(it=>it.good+it.leakage>0).map(it=>({productId:it.productId,ordered:it.ordered,good:it.good,leakage:it.leakage,missing:it.missing,price:it.price}));
 pu.totalQty=plus(o.items.map(it=>it.ordered));
 pu.goodQty=plus(o.items.map(it=>it.good));pu.leakageQty=plus(o.items.map(it=>it.leakage));pu.pendingQty=plus(o.items.map(it=>it.missing));
 pu.status=o.status;
}

// Full-invoice refund, cancel and delete are server-side operations on a cloned workspace.
// The Worker writes the changed sections, revision guard, operation ID and audit in one D1 batch.
function refundEntireInvoice(s,i,payload,actor,at,date,kind){
 safeActive(i);
 if(hasUsedPoints(i))bad('Is invoice number ka point use ho chuka hai.',409);
 if(returned(s,i))bad('Invoice already has partial returns; reconcile those entries first',409);
 if((s.invoiceRefundHistory||[]).some(x=>x.invoiceId===i.id))bad('Invoice already refunded',409);
 const real=plus(s.payments.filter(x=>x.invoiceId===i.id).map(x=>money(x.amount)))
 -plus((s.paymentReversals||[]).filter(x=>x.invoiceId===i.id).map(x=>money(x.amount)));
 const adv=invoiceAdvance(s,i.id);
 if(real+adv!==money(i.paid))bad('Payment and advance allocation mismatch; reconcile before refund',409);
 const disposition=payload.advanceDisposition||'Payout';if(!['Payout','Release'].includes(disposition))bad('Choose advance payout or release');
 const payout=real+(disposition==='Payout'?adv:0),mode=payload.payoutMode;
 if(payout>0){if(!['Cash','Bank'].includes(mode))bad('Select Refund Via Cash or Bank');if(payload.refundDisbursed!==true)bad('Confirm customer refund has actually been paid',409);requireFunds(s,mode,payout);}
 // Mandatory full return: exactly the quantity previously delivered is returned to stock.
 // Undelivered goods never affected physical stock and must not be credited.
 const restored=i.items.filter(line=>line.delivered>0).map(line=>({productId:line.productId,good:line.delivered,damaged:0,delivered:line.delivered}));
 const refundId=uid('IRF');
 const allocations=reverseInvoicePayments(s,i,real,date,`Invoice ${kind} refund`,refundId);
 const advanceChanges=adv?advanceFromInvoice(s,i,adv,disposition==='Release'?'Release':'Payout',date,actor,refundId):[];
 if(payout)s.refundPayouts.unshift({id:uid('RFP'),refundId,invoiceId:i.id,date,at:new Date(at).toISOString(),mode,amount:rs(payout),by:actor.name,reason:str(payload.reason,500)});
 for(const x of restored)if(x.good)product(s,x.productId).stock+=x.good;
 const methods={Cash:mode==='Cash'?rs(payout):0,Bank:mode==='Bank'?rs(payout):0};
 const event={id:refundId,invoiceId:i.id,date,at:new Date(at).toISOString(),kind,
 amount:rs(payout),accountingAmount:rs(real+(disposition==='Payout'?adv:0)),advanceReleased:rs(disposition==='Release'?adv:0),
 saleAmount:rs(plus(allocations.filter(x=>x.source==='sale').map(x=>money(x.amount)))),
 duesAmount:rs(plus(allocations.filter(x=>x.source==='dues').map(x=>money(x.amount)))),
 advanceAmount:rs(disposition==='Payout'?adv:0),methodTotals:methods,allocations,advanceChanges,returnedGoods:restored,
 reason:str(payload.reason,500),performedBy:actor.name,actorId:actor.id};
 s.invoiceRefundHistory??=[];s.invoiceRefundHistory.unshift(event);
 i.status=kind;i.voidedAt=event.at;i.voidReason=event.reason;i.refundEventId=event.id;i.paid=0;i.advanceApplied=0;
 return event;
}

const asItems=(s,rows,key='qty')=>{if(!Array.isArray(rows)||!rows.length||rows.length>70)bad('Choose 1–70 products');const known=new Set();return rows.map(row=>{const p=product(s,row.productId);if(known.has(p.id))bad('Duplicate product line');known.add(p.id);return {productId:p.id,qty:whole(row[key],100000)}}).map(x=>{if(x.qty<=0)bad('Quantity must be positive');return x})};
// Expense amounts are derived from the expense ledger exactly once, in paise.
const expenseNet=(s,mode)=>plus((s.expenses||[]).map(e=>
 -(e.mode===mode?money(e.amount||0):0)+(e.returns?.length
 ?plus(e.returns.filter(r=>r.mode===mode).map(r=>money(r.amount||0)))
 :(e.returnMode===mode?money(e.returnAmount||0):0))));
const cashBalance=s=>expenseNet(s,'Cash')+-plus((s.distributorReturns||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount||0)))+money(s.cashOpening||0)+plus((s.manualEntries||[]).filter(x=>x.mode==='Cash'&&x.status!=='Reversed').map(x=>money(Math.abs(x.amount))*(x.amount<0?-1:1)))+plus(s.payments.filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus((s.paymentReversals||[]).filter(x=>x.mode==='Cash'&&!x.payoutId).map(x=>money(x.amount)))+plus((s.orderRefunds||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus(s.orders.filter(x=>x.paymentMode==='Cash').map(x=>money(x.payment||0)))-plus((s.companyDuesPayments||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus(s.returns.filter(x=>x.mode==='Cash'&&!x.reversalBacked).map(x=>money(x.amount||0)))+plus((s.advanceReceipts||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus((s.advanceReturns||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus((s.refundPayouts||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus(s.transfers.map(x=>money(x.amount)));
const bankBalance=s=>expenseNet(s,'Bank')+-plus((s.distributorReturns||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount||0)))+money(s.bankOpening||0)+plus((s.manualEntries||[]).filter(x=>x.mode==='Bank'&&x.status!=='Reversed').map(x=>money(Math.abs(x.amount))*(x.amount<0?-1:1)))+plus(s.payments.filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus((s.paymentReversals||[]).filter(x=>x.mode==='Bank'&&!x.payoutId).map(x=>money(x.amount)))+plus((s.orderRefunds||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus(s.orders.filter(x=>x.paymentMode==='Bank').map(x=>money(x.payment||0)))-plus((s.companyDuesPayments||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus(s.returns.filter(x=>x.mode==='Bank'&&!x.reversalBacked).map(x=>money(x.amount||0)))+plus((s.advanceReceipts||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus((s.advanceReturns||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus((s.refundPayouts||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))+plus(s.transfers.map(x=>money(x.amount)));
const requireFunds=(s,mode,cents)=>{if(cents>(mode==='Cash'?cashBalance(s):bankBalance(s)))bad(`Insufficient ${mode} balance`)};
const payment=(s,{invoiceId,customerId,type,cash,bank,utr,receipt,date})=>{if(cash>0)s.payments.unshift({id:uid('pay'),invoiceId,customerId,date,amount:rs(cash),mode:'Cash',type,utr:'',receipt:'',at:new Date().toISOString(),status:'Active'});if(bank>0){const key=bankUTR(s,utr);s.payments.unshift({id:uid('pay'),invoiceId,customerId,date,amount:rs(bank),mode:'Bank',type,utr:key,receipt:typeof receipt==='string'?receipt.slice(0,200):'',at:new Date().toISOString(),status:'Active'})}};
const statusOfInvoice=i=>i.items.every(x=>x.delivered===x.qty)?'Delivered':i.items.some(x=>x.delivered>0)?'Partially Delivered':'Pending';
const ownerOnly=['sale.refund','stock.adjust','cash.transfer','finance.opening','staff.create','staff.status','staff.mobile','staff.resetPassword','profile.update','settings.update','finance.manual','payment.correct','sale.edit','sale.void','order.void','order.edit','order.delete','purchase.edit','purchase.void','advance.return','stock.check'];
const managerActions=['customer.add','product.add','product.update','sale.create','dues.receive','company.dues.receive','delivery.confirm','order.create','purchase.receive','leakage.replace','return.create','points.mark','closing.create','stock.check','advance.receive','quotation.create','quotation.update',...ownerOnly.filter(x=>x==='profile.update')];
const cashierActions=['customer.add','sale.create','dues.receive','delivery.confirm','quotation.create','quotation.update'];
const OWNER_MANAGEMENT = new Set(['staff.create','staff.status','staff.permissions','staff.mobile','staff.resetPassword']);
export function allowed(role,action,grants=null){
 if(role==='owner')return true;
 if(OWNER_MANAGEMENT.has(action))return false;
 if(Array.isArray(grants))return grants.includes(action)||(action==='finance.manual'&&['finance.addCash','finance.addBank','finance.adjustCash','finance.adjustBank'].some(g=>grants.includes(g)));
 if(role==='manager')return managerActions.includes(action);
 if(role==='cashier')return cashierActions.includes(action);
 return false;
}
export const balanceFor=(s)=>({cash:rs(cashBalance(s)),bank:rs(bankBalance(s))});
export function executeCommand(original,action,payload,actor,at=Date.now()){
 if(!allowed(actor.role,action,actor.permissions??null))bad('You do not have permission for this action',403);
 if(!payload||typeof payload!=='object'||Array.isArray(payload))bad('Invalid payload');
 const s=structuredClone(original),date=dateIST(at);s.audit??=[];s.stockChecks??=[];s.companyDuesPayments??=[];s.advanceReceipts??=[];s.advanceAllocations??=[];s.advanceReturns??=[];s.refundPayouts??=[];
 let detail='',result={};
 switch(action){
 case 'customer.add':{
  const name=str(payload.name),mobile=str(payload.mobile,15);if(!/^\d{10}$/.test(mobile))bad('Customer mobile must be 10 digits');if(s.customers.some(x=>x.mobile===mobile))bad('Customer mobile already exists',409);
  const c={id:uid('cu'),name,mobile,address:str(payload.address||'',500,false),distributorId:str(payload.distributorId||'',80,false)};s.customers.push(c);detail=`Customer ${name}`;result={customerId:c.id};break;
 }
 case 'product.add':{
  const name=str(payload.name),sale=money(payload.sale),purchase=money(payload.purchase||0),stock=whole(payload.stock||0),min=whole(payload.min||0),pointType=payload.pointType||'None';if(!sale)bad('Product sale price must be positive');if(!['None','SP','BV','PV'].includes(pointType))bad('Invalid point type');const pointValue=num(payload.pointValue||0,1000000);
  const p={id:uid('p'),name,sale:rs(sale),purchase:rs(purchase),pointType,pointValue:pointType==='None'?0:pointValue,sp:pointType==='SP'?pointValue:0,bv:pointType==='BV'?pointValue:0,pv:pointType==='PV'?pointValue:0,stock,min,softwareStock:whole(payload.softwareStock??0),softwareStockInitialized:true};s.products.push(p);detail=`Product ${name}; opening stock ${stock}`;result={productId:p.id};break;
 }
 case 'product.update':{
  const p=find(s.products,str(payload.productId,120),'Product');
  const name=str(payload.name),sale=money(payload.sale),purchase=money(payload.purchase??0);
  const min=whole(payload.min??p.min??0),pointType=payload.pointType||'None';
  if(!sale)bad('Product sale price must be positive');
  if(!['None','SP','BV','PV'].includes(pointType))bad('Invalid point type');
  const pointValue=num(payload.pointValue||0,1000000);
  // Product ID and physical stock MUST remain unchanged. Historical invoice line
  // price/points are snapshots and are not recalculated by master edits.
  Object.assign(p,{name,sale:rs(sale),purchase:rs(purchase),min,pointType,
    pointValue:pointType==='None'?0:pointValue,
    sp:pointType==='SP'?pointValue:0,bv:pointType==='BV'?pointValue:0,pv:pointType==='PV'?pointValue:0});
  if(!p.softwareStockInitialized&&p.softwareStock===undefined&&payload.softwareStock!==undefined&&allowed(actor.role,'stock.software.adjust',actor.permissions??null)){p.softwareStock=whole(payload.softwareStock);p.softwareStockInitialized=true;}
  detail=`Product ${p.id} updated (${name}); stock unchanged ${p.stock}`;
  result={productId:p.id};break;
 }
 case 'advance.receive':{
  const c=find(s.customers,str(payload.customerId,120),'Customer'),amount=money(payload.amount);
  const mode=payload.mode;if(!['Cash','Bank'].includes(mode)||amount<=0)bad('Select Cash/Bank and positive advance amount');
  const utr=mode==='Bank'?bankUTR(s,payload.utr||payload.reference):'';
  const r={id:serial('ADV-',s.advanceReceipts,0,3),customerId:c.id,date,at:new Date(at).toISOString(),amount:rs(amount),mode,by:actor.name,utr,reference:utr||str(payload.reference||'',160,false)};
  s.advanceReceipts.unshift(r);result={receiptId:r.id};detail=`Advance ${r.id} received ${r.amount} ${mode}`;break;
 }
 case 'advance.return':{
  const r=find(s.advanceReceipts,str(payload.receiptId,120),'Advance receipt');
  const amount=money(payload.amount),mode=payload.mode;
  if(!['Cash','Bank'].includes(mode)||!amount)bad('Return amount and Cash/Bank required');
  if(amount>advanceRemaining(s,r.id))bad('Advance return exceeds unused balance',409);
  requireFunds(s,mode,amount);
  const ev={id:uid('AVR'),receiptId:r.id,date,at:new Date(at).toISOString(),mode,amount:rs(amount),kind:'CUSTOMER_RETURN',reason:str(payload.reason,500),by:actor.name};
  s.advanceReturns.unshift(ev);result={returnId:ev.id};detail=`Advance ${r.id} returned ${rs(amount)} via ${mode}`;break;
 }
 case 'sale.create':{
  const name=str(payload.customerName),mobile=str(payload.mobile,15);if(!/^\d{10}$/.test(mobile))bad('Customer mobile must be 10 digits');const lines=asItems(s,payload.items);
  const priced=lines.map(x=>{const p=product(s,x.productId);return {...x,price:p.sale,pointType:p.pointType||'None',pointValue:p.pointValue||0,delivered:0,pointUsed:false,pointId:'',pointPerson:'',pointUsedAt:''}});
  const total=plus(priced.map(x=>money(x.price)*x.qty));const cash=money(payload.cash||0),bank=money(payload.online||0);const advanceLines=Array.isArray(payload.advances)?payload.advances:[];
  // Prevent stale hidden payment inputs from being silently submitted when the mode changes.
  if(payload.paymentMode!==undefined){
   if(!['New Payment','Advance Payment','Advance + New Payment'].includes(payload.paymentMode))bad('Invalid invoice payment option');
   if(payload.paymentMode==='Advance Payment'&&(cash||bank))bad('Advance-only invoice cannot receive new Cash or Bank payment');
   if(payload.paymentMode==='New Payment'&&advanceLines.length)bad('New Payment cannot allocate customer advance');
  }
  const advanceAmount=plus(advanceLines.map(x=>money(x.amount)));if(cash+bank+advanceAmount>total)bad('Payment exceeds invoice total');
  let c=s.customers.find(x=>x.mobile===mobile);if(c){c.name=name;c.address=str(payload.address||'',500,false);c.distributorId=str(payload.distributorId||'',80,false)}else{c={id:uid('cu'),name,mobile,address:str(payload.address||'',500,false),distributorId:str(payload.distributorId||'',80,false)};s.customers.push(c)}
  const no=serial('INV-',s.invoices);
  const unique=new Set();
  for(const line of advanceLines){
   const receipt=find(s.advanceReceipts,str(line.receiptId,120),'Advance receipt'),amount=money(line.amount);
   if(unique.has(receipt.id))bad('Duplicate advance receipt');unique.add(receipt.id);
   if(receipt.customerId!==c.id)bad('Advance belongs to a different customer',403);
   if(!amount||amount>advanceRemaining(s,receipt.id))bad('Advance amount exceeds available receipt',409);
   s.advanceAllocations.unshift({id:uid('AVA'),invoiceId:no,receiptId:receipt.id,amount:rs(amount),released:0,refunded:0,date,at:new Date(at).toISOString(),by:actor.name});
  }
  payment(s,{invoiceId:no,customerId:c.id,type:'sale',cash,bank,utr:payload.utr,receipt:payload.receipt,date});
  s.invoices.unshift({id:no,customerId:c.id,date,items:priced,total:rs(total),paid:rs(cash+bank+advanceAmount),advanceApplied:rs(advanceAmount),pointUsed:false,pointId:'',pointUsedAt:'',pointPerson:'',createdAt:new Date(at).toISOString(),status:'Active',deliveryCode:newDeliveryCode()});
  const initialDeliveryGrant=grantInitialDelivery(s.invoices[0],actor,at);
  if(payload.quotationId){const q=find(s.quotations||[],payload.quotationId,'Quotation');if(q.status==='Deleted')bad('Deleted quotation cannot be converted',409);if(q.convertedInvoice)bad('Quotation already converted',409);q.convertedInvoice=no}
  detail=`${no} sale ${rs(total)} new money ${rs(cash+bank)}, advance allocated ${rs(advanceAmount)}, stock unchanged`;result={invoiceId:no,initialDeliveryGrant};break;
 }
 case 'sale.edit':{
  const i=invoice(s,payload.invoiceId);safeActive(i);
  if(hasUsedPoints(i))bad('Cannot edit invoice after points were used',409);
  if(returned(s,i))bad('Cannot edit an invoice with existing returns; create a correction instead',409);
  const lines=asItems(s,payload.items);
  const original=new Map(i.items.map(x=>[x.productId,x]));
  const replacement=lines.map(x=>{const old=original.get(x.productId),p=product(s,x.productId);return {...x,price:old?.price??p.sale,pointType:old?.pointType??p.pointType??'None',pointValue:old?.pointValue??p.pointValue??0,delivered:Math.min(x.qty,old?.delivered||0),pointUsed:false,pointId:'',pointUsedAt:'',pointPerson:''}});
  // Only delivered quantities are physical stock movements. Lowering billed quantity reverses over-delivered units.
  for(const old of i.items){const updated=replacement.find(x=>x.productId===old.productId);const restore=old.delivered-(updated?.delivered||0);if(restore>0)product(s,old.productId).stock+=restore;}
  const newTotal=plus(replacement.map(x=>money(x.price)*x.qty));
  const excess=Math.max(0,money(i.paid)-newTotal);
  const release=Math.min(excess,invoiceAdvance(s,i.id));
  if(release)advanceFromInvoice(s,i,release,'Release',date,actor);
  if(excess>release)reverseInvoicePayments(s,i,excess-release,date,'Sale edit overpayment reversal');
  i.advanceApplied=rs(invoiceAdvance(s,i.id));
  const retainedPaid=money(i.paid)-excess;
  const cash=money(payload.cash||0),bank=money(payload.online||0);
  if(cash+bank>newTotal-retainedPaid)bad('Additional payment exceeds revised invoice dues');
  if(cash+bank)payment(s,{invoiceId:i.id,customerId:i.customerId,type:'sale',cash,bank,utr:payload.utr,receipt:payload.receipt,date});
  i.paid=rs(retainedPaid+cash+bank);i.total=rs(newTotal);i.items=replacement;i.updatedAt=new Date(at).toISOString();
  detail=`Edited ${i.id}; extra payment ${rs(cash+bank)}; restored over-delivered stock; reversed ${rs(excess)} overpayment`;break;
 }
 case 'sale.void':bad('Cancel / Delete is disabled. Use Full Invoice Return.',403);
 case 'sale.refund':{
  const i=invoice(s,payload.invoiceId);
  const kind='Refunded';
  const event=refundEntireInvoice(s,i,payload,actor,at,date,kind);
  detail=`${i.id} ${kind}; sale reversed ${event.saleAmount}, dues reversed ${event.duesAmount}; Cash ${event.methodTotals.Cash}, Bank ${event.methodTotals.Bank}; delivered pieces restored once (full return)`;
  result={refundId:event.id,methodTotals:event.methodTotals,received: event.amount};break;
 }
 case 'dues.receive':{
  const i=invoice(s,payload.invoiceId),cash=money(payload.cash||0),bank=money(payload.online||0),amt=cash+bank;safeActive(i);
  if(amt<=0||amt>money(i.total)-money(i.paid))bad('Dues payment exceeds pending amount');payment(s,{invoiceId:i.id,customerId:i.customerId,type:'dues',cash,bank,utr:payload.utr,receipt:payload.receipt,date});i.paid=rs(money(i.paid)+amt);detail=`${i.id} dues collected ${rs(amt)}`;break;
 }
 case 'payment.correct':{
  const p=find(s.payments,payload.paymentId,'Payment');
  const i=invoice(s,p.invoiceId);safeActive(i);
  if(returned(s,i))bad('Cannot correct payments after product return without ledger reconciliation',409);
  if((s.paymentReversals||[]).some(r=>r.paymentId===p.id))bad('Payment already reversed; further correction requires authorized reconciliation',409);
  const mode=str(payload.mode,10);
  if(!['Cash','Bank'].includes(mode))bad('Choose Cash or Bank');
  const amount=money(payload.amount);
  const before=money(p.amount);
  const delta=amount-before;
  const nextPaid=money(i.paid)+delta;
  if(nextPaid<0||nextPaid>money(i.total))bad('Corrected payment does not match invoice amount',409);
  const newUtr=mode==='Bank'?bankUTR(s,payload.utr,p.id):'';
  const changeCash=(mode==='Cash'?amount:0)-(p.mode==='Cash'?before:0);
  const changeBank=(mode==='Bank'?amount:0)-(p.mode==='Bank'?before:0);
  if(changeCash<0)requireFunds(s,'Cash',-changeCash);
  if(changeBank<0)requireFunds(s,'Bank',-changeBank);
  const reason=str(payload.reason,400);
  s.paymentCorrections??=[];
  s.paymentCorrections.unshift({id:uid('PCOR'),paymentId:p.id,invoiceId:i.id,
    previousAmount:p.amount,newAmount:rs(amount),previousMode:p.mode,newMode:mode,
    oldUtr:p.utr||'',newUtr,reason,date,at:new Date(at).toISOString(),by:actor.name,actorId:actor.id});
  p.amount=rs(amount);p.mode=mode;p.utr=newUtr;p.status=amount?'Active':'Cancelled';
  i.paid=rs(nextPaid);
  detail=`Corrected ${p.type} payment ${p.id} on ${i.id}: ${rs(before)} ${s.paymentCorrections[0].previousMode} -> ${rs(amount)} ${mode}; reason: ${reason}`;
  result={paymentId:p.id,invoiceDue:rs(money(i.total)-nextPaid)};
  break;
 }
 case 'delivery.code.issue':{
  const i=invoice(s,payload.invoiceId);safeActive(i);
  if(validDeliveryCode(i.deliveryCode))bad('Delivery code already exists',409);
  i.deliveryCode=newDeliveryCode();delete i.initialDeliveryGrant;
  detail=`Issued delivery code for ${i.id}`;result={invoiceId:i.id};break;
 }
 case 'delivery.confirm':{
  const i=invoice(s,payload.invoiceId);safeActive(i);
  const grant=i.initialDeliveryGrant;
  const instant=grant&&typeof payload.initialDeliveryGrant==='string'&&payload.initialDeliveryGrant===grant.token&&grant.actorId===actor.id&&at<=grant.expiresAt&&i.items.every(it=>!it.delivered);
  if(!instant&&(!validDeliveryCode(i.deliveryCode)||!validDeliveryCode(payload.deliveryCode)||payload.deliveryCode!==i.deliveryCode))bad('Correct 4-digit invoice delivery code is required',403);
  // One successful delivery consumes the private, actor-bound instant grant.
  delete i.initialDeliveryGrant;
  if(!Array.isArray(payload.lines)||payload.lines.length!==i.items.length)bad('Provide every invoice item quantity');
  // A single received-by name applies to all products delivered in this operation.
  // Retain support for previous clients that supplied one explicit name per line.
  const sharedRecipient=String(payload.recipientName||'').trim();
  if(payload.proofConfirmed===false)bad('Receiver handover must be confirmed before reducing physical stock',409);
  const lines=payload.lines.map((v,idx)=>{
    const object=typeof v==='object'&&v!==null&&!Array.isArray(v);
    const qty=whole(object?v.qty:v),item=i.items[idx];
    const recipient=qty?str(sharedRecipient||(object?v.recipientName:''),160):'';
    return {qty,item,recipient};
  });
  if(!lines.some(x=>x.qty))bad('Choose at least one item to deliver');
  const needed=new Map();for(const l of lines){if(l.qty>l.item.qty-l.item.delivered)bad('Delivery exceeds pending quantity');needed.set(l.item.productId,(needed.get(l.item.productId)||0)+l.qty)}
  for(const [pid,n] of needed){if(n>product(s,pid).stock)bad(`Insufficient physical stock for ${product(s,pid).name}`)}
  const deliveryOperationId=uid('DOP');
  lines.forEach(l=>{if(!l.qty)return;l.item.delivered+=l.qty;product(s,l.item.productId).stock-=l.qty;s.deliveryHistory.unshift({id:uid('DEL'),deliveryOperationId,date,at:new Date(at).toISOString(),recipientName:l.recipient,invoiceId:i.id,productId:l.item.productId,qty:l.qty,by:actor.name,proofType:payload.proofConfirmed===true?'Staff-attested receiver confirmation':'Legacy staff confirmation'})});
  detail=`${i.id} delivered ${plus(lines.map(x=>x.qty))} units; ${statusOfInvoice(i)}`;break;
 }
 case 'order.create':{
  const companyName=str(payload.companyName),companyMobile=str(payload.companyMobile,15);if(!/^\d{10}$/.test(companyMobile))bad('Company mobile must be 10 digits');const lines=asItems(s,payload.items);const total=plus(lines.map(x=>money(product(s,x.productId).purchase)*x.qty));const pay=money(payload.payment||0),mode=payload.mode||'Bank';if(!['Cash','Bank'].includes(mode))bad('Invalid payment mode');if(pay>total)bad('Order payment exceeds order total');requireFunds(s,mode,pay);
  const utr=mode==='Bank'&&pay>0?bankUTR(s,payload.utr||payload.reference):'';
  const no=serial('PO-',s.orders);for(const line of lines)changeSoftware(product(s,line.productId),line.qty);s.orders.unshift({id:no,utr,date,status:'Ordered',softwareStockCredited:true,companyName,companyMobile,companyEmail:str(payload.companyEmail||'',190,false),companyAddress:str(payload.companyAddress||'',500,false),companyInvoice:'',paymentMode:mode,payment:rs(pay),orderTotal:rs(total),items:lines.map(x=>({productId:x.productId,ordered:x.qty,price:product(s,x.productId).purchase,good:0,leakage:0,missing:x.qty}))});detail=`${no} order ${rs(total)}, paid ${rs(pay)}`;result={orderId:no};break;
 }
 case 'company.dues.receive':{
  const o=find(s.orders,payload.orderId,'Order');if(['Cancelled','Deleted'].includes(o.status))bad('Cannot pay a void order',409);
  const mode=payload.mode||'Bank';if(!['Cash','Bank'].includes(mode))bad('Choose Cash or Bank');
  const amount=money(payload.amount);if(!amount||amount>orderOutstanding(s,o))bad('Amount exceeds outstanding company dues');
  requireFunds(s,mode,amount);
  const utr=mode==='Bank'?bankUTR(s,payload.utr||payload.reference):'';
  s.companyDuesPayments.unshift({id:uid('CDP'),orderId:o.id,date,at:new Date(at).toISOString(),amount:rs(amount),mode,utr,reference:utr||str(payload.reference||'',200,false),by:actor.name});
  detail=`Company dues ${o.id} paid ${rs(amount)} from ${mode}`;result={remaining:rs(orderOutstanding(s,o))};break;
 }
 case 'purchase.receive':{
  const o=find(s.orders,payload.orderId,'Order');checkPurchaseMutable(s,o);
  const companyInvoice=str(payload.companyInvoice,120);
  if(!Array.isArray(payload.lines)||payload.lines.length!==o.items.length)bad('Invalid receive lines');
  const lines=o.items.map(it=>{const l=payload.lines.find(v=>v.productId===it.productId);if(!l)bad('Missing item');const good=whole(l.good||0),leak=whole(l.leak||0);if(good+leak>it.missing)bad('Received quantity exceeds pending order');return {it,good,leak}});
  if(!lines.some(x=>x.good+x.leak))bad('Receive at least one product');
  o.companyInvoice=companyInvoice;
  for(const l of lines){
    l.it.good+=l.good;l.it.leakage+=l.leak;l.it.missing-=l.good+l.leak;
    if(l.good)product(s,l.it.productId).stock+=l.good;
    if(l.leak)s.leakage.unshift({id:uid('LKG'),orderId:o.id,invoice:companyInvoice,productId:l.it.productId,qty:l.leak,replaced:0,reason:str(payload.reason||'Leakage',200),status:'Pending'});
  }
  o.status=o.items.some(x=>x.missing>0)?'Partial':'Received';o.receivedDate=date;
  s.purchases??=[];
  let pu=s.purchases.find(p=>p.orderId===o.id&&!['Cancelled','Deleted'].includes(p.status));
  if(!pu){pu={id:serial('PUR-',s.purchases),orderId:o.id,date,createdAt:new Date(at).toISOString(),companyInvoice,items:[],status:o.status};s.purchases.unshift(pu)}
  pu.companyInvoice=companyInvoice;pu.updatedAt=new Date(at).toISOString();refreshPurchase(s,o);
  detail=`${pu.id}: ${o.id} good ${plus(lines.map(x=>x.good))}, leakage ${plus(lines.map(x=>x.leak))}, pending ${pu.pendingQty}`;
  result={purchaseId:pu.id};break;
 }
 case 'order.edit':{
  const o=find(s.orders,payload.orderId,'Order');checkPurchaseMutable(s,o);
  const lines=asItems(s,payload.items);
  const next=lines.map(x=>{
    const old=o.items.find(it=>it.productId===x.productId),p=product(s,x.productId);
    if(old&&(old.good+old.leakage)>x.qty)bad('Cannot reduce order below already received quantity');
    return {productId:x.productId,ordered:x.qty,price:old?.price??p.purchase,good:old?.good||0,leakage:old?.leakage||0,missing:x.qty-(old?.good||0)-(old?.leakage||0)};
  });
  for(const old of o.items)if(!next.some(x=>x.productId===old.productId)&&old.good+old.leakage)bad('Cannot remove a received product from order');
  if(o.softwareStockCredited===true){
   const ids=new Set([...o.items,...next].map(it=>it.productId));
   for(const pid of ids){const delta=(next.find(it=>it.productId===pid)?.ordered||0)-(o.items.find(it=>it.productId===pid)?.ordered||0);if(delta)changeSoftware(product(s,pid),delta);}
  }
  const newTotal=plus(next.map(x=>money(x.price)*x.ordered));
  if(payload.additionalPayment !== undefined){
    // Safe order-edit top-up: original order payment and subsequent payments are immutable.
    // Only additionalPayment is taken from the chosen source; this preserves payment history.
    const alreadyPaid=money(o.payment||0)+companyPaid(s,o.id);
    if(newTotal<alreadyPaid)bad('Updated total cannot be below existing supplier payments',409);
    const extra=money(payload.additionalPayment);
    if(extra>newTotal-alreadyPaid)bad('Additional payment exceeds remaining supplier dues');
    const mode=payload.mode||o.paymentMode;
    if(!['Cash','Bank'].includes(mode))bad('Invalid additional payment source');
    if(extra){
      requireFunds(s,mode,extra);
      const utr=mode==='Bank'?bankUTR(s,payload.utr||payload.reference):'';
      s.companyDuesPayments.unshift({id:uid('CDP'),orderId:o.id,date,at:new Date(at).toISOString(),
        amount:rs(extra),mode,utr,reference:utr||str(payload.reference||'',200,false),by:actor.name,source:'order-edit'});
    }
    // Keep o.payment/o.paymentMode untouched so cash/bank balances never double-count old payments.
    o.items=next;o.orderTotal=rs(newTotal);
  }else{
    // Legacy total-payment correction payload, preserved for backwards compatibility.
    const previousPaid=money(o.payment||0),newPaid=payload.payment===undefined?previousPaid:money(payload.payment);
    const newMode=payload.mode||o.paymentMode;
    if(!['Cash','Bank'].includes(newMode))bad('Invalid payment mode');
    if(newTotal<newPaid+companyPaid(s,o.id))bad('Order total cannot be below payments already received');
    if((newPaid<previousPaid||newMode!==o.paymentMode&&previousPaid>0)&&!payload.paymentCorrectionConfirmed)
      bad('Confirm supplier refund/payment mode correction to original source',409);
    const probe=structuredClone(s),probeOrder=find(probe.orders,o.id,'Order');
    probeOrder.payment=rs(newPaid);probeOrder.paymentMode=newMode;
    if(cashBalance(probe)<0||bankBalance(probe)<0)bad('Insufficient cash or bank funds for order payment correction');
    const utr=newMode==='Bank'&&newPaid>0?bankUTR(s,payload.utr||o.utr||payload.reference,o.id):'';
    o.items=next;o.orderTotal=rs(newTotal);o.payment=rs(newPaid);o.paymentMode=newMode;o.utr=utr;
  }
  o.companyName=str(payload.companyName||o.companyName);o.companyMobile=str(payload.companyMobile||o.companyMobile,15);
  o.companyEmail=str(payload.companyEmail??o.companyEmail??'',190,false);o.companyAddress=str(payload.companyAddress??o.companyAddress??'',500,false);
  o.status=o.items.every(x=>x.missing===0)?'Received':o.items.some(x=>x.good+x.leakage>0)?'Partial':'Ordered';
  o.updatedAt=new Date(at).toISOString();refreshPurchase(s,o);detail=`Edited ${o.id}; previous payments and received stock preserved`;break;
 }
 case 'order.delete':{
  const o=find(s.orders,payload.orderId,'Order');
  if(o.status!=='Ordered'||o.items.some(it=>it.good||it.leakage||it.ordered-it.missing)||
     (s.purchases||[]).some(p=>p.orderId===o.id))bad('Only orders without any received stock can be deleted',409);
  if((s.orderRefunds||[]).some(r=>r.orderId===o.id)||o.deletedAt)bad('Order payment already reversed',409);
  const original=[...(money(o.payment||0)>0?[{id:o.id,mode:o.paymentMode,amount:o.payment,source:'ORDER_PAYMENT'}]:[]),
    ...(s.companyDuesPayments||[]).filter(p=>p.orderId===o.id).map(p=>({id:p.id,mode:p.mode,amount:p.amount,source:'COMPANY_DUES'}))];
  const total=plus(original.map(p=>money(p.amount)));
  // Original purchase-order payments are OUTFLOWS. Those already reduced Cash/Bank.
  // Thus a real supplier refund is an INFLOW (credit); deducting again would double debit.
  if(total && payload.supplierRefundReceived!==true)
    bad('Paid order: confirm actual supplier refund received before deleting; no cash/bank is changed yet.',409);
  s.orderRefunds??=[];
  for(const p of original)s.orderRefunds.unshift({id:uid('ORF'),orderId:o.id,originalPaymentId:p.id,
    source:p.source,mode:p.mode,amount:p.amount,date,at:new Date(at).toISOString(),by:actor.name,
    reference:str(payload.refundReference||'',200,false),reason:'Supplier refunded original order payment'});
  if(o.softwareStockCredited===true){for(const it of o.items)changeSoftware(product(s,it.productId),-it.ordered);o.softwareStockCredited=false;}
  o.status='Deleted';o.deletedAt=new Date(at).toISOString();o.deletedBy=actor.name;
  o.deleteReason=str(payload.reason||'Order deleted after supplier settlement',500);
  detail=`Deleted order ${o.id}; original payment sources reconciled; supplier refund ${rs(total)}`;
  result={orderId:o.id,reversed:rs(total),breakdown:original.map(x=>({mode:x.mode,amount:x.amount}))};break;
 }
 case 'order.void':bad('Cancel / Delete is disabled.',403);
 case 'order.void.DISABLED':{
  const o=find(s.orders,payload.orderId,'Order');checkPurchaseMutable(s,o);
  const totalReceived=plus(o.items.map(x=>x.good));
  for(const it of o.items)if(product(s,it.productId).stock<it.good+replacementQty(s,o,it.productId))bad('Cannot cancel: received/replacement stock already delivered. Correct delivery first.',409);
  const pay=money(o.payment||0)+companyPaid(s,o.id);
  if(pay&&!payload.refundReceived)bad('Confirm supplier payment refund actually received before cancelling paid order',409);
  for(const it of o.items)product(s,it.productId).stock-=it.good+replacementQty(s,o,it.productId);
  if(pay){s.orderRefunds??=[];
    const sources=[...(o.payment?[{mode:o.paymentMode,amount:o.payment}]:[]),...s.companyDuesPayments.filter(p=>p.orderId===o.id)];
    for(const src of sources)s.orderRefunds.unshift({id:uid('ORF'),orderId:o.id,date,mode:src.mode,amount:src.amount,reference:str(payload.refundReference||'',200,false)});
  }
  for(const claim of s.leakage.filter(x=>x.orderId===o.id))claim.status='Void';
  for(const pu of (s.purchases||[]).filter(x=>x.orderId===o.id))pu.status='Cancelled';
  o.status=payload.mode==='Delete'?'Deleted':'Cancelled';o.voidReason=str(payload.reason||o.status,500);o.voidedAt=new Date(at).toISOString();
  detail=`${o.id} ${o.status}; ${totalReceived} physical units reversed; supplier refund ${rs(pay)} received`;break;
 }
 case 'purchase.edit':{
  const pu=find(s.purchases||[],payload.purchaseId,'Purchase');if(['Cancelled','Deleted'].includes(pu.status))bad('Purchase already void',409);
  const o=find(s.orders,pu.orderId,'Order');reviseReceivedLines(s,o,payload.lines);
  if(payload.companyInvoice!==undefined)o.companyInvoice=str(payload.companyInvoice,120);
  refreshPurchase(s,o);pu.companyInvoice=o.companyInvoice;pu.updatedAt=new Date(at).toISOString();
  detail=`Corrected purchase ${pu.id}; physical stock adjusted by item`;break;
 }
 case 'purchase.void':bad('Cancel / Delete is disabled.',403);
 case 'purchase.void.DISABLED':{
  const pu=find(s.purchases||[],payload.purchaseId,'Purchase');if(['Cancelled','Deleted'].includes(pu.status))bad('Purchase already void',409);
  const o=find(s.orders,pu.orderId,'Order');checkPurchaseMutable(s,o);
  for(const it of o.items)if(product(s,it.productId).stock<it.good+replacementQty(s,o,it.productId))bad('Cannot reverse received/replacement stock already delivered',409);
  for(const it of o.items){product(s,it.productId).stock-=it.good+replacementQty(s,o,it.productId);it.good=0;it.leakage=0;it.missing=it.ordered}
  for(const claim of s.leakage.filter(x=>x.orderId===o.id))claim.status='Void';
  pu.status=payload.mode==='Delete'?'Deleted':'Cancelled';pu.voidedAt=new Date(at).toISOString();
  o.status='Ordered';o.companyInvoice='';o.receivedDate='';
  detail=`Purchase ${pu.id} voided; order ${o.id} returned to pending order list`;break;
 }
 case 'leakage.replace':{
  const claims=Array.isArray(payload.lines)?payload.lines:[];if(!claims.length)bad('Select leakage claims');const seen=new Set(),changes=[];for(const x of claims){if(seen.has(x.id))bad('Repeated leakage claim');seen.add(x.id);const claim=find(s.leakage,x.id,'Leakage claim'),qty=whole(x.qty);if(claim.status==='Void')bad('Leakage claim was cancelled');if(qty>claim.qty-claim.replaced)bad('Replacement exceeds leakage pending');changes.push({claim,qty})}if(!changes.some(x=>x.qty))bad('Enter replacement quantity');for(const {claim,qty} of changes){claim.replaced+=qty;claim.status=claim.replaced===claim.qty?'Resolved':'Partial';product(s,claim.productId).stock+=qty}detail=`Good leakage replacements: ${plus(changes.map(x=>x.qty))}`;break;
 }
 case 'expense.add':{
  const name=str(payload.name,200),reason=str(payload.reason||'',500,false),amount=money(payload.amount),mode=payload.mode;
  if(!['Cash','Bank'].includes(mode)||amount<=0)bad('Select Cash/Bank and enter a positive expense amount');
  const requestId=payload.requestId===undefined?'':str(payload.requestId,100);
  if(requestId&&!/^[a-z0-9-]{10,100}$/i.test(requestId))bad('Invalid expense request ID');
  s.expenses??=[];
  // A lost response followed by a retry must not create a second debit.
  const existing=requestId?s.expenses.find(e=>e.requestId===requestId):null;
  if(existing){
   if(existing.actorId!==actor.id||existing.name!==name||existing.reason!==reason||money(existing.amount)!==amount||existing.mode!==mode)bad('Expense request already used. Check Expense List before starting another expense.',409);
   return {data:s,result:{expenseId:existing.id,alreadySaved:true},detail:`Expense ${existing.id} already saved`,date};
  }
  requireFunds(s,mode,amount);
  const e={id:uid('EXP'),date,at:new Date(at).toISOString(),name,reason,amount:rs(amount),mode,returnAmount:0,returns:[],status:'Active',by:actor.name,actorId:actor.id,...(requestId?{requestId}:{})};
  s.expenses.unshift(e);detail=`Expense ${e.id}: ${name}, ${rs(amount)} ${mode}`;result={expenseId:e.id};break;
 }
 case 'expense.return':{
  const e=find(s.expenses||[],str(payload.expenseId,120),'Expense');
  const mode=payload.mode,type=payload.returnType||'All';
  if(!['Cash','Bank'].includes(mode)||!['All','Manual'].includes(type))bad('Choose Cash/Bank and valid return type');
  const requestId=payload.requestId===undefined?'':str(payload.requestId,100);
  if(requestId&&!/^[a-z0-9-]{10,100}$/i.test(requestId))bad('Invalid expense return request ID');
  const existing=requestId?(e.returns||[]).find(r=>r.requestId===requestId):null;
  if(existing){
   if(existing.actorId!==actor.id||existing.mode!==mode||existing.returnType!==type||(type==='Manual'&&money(payload.amount)!==money(existing.amount)))bad('Expense return request already used',409);
   return {data:s,result:{expenseId:e.id,returnId:existing.id,alreadySaved:true},detail:`Expense ${e.id} return already saved`,date};
  }
  const previous=e.returns?.length?plus(e.returns.map(r=>money(r.amount||0))):money(e.returnAmount||0);
  const remaining=money(e.amount)-previous;
  if(e.status==='Returned'||remaining<=0)bad('Expense already fully returned',409);
  const amount=type==='All'?remaining:money(payload.amount);
  if(amount<=0||amount>remaining)bad('Return amount exceeds remaining expense');
  // Preserve older single-return records before appending further returns.
  if(!e.returns?.length)e.returns=previous>0?[{id:uid('EXR'),date:e.returnDate||e.date,mode:e.returnMode,amount:rs(previous)}]:[];
  const r={id:uid('EXR'),date,at:new Date(at).toISOString(),mode,amount:rs(amount),by:actor.name,actorId:actor.id,returnType:type,...(requestId?{requestId}:{})};
  e.returns.push(r);e.returnAmount=rs(previous+amount);e.returnDate=date;e.returnMode=mode;e.status=amount===remaining?'Returned':'Partial';
  detail=`Expense ${e.id} returned ${r.amount} ${mode}`;result={expenseId:e.id,returnId:r.id};break;
 }
 case 'cash.transfer':{
  const amt=money(payload.amount),receipt=str(payload.receipt||'',200,false);if(!amt)bad('Transfer amount must be positive');requireFunds(s,'Cash',amt);s.transfers.unshift({id:uid('TR'),date,amount:rs(amt),from:'Cash',to:'Bank',receipt});detail=`Cash → Bank ${rs(amt)}`;break;
 }
 case 'finance.manual':{
  const mode=str(payload.mode,10);
  const kind=str(payload.kind,25);
  const operationKey=(kind==='MANUAL_ADD'?'finance.add':'finance.adjust')+mode;
  if(!allowed(actor.role,operationKey,actor.permissions??null))bad('Not permitted for this Cash/Bank option',403);
  if(!['Cash','Bank'].includes(mode)||!['MANUAL_ADD','MANUAL_ADJUSTMENT'].includes(kind))bad('Invalid manual account operation');
  const direction=kind==='MANUAL_ADD'?'Increase':str(payload.direction,10);
  if(!['Increase','Decrease'].includes(direction))bad('Invalid adjustment direction');
  const cents=money(payload.amount);
  if(cents<=0)bad('Amount must be positive');
  const signed=direction==='Decrease'?-cents:cents;
  const current=mode==='Cash'?cashBalance(s):bankBalance(s);
  if(current+signed<0)bad(`Insufficient ${mode} balance: adjustment cannot make it negative`);
  const reason=str(payload.reason,400);
  const reference=str(payload.reference||'',150,false);
  s.manualEntries??=[];
  const tx={id:uid('MNL'),date,at:new Date(at).toISOString(),mode,kind,
    amount:rs(signed),reason,reference,by:actor.name,actorId:actor.id,status:'Active'};
  s.manualEntries.unshift(tx);
  detail=`${kind} ${mode} ${direction} ${rs(cents)} reason: ${reason}`;
  result={transactionId:tx.id,balance:rs(current+signed)};break;
 }
 case 'settings.update':{
  const section=str(payload.section,30);
  if(!['general','billing','printing','inventory','customers','notifications'].includes(section))bad('Unsupported settings category');
  const allowedFields={
   general:{currency:['INR'],language:['en','hi'],dateFormat:['DD/MM/YYYY','YYYY-MM-DD'],rowsPerPage:[10,25,50]},
   billing:{defaultPaymentMode:['Cash','Bank'],showGST:[true,false],terms:'string',footer:'string'},
   printing:{saleFormat:['A4','58mm','80mm'],quotationFormat:['A4','58mm','80mm'],purchaseFormat:['A4','58mm','80mm'],duesFormat:['A4','58mm','80mm'],deliveryFormat:['A4','58mm','80mm'],returnFormat:['A4','58mm','80mm'],showLogo:[true,false],showAddress:[true,false],showGST:[true,false],showMobile:[true,false],showPoints:[true,false],showFooter:[true,false],fontSize:[10,11,12,13,14],copies:[1,2,3],receiptFooter:'string'},
   inventory:{lowStockAlerts:[true,false],defaultThreshold:'nonnegative'},
   customers:{messageSignature:'string'},
   notifications:{lowStock:[true,false],pendingDues:[true,false],pendingDelivery:[true,false]}
  };
  const fields=allowedFields[section];const values=payload.values;
  if(!values||typeof values!=='object'||Array.isArray(values)||!Object.keys(values).length)bad('Empty settings');
  s.settings??={};const existing=s.settings[section]||{};const revised={...existing};
  for(const [key,value] of Object.entries(values)){
    const rule=fields[key];if(!rule)bad('Unknown settings field');
    if(rule==='string'){revised[key]=str(value,key==='terms'?700:260,false);continue;}
    if(rule==='nonnegative'){revised[key]=whole(value,100000);continue;}
    if(!rule.includes(value))bad('Invalid settings value for '+key);
    revised[key]=value;
  }
  s.settings[section]=revised;
  detail=`Updated ${section} settings: ${Object.keys(values).join(', ')}`;
  break;
 }
 case 'stock.check':{
  // Snapshot verification only. This operation MUST NOT alter a product's stock.
  const current=s.products.filter(p=>Number(p.stock)>0);
  const lines=payload.lines;
  if(!Array.isArray(lines)||lines.length!==current.length||!lines.length)bad('Stock list has changed. Start a new Stock Check.',409);
  const seen=new Set(),rows=[];
  for(const line of lines){
   if(!line||typeof line!=='object'||typeof line.productId!=='string'||seen.has(line.productId))bad('Duplicate or invalid Stock Check product');
   seen.add(line.productId);
   const p=current.find(x=>x.id===line.productId);
   if(!p)bad('Stock list has changed. Start a new Stock Check.',409);
   if(line.physicalQty===undefined||line.physicalQty===null||line.physicalQty==='')bad('Physical quantity is required for every product (enter 0 if none)');
   const before=whole(line.softwareQty),actual=whole(line.physicalQty);
   if(before!==p.stock)bad(`Stock changed for ${p.name}. Restart count using current quantities.`,409);
   const diff=actual-before;
   rows.push({productId:p.id,productName:p.name,softwareQty:before,physicalQty:actual,difference:diff,status:diff<0?'Short':diff>0?'Extra':'Matched'});
  }
  const summary={totalChecked:rows.length,matched:rows.filter(x=>x.difference===0).length,shortProducts:rows.filter(x=>x.difference<0).length,extraProducts:rows.filter(x=>x.difference>0).length,totalShortPcs:plus(rows.filter(x=>x.difference<0).map(x=>-x.difference)),totalExtraPcs:plus(rows.filter(x=>x.difference>0).map(x=>x.difference))};
  const startedAt=typeof payload.startedAt==='string'&&Number.isFinite(Date.parse(payload.startedAt))?new Date(payload.startedAt).toISOString():new Date(at).toISOString();
  const check={id:serial('SC-',s.stockChecks,0,4),date,startedAt,at:new Date(at).toISOString(),checkedBy:actor.name,checkedById:actor.id,rows,summary};
  s.stockChecks.unshift(check);
  result={stockCheckId:check.id,summary};detail=`Stock Check ${check.id}: ${summary.totalChecked} products, short ${summary.totalShortPcs} pcs, extra ${summary.totalExtraPcs} pcs (physical stock unchanged)`;
  break;
 }
 case 'stock.software.adjust':{
  const p=product(s,payload.productId),count=whole(payload.count),reason=str(payload.reason,500),old=softwareQty(p);
  p.softwareStock=count;p.softwareStockInitialized=true;s.adjustments.unshift({id:uid('ADJ'),date,productId:p.id,stockType:'software',before:old,after:count,reason,by:actor.name});detail=`Company Software Stock ${p.name}: ${old} → ${count}; ${reason}`;break;
 }
 case 'stock.adjust':{
  if(payload.stockType&&payload.stockType!=='physical')bad('Use the Company Software Stock adjustment action');
  const p=product(s,payload.productId),count=whole(payload.count),reason=str(payload.reason,500);const old=p.stock;p.stock=count;s.adjustments.unshift({id:uid('ADJ'),date,productId:p.id,before:old,after:count,reason,by:actor.name});detail=`${p.name}: ${old} → ${count}; ${reason}`;break;
 }
 case 'return.create':{
  const i=invoice(s,payload.invoiceId);
  // Every return is for the whole invoice. Ignore any legacy product/quantity selection.
  const event=refundEntireInvoice(s,i,payload,actor,at,date,'Refunded');
  detail=`Full Invoice Return ${i.id}; refund ${event.amount}, restored ${plus(event.returnedGoods.map(x=>x.good))} delivered pieces; pending closed`;
  result={refundId:event.id,invoiceId:i.id};break;
 }
 case 'points.mark':{
  const i=invoice(s,payload.invoiceId);safeActive(i);
  if(returned(s,i))bad('Refunded invoices cannot use points',409);
  const pointId=str(payload.pointId,100),personName=str(payload.personName||actor.name,180);
  // Never fall back to all products when a modern client submits an empty selection.
  const selected=payload.quantities!==undefined?payload.quantities:(Array.isArray(payload.productIds)?payload.productIds:i.items.filter(eligiblePoint).map(it=>it.productId)).map(productId=>({productId,qty:pointLeft(i,i.items.find(it=>it.productId===productId)||{})}));
  if(!Array.isArray(selected)||!selected.length||selected.length>i.items.length)bad('No eligible point products selected');
  const unique=new Set(),eventId=uid('PNT');
  const lines=selected.map(row=>{
   if(!row||typeof row.productId!=='string'||unique.has(row.productId))bad('Invalid or duplicate selected product');unique.add(row.productId);
   const line=i.items.find(it=>it.productId===row.productId);if(!line||!eligiblePoint(line))bad('Selected product has no points');
   const qty=whole(row.qty),left=pointLeft(i,line),p=product(s,row.productId);
   if(!left)bad('Product points already marked used',409);
   if(!qty||qty>left)bad('Point quantity exceeds pending quantity',409);
   if(qty>softwareQty(p))bad(`Insufficient Company Software Stock for ${p.name} (available ${softwareQty(p)})`,409);
   return {line,qty,p};
  });
  const products=lines.map(({line,qty,p})=>{
   changeSoftware(p,-qty);line.pointUsedQty=Number(line.pointUsedQty||0)+qty;line.pointUsed=line.pointUsedQty===line.qty;
   Object.assign(line,{pointId,pointPerson:personName,pointUsedAt:new Date(at).toISOString(),pointUsageId:eventId});
   return {productId:p.id,productName:p.name,qty,amount:rs(money(line.price)*qty),points:Number(line.pointValue)*qty,pointType:line.pointType};
  });
  s.pointUsageEvents??=[];s.pointUsageEvents.unshift({id:eventId,invoiceId:i.id,date,at:new Date(at).toISOString(),pointId,personName,products,amount:plus(products.map(p=>p.amount)),points:plus(products.map(p=>p.points)),by:actor.name});
  i.pointUsed=i.items.filter(eligiblePoint).every(it=>it.pointUsed);i.pointId=i.pointUsed?pointId:'';i.pointPerson=personName;i.pointUsedAt=new Date(at).toISOString();
  detail=`${i.id} points used for ${plus(products.map(p=>p.qty))} units; software stock deducted`;result={pointUsageId:eventId};break;
 }
 case 'closing.create':{
  if(payload.actual===''||payload.actual===undefined||payload.actual===null)bad('Enter actual counted cash amount');
  const actual=money(payload.actual),expected=cashBalance(s);if(actual!==expected&&!String(payload.reason||'').trim())bad('Cash difference reason required');if(s.closings.some(x=>x.date===date))bad('Today cash closing already exists',409);s.closings.unshift({id:uid('CLS'),date,expected:rs(expected),actual:rs(actual),difference:rs(actual-expected),reason:str(payload.reason||'',500,false),by:actor.name});detail=`Closing expected ${rs(expected)} actual ${rs(actual)}`;break;
 }
 case 'profile.update':{
  const franchiseId='fr1';s.profiles??={};s.profiles[franchiseId]={franchiseName:str(payload.franchiseName,200),ownerName:str(payload.ownerName||s.profiles[franchiseId]?.ownerName||'',160,false),address:str(payload.address||'',500,false),gst:str(payload.gst||'',30,false),mobile:str(payload.mobile||'',20,false),email:str(payload.email||'',190,false),logo:(typeof payload.logo==='string'&&payload.logo.length<=450000?payload.logo:s.profiles[franchiseId]?.logo||'')};detail=`Updated franchise profile`;break;
 }
 case 'finance.opening':{
  if(s.payments.length||s.orders.length||s.transfers.length||s.returns.length||(s.expenses||[]).length)bad('Opening balances locked after first financial transaction');s.cashOpening=rs(money(payload.cash));s.bankOpening=rs(money(payload.bank));detail=`Opening funds cash ${s.cashOpening} bank ${s.bankOpening}`;break;
 }
 case 'staff.create':{
  const name=str(payload.name,160),mobile=str(payload.mobile,10),staffRole=payload.role;if(!['manager','cashier'].includes(staffRole))bad('Staff role must be Manager or Cashier');if(!/^[6-9][0-9]{9}$/.test(mobile))bad('Enter valid Indian 10-digit mobile number');const staffId=payload.staffId;if(!staffId||typeof staffId!=='string')bad('Missing staff ID');let grants=null;
  if(payload.permissions!==undefined){try{grants=normalizeStaffGrants(payload.permissions)}catch(e){bad(e.message)}}
  s.staff.unshift({id:staffId,name,mobile,role:staffRole,status:'Active',permissions:grants});detail=`Staff ${name} (${staffRole}) created`;result={staffId};break;
 }
 case 'staff.mobile':{
  if(actor.role!=='owner')bad('Owner only',403);
  const member=find(s.staff,payload.staffId,'Staff');
  const mobile=str(payload.mobile,10);
  if(!/^[6-9][0-9]{9}$/.test(mobile))bad('Enter valid Indian 10-digit mobile number');
  member.mobile=mobile;delete member.email;
  detail=`Updated staff login mobile for ${member.name}`;break;
 }
 case 'staff.permissions':{
  if(actor.role!=='owner')bad('Owner only',403);
  const member=find(s.staff,payload.staffId,'Staff');
  if(member.role==='owner')bad('Cannot grant owner permissions',403);
  let grants;try{grants=normalizeStaffGrants(payload.permissions)}catch(e){bad(e.message)}
  member.permissions=grants;
  detail=`Updated granular permissions for staff ${member.name}`;
  result={staffId:member.id,permissions:grants};break;
 }
 case 'staff.status':{
  const member=find(s.staff,payload.staffId,'Staff'),active=payload.active===true;if(member.role==='owner')bad('Cannot modify owner');member.status=active?'Active':'Disabled';detail=`Staff ${member.name} ${member.status}`;break;
 }
 case 'quotation.create':{
  const customerName=str(payload.customerName),mobile=str(payload.mobile,15);if(!/^\d{10}$/.test(mobile))bad('Mobile must be 10 digits');const items=asItems(s,payload.items);const no=serial('QT-',s.quotations||[],0,4);s.quotations.unshift({id:no,date,customerName,mobile,address:str(payload.address||'',500,false),distributorId:str(payload.distributorId||'',80,false),items,amount:rs(plus(items.map(x=>money(product(s,x.productId).sale)*x.qty))),convertedInvoice:''});detail=`Quotation ${no}`;result={quotationId:no};break;
 }
 case 'quotation.update':{
  const q=find(s.quotations||[],payload.quotationId,'Quotation');if(q.status==='Deleted')bad('Deleted quotation cannot be edited',409);if(q.convertedInvoice)bad('Converted quotation cannot be edited',409);
  const items=asItems(s,payload.items),name=str(payload.customerName),mobile=str(payload.mobile,15);
  if(!/^\d{10}$/.test(mobile))bad('Mobile must be 10 digits');
  Object.assign(q,{customerName:name,mobile,address:str(payload.address||'',500,false),distributorId:str(payload.distributorId||'',80,false),items,amount:rs(plus(items.map(x=>money(product(s,x.productId).sale)*x.qty))),updatedAt:new Date(at).toISOString()});
  detail=`Updated quotation ${q.id}`;break;
 }
 case 'quotation.delete':{
  const q=find(s.quotations||[],str(payload.quotationId,120),'Quotation');
  if(q.status==='Deleted')bad('Quotation already deleted',409);
  if(q.convertedInvoice)bad('Cannot delete quotation already converted into a sale invoice',409);
  q.status='Deleted';q.deletedAt=new Date(at).toISOString();q.deletedBy=actor.name;
  detail=`Quotation ${q.id} deleted; history retained for audit`;result={quotationId:q.id};break;
 }
 default:bad('Unsupported business operation',404);
 }
 s.audit.unshift({id:uid('AUD'),date,at:new Date(at).toISOString(),action,detail,by:actor.name,actorId:actor.id});
 if(s.audit.length>1000)s.audit.length=1000;
 return {data:s,result,detail,date};
}
