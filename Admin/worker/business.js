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
const completeProfile=s=>{const p=s.profiles?.fr1||{};return Boolean(String(p.franchiseName||'').trim()&&/^[6-9]\d{9}$/.test(String(p.mobile||'').trim())&&String(p.address||'').trim()&&/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(p.gst||'').toUpperCase().trim()));};
const serial=(prefix,items,start=0,digits=1)=>prefix+String(Math.max(start,...items.map(x=>Number(String(x.id||'').replace(/\D/g,''))||0))+1).padStart(digits,'0');
const find=(rows,id,entity)=>rows.find(x=>x.id===id)||bad(`${entity} not found`,404);
const product=(s,id)=>find(s.products,id,'Product');
const invoice=(s,id)=>find(s.invoices,id,'Invoice');
const inactive=i=>['Cancelled','Deleted','Refunded'].includes(i.status);
const returned=(s,i)=>s.returns.some(r=>r.invoiceId===i.id);
const hasUsedPoints=i=>!!i.pointUsed||i.items.some(it=>it.pointUsed||Number(it.pointUsedQty)>0);
const safeActive=i=>{if(inactive(i))bad('Invoice is cancelled or deleted',409);};
const returnedUnits=(s,i,pid)=>plus(s.returns.filter(r=>r.invoiceId===i.id&&r.productId===pid).map(r=>r.qty));
const companyPaid=(s,orderId)=>plus((s.companyDuesPayments||[]).filter(p=>p.orderId===orderId).map(p=>money(p.amount)));
const orderOutstanding=(s,o)=>Math.max(0,money(o.orderTotal||0)-money(o.payment||0)-companyPaid(s,o.id));
const replacementQty=(s,o,pid)=>plus(s.leakage.filter(c=>c.orderId===o.id&&c.productId===pid&&c.status!=='Void').map(c=>c.replaced||0));
const companyStockBalance=s=>{
 const setting=s.companyStock||{};
 if(setting.balance===undefined)return null;
 return rs(money(setting.balance));
};
const moveCompanyStock=(s,delta,source,ref,date,actor)=>{
 s.companyStock??={};s.companyStockMovements??=[];
 if(s.companyStock.balance===undefined)return;
 // Idempotent at source level. Separate orders and point actions have distinct immutable IDs.
 if(s.companyStockMovements.some(x=>x.source===source&&x.ref===ref))return;
 const updated=Math.round(Number(s.companyStock.balance)*100)+delta;
 if(Math.abs(updated)>1e12)bad('Company Stock balance limit exceeded');
 s.companyStock.balance=rs(updated);
 s.companyStockMovements.unshift({id:uid('CST'),source,ref,date,delta:rs(delta),balance:rs(updated),by:actor.name});
};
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
 const sale=rs(sumBy((s.payments||[]).filter(x=>x.type==='sale'))-sumBy((s.paymentReversals||[]).filter(x=>x.type==='sale'))-sumBy(s.distributorReturns||[]));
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
const cashBalance=s=>money(s.cashOpening||0)+plus((s.manualEntries||[]).filter(x=>x.mode==='Cash').map(x=>money(Math.abs(x.amount))*(x.amount<0?-1:1)))+plus(s.payments.filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus((s.paymentReversals||[]).filter(x=>x.mode==='Cash'&&!x.payoutId).map(x=>money(x.amount)))+plus((s.orderRefunds||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus(s.orders.filter(x=>x.paymentMode==='Cash').map(x=>money(x.payment||0)))-plus((s.companyDuesPayments||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus(s.returns.filter(x=>x.mode==='Cash'&&!x.reversalBacked).map(x=>money(x.amount||0)))+plus((s.advanceReceipts||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus((s.advanceReturns||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus((s.refundPayouts||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus((s.distributorReturns||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))-plus(s.transfers.map(x=>money(x.amount)))-plus((s.expenses||[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount)))+plus((s.expenses||[]).flatMap(x=>x.returns?.length?x.returns: x.returnMode?[{mode:x.returnMode,amount:x.returnAmount||0}]:[]).filter(x=>x.mode==='Cash').map(x=>money(x.amount||0)));
const bankBalance=s=>money(s.bankOpening||0)+plus((s.manualEntries||[]).filter(x=>x.mode==='Bank').map(x=>money(Math.abs(x.amount))*(x.amount<0?-1:1)))+plus(s.payments.filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus((s.paymentReversals||[]).filter(x=>x.mode==='Bank'&&!x.payoutId).map(x=>money(x.amount)))+plus((s.orderRefunds||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus(s.orders.filter(x=>x.paymentMode==='Bank').map(x=>money(x.payment||0)))-plus((s.companyDuesPayments||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus(s.returns.filter(x=>x.mode==='Bank'&&!x.reversalBacked).map(x=>money(x.amount||0)))+plus((s.advanceReceipts||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus((s.advanceReturns||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus((s.refundPayouts||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))-plus((s.distributorReturns||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))+plus(s.transfers.map(x=>money(x.amount)))-plus((s.expenses||[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount)))+plus((s.expenses||[]).flatMap(x=>x.returns?.length?x.returns: x.returnMode?[{mode:x.returnMode,amount:x.returnAmount||0}]:[]).filter(x=>x.mode==='Bank').map(x=>money(x.amount||0)));
const requireFunds=(s,mode,cents)=>{if(cents>(mode==='Cash'?cashBalance(s):bankBalance(s)))bad(`Insufficient ${mode} balance`)};
// Multi-UTR amounts are independent receipts; legacy single-UTR inputs stay supported.
const bankParts=payload=>{
 if(payload.bankPayments===undefined)return null;
 if(!Array.isArray(payload.bankPayments)||payload.bankPayments.length>50)bad('Invalid bank payment rows');
 return payload.bankPayments.map(p=>{const amount=money(p.amount);if(!amount)bad('Each bank payment must be positive');return {amount,utr:p.utr};});
};
const bankAmount=payload=>{const rows=bankParts(payload);if(rows===null)return money(payload.online||0);if(money(payload.online||0)>0)bad('Do not mix a single Bank amount with multiple Bank rows');return plus(rows.map(r=>r.amount));};
const receivePayments=(s,payload,invoiceId,customerId,type,cash,date)=>{
 const rows=bankParts(payload);
 if(rows!==null){
  // Preserve all-or-nothing behavior: executeCommand operates on a cloned workspace.
  payment(s,{invoiceId,customerId,type,cash,bank:0,date});
  for(const row of rows)payment(s,{invoiceId,customerId,type,cash:0,bank:row.amount,utr:row.utr,date});
 }else payment(s,{invoiceId,customerId,type,cash,bank:money(payload.online||0),utr:payload.utr,receipt:payload.receipt,date});
};
const payment=(s,{invoiceId,customerId,type,cash,bank,utr,receipt,date})=>{if(cash>0)s.payments.unshift({id:uid('pay'),invoiceId,customerId,date,amount:rs(cash),mode:'Cash',type,utr:'',receipt:'',at:new Date().toISOString(),status:'Active'});if(bank>0){const key=bankUTR(s,utr);s.payments.unshift({id:uid('pay'),invoiceId,customerId,date,amount:rs(bank),mode:'Bank',type,utr:key,receipt:typeof receipt==='string'?receipt.slice(0,200):'',at:new Date().toISOString(),status:'Active'})}};
const code4=()=>String(crypto.getRandomValues(new Uint16Array(1))[0]%10000).padStart(4,'0');
const issueInitialGrant=(target,at)=>{const key=crypto.randomUUID()+'-'+crypto.randomUUID();target.initialDeliveryGrant=key;target.initialDeliveryUntil=at+5*60*1000;return key;};
const statusOfInvoice=i=>i.items.every(x=>x.delivered===x.qty)?'Delivered':i.items.some(x=>x.delivered>0)?'Partially Delivered':'Pending';
const ownerOnly=['expense.add','expense.return','company.stock.set','mrp.convert','mrp.edit','mrp.refund','sale.refund','stock.adjust','cash.transfer','finance.opening','staff.create','staff.status','staff.mobile','staff.resetPassword','profile.update','settings.update','finance.manual','payment.correct','sale.edit','sale.void','order.void','order.edit','order.delete','purchase.edit','purchase.void','advance.return','stock.check'];
const managerActions=['customer.add','product.add','product.update','sale.create','mrp.create','mrp.receive','dues.receive','company.dues.receive','delivery.confirm','delivery.code.issue','order.create','purchase.receive','leakage.replace','return.create','points.mark','closing.create','stock.check','advance.receive','quotation.create','quotation.update',...ownerOnly.filter(x=>x==='profile.update')];
const cashierActions=['customer.add','sale.create','mrp.create','dues.receive','delivery.confirm','quotation.create','quotation.update'];
const OWNER_MANAGEMENT = new Set(['staff.create','staff.status','staff.permissions','staff.mobile','staff.resetPassword']);
export function allowed(role,action,grants=null){
 if(role==='owner')return true;
 if(action==='stock.adjust')return Array.isArray(grants)&&(grants.includes('stock.adjust')||grants.includes('stock.software.adjust'));
 if(action==='stock.software.adjust')return Array.isArray(grants)&&grants.includes(action);
 if(OWNER_MANAGEMENT.has(action))return false;
 if(Array.isArray(grants))return grants.includes(action)||(action==='finance.manual'&&['finance.addCash','finance.addBank','finance.adjustCash','finance.adjustBank'].some(g=>grants.includes(g)));
 if(role==='manager')return managerActions.includes(action);
 if(role==='cashier')return cashierActions.includes(action);
 return false;
}
export const balanceFor=(s)=>({cash:rs(cashBalance(s)),bank:rs(bankBalance(s))});
export function executeCommand(original,action,payload,actor,at=Date.now()){
 if(!allowed(actor.role,action,actor.permissions??null))bad('You do not have permission for this action',403);
 if(action==='stock.adjust'&&actor.role!=='owner'){const software=payload?.stockType==='software',needed=software?'stock.software.adjust':'stock.adjust';if(!actor.permissions?.includes(needed))bad('No permission to adjust selected stock type',403);}
 if(!payload||typeof payload!=='object'||Array.isArray(payload))bad('Invalid payload');
 const s=structuredClone(original),date=dateIST(at);s.expenses??=[];s.audit??=[];s.stockChecks??=[];s.companyDuesPayments??=[];s.advanceReceipts??=[];s.advanceAllocations??=[];s.advanceReturns??=[];s.refundPayouts??=[];s.pointUsageEvents??=[];s.mrpBills??=[];s.distributorReturns??=[];
 let detail='',result={};
 if(['sale.create','mrp.create'].includes(action)&&!completeProfile(s))bad('Create your profile: Franchise Name, valid Mobile, Address and GST Number are required before invoice creation',409);
 switch(action){
 case 'expense.add':{
   const name=str(payload.name,150),reason=str(payload.reason,500),amount=money(payload.amount),mode=payload.mode;
   if(amount<=0||!['Cash','Bank'].includes(mode))bad('Enter a positive expense and Cash/Bank method');
   requireFunds(s,mode,amount);const r={id:serial('EXP-',s.expenses,0,4),name,reason,amount:rs(amount),mode,date,at:new Date(at).toISOString(),status:'Pending',createdBy:actor.name};s.expenses.unshift(r);result={expenseId:r.id};detail=`Expense ${r.id} ${r.amount} ${mode}`;break;
 }
 case 'expense.return':{
   const r=find(s.expenses,str(payload.expenseId,120),'Expense');
   if(r.status==='Returned')bad('This expense has already been returned',409);
   if(!['Cash','Bank'].includes(payload.mode))bad('Select return account');
   const previous=money(r.returnAmount||0),remaining=money(r.amount)-previous;
   if(remaining<=0)bad('Expense has no remaining return amount',409);
   const amount=payload.returnType==='All'||payload.amount===undefined?remaining:money(payload.amount);
   if(amount<=0||amount>remaining)bad(`Return amount must be above zero and no more than remaining ${rs(remaining)}`,409);
   const ev={id:uid('EXR'),amount:rs(amount),mode:payload.mode,date,at:new Date(at).toISOString(),by:actor.name};
   r.returns??=(previous?[{id:uid('EXR-LEGACY'),amount:rs(previous),mode:r.returnMode||r.mode,date:r.returnDate||r.date,at:r.returnedAt||r.at,by:r.returnedBy||''}]:[]);
   r.returns.push(ev);r.returnAmount=rs(previous+amount);r.returnMode=payload.mode;r.returnDate=date;r.returnedAt=ev.at;r.returnedBy=actor.name;
   r.status=amount===remaining?'Returned':'Pending';detail=`Expense ${r.id} returned ${rs(amount)} to ${payload.mode}; remaining ${rs(remaining-amount)}`;result={expenseId:r.id,returnId:ev.id,remaining:rs(remaining-amount)};break;
 }
 case 'company.stock.set':{bad('Manual Company Stock balance has been retired; use product-wise Company Software Stock',410);
  const amount=money(payload.balance);
  s.companyStock??={};s.companyStockMovements??=[];
  const was=s.companyStock.balance;
  s.companyStock.balance=rs(amount);
  s.companyStockMovements.unshift({id:uid('CST'),source:'manual-set',ref:uid('SET'),date,delta:was===undefined?rs(amount):rs(amount-Math.round(Number(was)*100)),balance:rs(amount),by:actor.name});
  detail=`Company Stock ${was===undefined?'set':'edited'} to ${rs(amount)}`;result={balance:rs(amount)};break;
 }
 case 'customer.add':{
  const name=str(payload.name),mobile=str(payload.mobile,15);if(!/^\d{10}$/.test(mobile))bad('Customer mobile must be 10 digits');if(s.customers.some(x=>x.mobile===mobile))bad('Customer mobile already exists',409);
  const c={id:uid('cu'),name,mobile,address:str(payload.address||'',500,false),distributorId:str(payload.distributorId||'',80,false)};s.customers.push(c);detail=`Customer ${name}`;result={customerId:c.id};break;
 }
 case 'product.add':{
  const name=str(payload.name),sale=money(payload.sale),purchase=money(payload.purchase||0),stock=whole(payload.stock||0),min=whole(payload.min||0),pointType=payload.pointType||'None',mrp=money(payload.mrp??payload.sale);if(!mrp)bad('MRP price must be positive');if(!sale)bad('Product sale price must be positive');if(!['None','SP','BV','PV'].includes(pointType))bad('Invalid point type');const pointValue=num(payload.pointValue||0,1000000);
  const softwareStock=whole(payload.softwareStock??0);const p={id:uid('p'),name,sale:rs(sale),mrp:rs(mrp),purchase:rs(purchase),pointType,pointValue:pointType==='None'?0:pointValue,sp:pointType==='SP'?pointValue:0,bv:pointType==='BV'?pointValue:0,pv:pointType==='PV'?pointValue:0,stock,softwareStock,softwareStockInitialized:true,min};s.products.push(p);detail=`Product ${name}; opening stock ${stock}`;result={productId:p.id};break;
 }
 case 'product.update':{
  const p=find(s.products,str(payload.productId,120),'Product');
  const name=str(payload.name),sale=money(payload.sale),purchase=money(payload.purchase??0),mrp=money(payload.mrp??p.mrp??payload.sale);
  const min=whole(payload.min??p.min??0),pointType=payload.pointType||'None';
  if(!sale)bad('Product sale price must be positive');
  if(!['None','SP','BV','PV'].includes(pointType))bad('Invalid point type');
  const pointValue=num(payload.pointValue||0,1000000);
  // Product ID and physical stock MUST remain unchanged. Historical invoice line
  // price/points are snapshots and are not recalculated by master edits.
  Object.assign(p,{name,sale:rs(sale),mrp:rs(mrp),purchase:rs(purchase),min,pointType,
    pointValue:pointType==='None'?0:pointValue,
    sp:pointType==='SP'?pointValue:0,bv:pointType==='BV'?pointValue:0,pv:pointType==='PV'?pointValue:0});
  if(!p.softwareStockInitialized && Object.hasOwn(payload,'softwareStock')){p.softwareStock=whole(payload.softwareStock);p.softwareStockInitialized=true;}
  else if(p.softwareStockInitialized && Object.hasOwn(payload,'softwareStock'))bad('Software opening stock already initialized; use stock adjustment',409);
  detail=`Product ${p.id} updated (${name}); physical stock unchanged ${p.stock}`;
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
 case 'mrp.create':{
  const name=str(payload.customerName),mobile=str(payload.mobile,15);
  if(!/^\d{10}$/.test(mobile))bad('Customer mobile must be 10 digits');
  const lines=asItems(s,payload.items),discount=num(payload.discountPercent||0,100);
  const priced=lines.map(x=>{const p=product(s,x.productId);const dp=money(p.sale),mrp=money(p.mrp??p.sale);if(!dp||!mrp)bad('Product DP and MRP must be positive');return {...x,price:rs(mrp),dpPrice:rs(dp),mrpPrice:rs(mrp),pointType:p.pointType||'None',pointValue:p.pointValue||0,delivered:0,pointUsed:false};});
  const mrpTotal=plus(priced.map(x=>money(x.mrpPrice)*x.qty));
  const finalTotal=Math.round(mrpTotal*(100-discount)/100),dpTotal=plus(priced.map(x=>money(x.dpPrice)*x.qty));
  const cash=money(payload.cash||0),bank=bankAmount(payload);
  if(cash+bank>finalTotal)bad('MRP payment exceeds discounted bill');
  if(finalTotal<dpTotal)bad('Discounted MRP total cannot be below DP total',409);
  let c=s.customers.find(x=>x.mobile===mobile);
  if(c){c.name=name;c.address=str(payload.address||'',500,false);c.distributorId=str(payload.distributorId||'',80,false)}
  else{c={id:uid('cu'),name,mobile,address:str(payload.address||'',500,false),distributorId:str(payload.distributorId||'',80,false)};s.customers.push(c)}
  const no=serial('MRP-',s.mrpBills,0,3),record={id:no,date,createdAt:new Date(at).toISOString(),customerId:c.id,distributorName:str(payload.distributorName||'',160,false),distributorMobile:str(payload.distributorMobile||'',15,false),items:priced,mrpTotal:rs(mrpTotal),discountPercent:discount,discountAmount:rs(mrpTotal-finalTotal),total:rs(finalTotal),dpTotal:rs(dpTotal),paid:rs(cash+bank),status:'Active',deliveryCode:code4()};
  const initialDeliveryGrant=issueInitialGrant(record,at);s.mrpBills.unshift(record);
  if(cash||bank)receivePayments(s,payload,no,c.id,'sale',cash,date);
  detail=`MRP bill ${no} saved ${rs(finalTotal)}, DP ${rs(dpTotal)}, stock unchanged`;result={mrpBillId:no,initialDeliveryGrant};break;
 }
 case 'mrp.edit':{
  const m=find(s.mrpBills,str(payload.mrpBillId,120),'MRP Bill');
  if(m.status!=='Active'||m.convertedInvoiceId)bad('Only an active unconverted MRP bill can be edited',409);
  if(m.items.some(x=>Number(x.delivered||0)>0))bad('Delivered MRP products cannot be edited; reconcile delivered products first',409);
  if(hasUsedPoints(m))bad('MRP bill with used points cannot be edited',409);
  const lines=asItems(s,payload.items),discount=num(payload.discountPercent||0,100);
  const priced=lines.map(x=>{const p=product(s,x.productId),dp=money(p.sale),mrp=money(p.mrp??p.sale);return {...x,price:rs(mrp),dpPrice:rs(dp),mrpPrice:rs(mrp),pointType:p.pointType||'None',pointValue:p.pointValue||0,delivered:0,pointUsed:false};});
  const gross=plus(priced.map(x=>money(x.mrpPrice)*x.qty));
  const total=Math.round(gross*(100-discount)/100),dpTotal=plus(priced.map(x=>money(x.dpPrice)*x.qty));
  if(total<dpTotal)bad('MRP discounted total cannot be lower than DP total',409);
  if(total<money(m.paid))bad('New amount is below received payment; refund/reconcile before editing',409);
  m.items=priced;m.mrpTotal=rs(gross);m.discountPercent=discount;m.discountAmount=rs(gross-total);m.total=rs(total);m.dpTotal=rs(dpTotal);m.updatedAt=new Date(at).toISOString();
  detail=`MRP ${m.id} revised total ${rs(total)} with preserved receipts`;result={mrpBillId:m.id};break;
 }
 case 'mrp.refund':{
  const m=find(s.mrpBills,str(payload.mrpBillId,120),'MRP Bill');
  if(m.status!=='Active'||m.convertedInvoiceId)bad('Converted or previously refunded MRP bill cannot be refunded',409);
  const event=refundEntireInvoice(s,m,payload,actor,at,date,'Refunded');
  detail=`MRP ${m.id} full refund ${event.amount}, delivered pieces restored, payment reversed`;
  result={mrpBillId:m.id,refundId:event.id,received:event.amount};break;
 }
 case 'mrp.receive':{
  const m=find(s.mrpBills,str(payload.mrpBillId,120),'MRP Bill');if(m.status==='Converted')bad('Converted MRP bill cannot receive more payments',409);
  const cash=money(payload.cash||0),bank=bankAmount(payload),amt=cash+bank;
  if(!amt||amt>money(m.total)-money(m.paid))bad('Payment exceeds MRP bill outstanding');
  receivePayments(s,payload,m.id,m.customerId,'sale',cash,date);m.paid=rs(money(m.paid)+amt);
  detail=`MRP bill ${m.id} received ${rs(amt)}; not yet converted`;result={mrpBillId:m.id};break;
 }
 case 'mrp.convert':{
  const m=find(s.mrpBills,str(payload.mrpBillId,120),'MRP Bill');if(m.status==='Converted'||m.convertedInvoiceId)bad('MRP bill already converted',409);
  if(m.status!=='Active')bad('MRP bill is not active',409);
  const received=money(m.paid),dp=money(m.dpTotal),refund=received-dp;
  if(refund<0)bad(`Receive additional ${rs(-refund)} before conversion`,409);
  // Outstanding MRP dues are not counted as paid; conversion is permitted once actual cash received covers DP.
  // Outstanding customer MRP balance is closed on conversion (not collected or entered as a receipt).
  const mode=payload.returnMode||'Cash';if(!['Cash','Bank'].includes(mode))bad('Select refund mode Cash or Bank');
  if(refund)requireFunds(s,mode,refund);
  const no=serial('INV-',s.invoices);
  const lines=m.items.map(it=>({productId:it.productId,qty:it.qty,price:it.dpPrice,pointType:it.pointType,pointValue:it.pointValue,delivered:it.delivered,pointUsed:false,pointId:'',pointPerson:'',pointUsedAt:''}));
  const sale={id:no,customerId:m.customerId,date,items:lines,total:rs(dp),paid:rs(dp),advanceApplied:0,pointUsed:false,pointId:'',pointUsedAt:'',pointPerson:'',createdAt:new Date(at).toISOString(),deliveryCode:m.deliveryCode,sourceMrpBillId:m.id,status:'Active'};
  s.invoices.unshift(sale);
  // Move original cash receipts to DP sale; no second receipt is created.
  for(const p of s.payments.filter(p=>p.invoiceId===m.id)){p.originalMrpBillId=m.id;p.invoiceId=no;}
  for(const d of s.deliveryHistory.filter(d=>d.invoiceId===m.id)){d.originalMrpBillId=m.id;d.invoiceId=no;}
  if(refund)s.distributorReturns.unshift({id:uid('DRET'),mrpBillId:m.id,invoiceId:no,date,at:new Date(at).toISOString(),amount:rs(refund),mode,by:actor.name,kind:'MRP_DP_DISTRIBUTOR_RETURN'});
  m.status='Converted';m.convertedInvoiceId=no;m.convertedAt=new Date(at).toISOString();m.refundAmount=rs(refund);m.refundMode=refund?mode:'';m.uncollectedDuesAtConversion=rs(Math.max(0,money(m.total)-received));
  delete m.initialDeliveryGrant;delete m.initialDeliveryUntil;
  detail=`MRP ${m.id} converted to ${no}; DP ${rs(dp)}, distributor return ${rs(refund)} ${mode}, no duplicate stock or receipt`;result={invoiceId:no,mrpBillId:m.id,refundAmount:rs(refund)};break;
 }
 case 'sale.create':{
  const name=str(payload.customerName),mobile=str(payload.mobile,15);if(!/^\d{10}$/.test(mobile))bad('Customer mobile must be 10 digits');const lines=asItems(s,payload.items);
  const priced=lines.map(x=>{const p=product(s,x.productId);return {...x,price:p.sale,pointType:p.pointType||'None',pointValue:p.pointValue||0,delivered:0,pointUsed:false,pointId:'',pointPerson:'',pointUsedAt:''}});
  const total=plus(priced.map(x=>money(x.price)*x.qty));const cash=money(payload.cash||0),bank=bankAmount(payload);const advanceLines=Array.isArray(payload.advances)?payload.advances:[];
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
  receivePayments(s,payload,no,c.id,'sale',cash,date);
  const newInvoice={id:no,customerId:c.id,date,items:priced,total:rs(total),paid:rs(cash+bank+advanceAmount),advanceApplied:rs(advanceAmount),pointUsed:false,pointId:'',pointUsedAt:'',pointPerson:'',createdAt:new Date(at).toISOString(),deliveryCode:code4(),status:'Active'};const initialDeliveryGrant=issueInitialGrant(newInvoice,at);s.invoices.unshift(newInvoice);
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
  const cash=money(payload.cash||0),bank=bankAmount(payload);
  if(cash+bank>newTotal-retainedPaid)bad('Additional payment exceeds revised invoice dues');
  if(cash+bank)receivePayments(s,payload,i.id,i.customerId,'sale',cash,date);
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
  const i=invoice(s,payload.invoiceId),cash=money(payload.cash||0),bank=bankAmount(payload),amt=cash+bank;safeActive(i);
  if(amt<=0||amt>money(i.total)-money(i.paid))bad('Dues payment exceeds pending amount');receivePayments(s,payload,i.id,i.customerId,'dues',cash,date);i.paid=rs(money(i.paid)+amt);detail=`${i.id} dues collected ${rs(amt)}`;break;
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
 case 'delivery.confirm':{
  const i=s.invoices.find(x=>x.id===payload.invoiceId)||(s.mrpBills||[]).find(x=>x.id===payload.invoiceId);if(!i)bad('Invoice not found',404);safeActive(i);
  if(i.status==='Converted')bad('Use linked DP Sale Invoice for further delivery',409);
  const immediate=!!i.initialDeliveryGrant&&payload.initialDeliveryGrant===i.initialDeliveryGrant&&at<=i.initialDeliveryUntil;
  if(!immediate){if(!/^\d{4}$/.test(String(payload.deliveryCode||''))||payload.deliveryCode!==i.deliveryCode)bad('Enter the correct 4-digit Invoice Delivery Code',403);}
  if(!i.deliveryCode)bad('Delivery code not issued for this legacy invoice. Ask owner to issue it first.',409);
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
  const deliveryOperationId=uid('DOP');if(immediate){delete i.initialDeliveryGrant;delete i.initialDeliveryUntil;}
  lines.forEach(l=>{if(!l.qty)return;l.item.delivered+=l.qty;product(s,l.item.productId).stock-=l.qty;s.deliveryHistory.unshift({id:uid('DEL'),deliveryOperationId,date,at:new Date(at).toISOString(),recipientName:l.recipient,invoiceId:i.id,productId:l.item.productId,qty:l.qty,by:actor.name,proofType:payload.proofConfirmed===true?'Staff-attested receiver confirmation':'Legacy staff confirmation'})});
  detail=`${i.id} delivered ${plus(lines.map(x=>x.qty))} units; ${statusOfInvoice(i)}`;break;
 }
 case 'delivery.code.issue':{
  const i=invoice(s,str(payload.invoiceId,100));safeActive(i);if(i.deliveryCode)bad('Delivery code already issued',409);i.deliveryCode=code4();detail=`Delivery code issued for legacy invoice ${i.id}`;result={invoiceId:i.id};break;
 }
 case 'order.create':{
  const companyName=str(payload.companyName),companyMobile=str(payload.companyMobile,15);if(!/^\d{10}$/.test(companyMobile))bad('Company mobile must be 10 digits');const lines=asItems(s,payload.items);const total=plus(lines.map(x=>money(product(s,x.productId).purchase)*x.qty));const pay=money(payload.payment||0),mode=payload.mode||'Bank';if(!['Cash','Bank'].includes(mode))bad('Invalid payment mode');if(pay>total)bad('Order payment exceeds order total');requireFunds(s,mode,pay);
  const utr=mode==='Bank'&&pay>0?bankUTR(s,payload.utr||payload.reference):'';
  for(const l of lines){const p=product(s,l.productId);if(p.softwareStockInitialized)p.softwareStock=whole(Number(p.softwareStock||0)+l.qty);}
  const no=serial('PO-',s.orders);s.orders.unshift({id:no,utr,date,status:'Ordered',companyName,companyMobile,companyEmail:str(payload.companyEmail||'',190,false),companyAddress:str(payload.companyAddress||'',500,false),companyInvoice:'',paymentMode:mode,payment:rs(pay),softwareStockCounted:true,orderTotal:rs(total),items:lines.map(x=>({productId:x.productId,ordered:x.qty,price:product(s,x.productId).purchase,good:0,leakage:0,missing:x.qty}))});detail=`${no} order ${rs(total)}, paid ${rs(pay)}`;result={orderId:no};break;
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
  // Reconcile order-created software quantities; never adjust physical stock here.
  const priorOrder=original.orders.find(v=>v.id===o.id);const beforeById=new Map(((priorOrder?.softwareStockCounted)?priorOrder.items:[]).map(x=>[x.productId,x.ordered]));
  for(const pid of new Set([...beforeById.keys(),...o.items.map(x=>x.productId)])){const p=product(s,pid);if(!p.softwareStockInitialized)continue;const nextQty=o.items.find(x=>x.productId===pid)?.ordered||0;const revised=p.softwareStock+nextQty-(beforeById.get(pid)||0);if(revised<0)bad('Company Software Stock is below the revised order quantity',409);p.softwareStock=whole(revised);}
  o.softwareStockCounted=true;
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
  for(const line of (o.softwareStockCounted?o.items:[])){const p=product(s,line.productId);if(!p.softwareStockInitialized)continue;if(p.softwareStock<line.ordered)bad('Insufficient Company Software Stock to delete this order',409);p.softwareStock-=line.ordered;}
  // Original purchase-order payments are OUTFLOWS. Those already reduced Cash/Bank.
  // Thus a real supplier refund is an INFLOW (credit); deducting again would double debit.
  if(total && payload.supplierRefundReceived!==true)
    bad('Paid order: confirm actual supplier refund received before deleting; no cash/bank is changed yet.',409);
  s.orderRefunds??=[];
  for(const p of original)s.orderRefunds.unshift({id:uid('ORF'),orderId:o.id,originalPaymentId:p.id,
    source:p.source,mode:p.mode,amount:p.amount,date,at:new Date(at).toISOString(),by:actor.name,
    reference:str(payload.refundReference||'',200,false),reason:'Supplier refunded original order payment'});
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
   printing:{invoiceTheme:['primary','copper','cobalt','plum','sand','teal','emerald','navy'],saleFormat:['A4','58mm','80mm','A4 Standard','A4 Detailed','A4 Minimal','Thermal Compact 58mm','Thermal Compact 80mm','Thermal Detailed 80mm'],quotationFormat:['A4','58mm','80mm'],purchaseFormat:['A4','58mm','80mm'],duesFormat:['A4','58mm','80mm'],deliveryFormat:['A4','58mm','80mm'],returnFormat:['A4','58mm','80mm'],showLogo:[true,false],showAddress:[true,false],showGST:[true,false],showMobile:[true,false],showPoints:[true,false],showFooter:[true,false],fontSize:[10,11,12,13,14],copies:[1,2,3],receiptFooter:'string'},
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
 case 'stock.adjust':{
  const p=product(s,payload.productId),count=whole(payload.count),reason=str(payload.reason,500);const software=payload.stockType==='software';if(!['physical','software',undefined].includes(payload.stockType))bad('Invalid stock type');if(software&&!p.softwareStockInitialized)bad('Initialize Company Software Stock first',409);const key=software?'softwareStock':'stock';const old=p[key];p[key]=count;s.adjustments.unshift({id:uid('ADJ'),date,productId:p.id,stockType:software?'software':'physical',before:old,after:count,reason,by:actor.name});detail=`${p.name} ${key}: ${old} → ${count}; ${reason}`;break;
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
  const selections=Array.isArray(payload.quantities)?payload.quantities:
    (Array.isArray(payload.productIds)?payload.productIds.map(productId=>({productId,qty:null})):[]);
  if(!selections.length||selections.length>70)bad('Choose products and quantities to use');
  const unique=new Set(),eventLines=[],eventId=uid('PTUSE');
  for(const chosen of selections){
   const pid=str(chosen.productId,120);
   if(unique.has(pid))bad('Duplicate selected product');unique.add(pid);
   const line=i.items.find(x=>x.productId===pid);
   if(!line||line.pointType==='None'||!Number(line.pointValue))bad('Selected product has no points');
   const previous=line.pointUsed?line.qty:whole(line.pointUsedQty||0);
   const remaining=line.qty-previous;
   const qty=chosen.qty===null?remaining:whole(chosen.qty);
   if(qty<=0||qty>remaining||i.pointUsed)bad('Use Qty must be positive and cannot exceed pending qty',409);
   const stockProduct=product(s,pid),softwareQty=stockProduct.softwareStockInitialized?whole(stockProduct.softwareStock||0):0;
   if(softwareQty<qty)bad(`Company Software Stock insufficient for ${stockProduct.name}. Available: ${softwareQty} pcs; requested: ${qty} pcs`,409);
   line.pointUsedQty=previous+qty;line.pointUsed=line.pointUsedQty===line.qty;
   line.pointId=pointId;line.pointPerson=personName;line.pointUsedAt=new Date(at).toISOString();line.pointUsageId=eventId;
   eventLines.push({productId:pid,productName:product(s,pid).name,qty,price:line.price,amount:rs(money(line.price)*qty),pointType:line.pointType,pointValue:line.pointValue,points:Number(line.pointValue||0)*qty});
  }
  i.pointUsed=i.items.filter(x=>x.pointType!=='None'&&Number(x.pointValue)>0).every(x=>x.pointUsed);
  i.pointId=i.pointUsed?pointId:'';i.pointPerson=personName;i.pointUsedAt=new Date(at).toISOString();
  const amount=plus(eventLines.map(l=>money(l.amount)));
  s.pointUsageEvents.unshift({id:eventId,invoiceId:i.id,date,at:new Date(at).toISOString(),pointId,personName,products:eventLines,amount:rs(amount),points:plus(eventLines.map(l=>l.points)),by:actor.name});
  for(const l of eventLines){const p=product(s,l.productId);if(!p.softwareStockInitialized||p.softwareStock<l.qty)bad(`Company Software Stock insufficient for ${p.name}. Available: ${p.softwareStockInitialized?p.softwareStock:0} pcs`,409);p.softwareStock-=l.qty;}
  // Legacy manual financial Company Stock balance is obsolete as of 19 Nov.
  // Calculated software-stock valuation comes from product records.

  result={pointUsageId:eventId};detail=`${i.id} points used by ${personName} for ${eventLines.length} products on ${pointId}`;break;
 }
 case 'closing.create':{
  if(payload.actual===''||payload.actual===undefined||payload.actual===null)bad('Enter actual counted cash amount');
  const actual=money(payload.actual),expected=cashBalance(s);if(actual!==expected&&!String(payload.reason||'').trim())bad('Cash difference reason required');if(s.closings.some(x=>x.date===date))bad('Today cash closing already exists',409);s.closings.unshift({id:uid('CLS'),date,expected:rs(expected),actual:rs(actual),difference:rs(actual-expected),reason:str(payload.reason||'',500,false),by:actor.name});detail=`Closing expected ${rs(expected)} actual ${rs(actual)}`;break;
 }
 case 'profile.update':{
  const franchiseName=str(payload.franchiseName,200),address=str(payload.address,500),mobile=str(payload.mobile,20),gst=str(payload.gst,30).toUpperCase();
  if(!/^[6-9]\d{9}$/.test(mobile))bad('Enter valid 10-digit mobile number');
  if(!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gst))bad('Enter a valid GST number');
  const signature=payload.signature===undefined?(s.profiles?.fr1?.signature||''):(payload.signature===null?'':(typeof payload.signature==='string'&&(/^\/api\/files\/[0-9a-f-]{36}$/i.test(payload.signature)||payload.signature==='')?payload.signature:undefined));
  if(signature===undefined)bad('Invalid authorised signature');
  const franchiseId='fr1';s.profiles??={};s.profiles[franchiseId]={franchiseName,ownerName:str(payload.ownerName||s.profiles[franchiseId]?.ownerName||'',160,false),address,gst,mobile,email:str(payload.email||'',190,false),logo:(typeof payload.logo==='string'&&payload.logo.length<=450000?payload.logo:s.profiles[franchiseId]?.logo||''),signature};detail=`Updated franchise profile`;break;
 }
 case 'finance.opening':{
  if(s.payments.length||s.orders.length||s.transfers.length||s.returns.length)bad('Opening balances locked after first financial transaction');s.cashOpening=rs(money(payload.cash));s.bankOpening=rs(money(payload.bank));detail=`Opening funds cash ${s.cashOpening} bank ${s.bankOpening}`;break;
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
