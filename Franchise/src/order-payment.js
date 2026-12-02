/** Order edit: never charge money that was paid previously. */
export function orderPaymentSummary(order, items, products = [], companyDuesPayments = []) {
  const price = id => Number(products.find(p=>p.id===id)?.purchase||0);
  const byId = new Map((order?.items||[]).map(x=>[x.productId,x]));
  const total = Math.round((items||[]).reduce((sum,it)=>sum +
    (Number(byId.get(it.productId)?.price ?? price(it.productId))) * (Number(it.qty)||0),0)*100)/100;
  const paidOnOrder = Number(order?.payment||0);
  const laterPaid = (companyDuesPayments||[]).filter(p=>p.orderId===order?.id)
    .reduce((sum,p)=>sum+Number(p.amount||0),0);
  const alreadyPaid = Math.round((paidOnOrder+laterPaid)*100)/100;
  return {total,alreadyPaid,due: Math.max(0,Math.round((total-alreadyPaid)*100)/100)};
}

/** Real paid amount including successful Company Dues receipts (never count original payment twice). */
export function orderPaidAmount(order, companyDuesPayments=[]){
  const original=Number(order?.payment||0);
  const valid=(companyDuesPayments||[]).filter(p=>p.orderId===order?.id && !['Cancelled','Deleted','Refunded','Failed'].includes(p.status));
  return Math.round((original+valid.reduce((sum,p)=>sum+Number(p.amount||0),0))*100)/100;
}
/** Received value for one purchase invoice, never the entire original company order. */
export function purchaseReceivedAmount(purchase,products=[]){
  return Math.round((purchase?.items||[]).reduce((sum,it)=>{
    const price=Number(it.price??products.find(p=>p.id===it.productId)?.purchase??0);
    return sum+(Number(it.good||0)+Number(it.leakage||0))*price;
  },0)*100)/100;
}
