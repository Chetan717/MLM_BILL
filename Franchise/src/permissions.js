// Authoritative Menu > Submenu > Action permission catalog.
// A null permissions list means a legacy staff login keeps its original role defaults.
export const STAFF_PERMISSION_TREE = [
 {menu:'Sale',submenus:[
   {name:'New Sale',page:'New Sale',actions:[['Create Invoice','sale.create'],['Edit Invoice','sale.edit']]},
   {name:'New Sale MRP',page:'New Sale MRP',actions:[['Create MRP Bill','mrp.create'],['Receive MRP Payment','mrp.receive']]},
   {name:'MRP Bill List',page:'MRP Bill List',actions:[['View MRP Bills','view.sale'],['Convert to DP Sale','mrp.convert'],['Edit MRP Bill','mrp.edit'],['Full MRP Refund','mrp.refund']]},
   {name:'Sale List',page:'Sale List',actions:[['View Invoices','view.sale'],['Edit Invoice','sale.edit'],['Refund Full Invoice','sale.refund']]},
   {name:'Quotation',page:'Quotation',actions:[['View Quotations','view.quotation'],['Create Quotation','quotation.create'],['Edit Quotation','quotation.update'],['Delete Quotation','quotation.delete'],['Convert To Sale','sale.create']]},
   {name:'Customer History',page:'Customer History',actions:[['View Customer Ledger','view.customer'],['Add Customer','customer.add']]}]},
 {menu:'Product',submenus:[
   {name:'Add Product',page:'Add Product',actions:[['Create Product','product.add'],['Edit Product','product.update']]},
   {name:'Product Delivery',page:'Product Delivery',actions:[['View Delivery','view.delivery'],['Confirm Delivery','delivery.confirm'],['Issue Legacy Code','delivery.code.issue']]},
   {name:'Pending Product Delivery',page:'Pending Product Delivery',actions:[['View Pending Delivery','view.delivery'],['Confirm Delivery','delivery.confirm'],['Issue Legacy Code','delivery.code.issue']]},
   {name:'Return / Refund / Exchange',page:'Return / Refund / Exchange',actions:[['View Returns','view.return'],['Full Invoice Return','sale.refund']]}]},
 {menu:'Purchase',submenus:[
   {name:'New Order',page:'New Order',actions:[['Create Order','order.create']]},
   {name:'Order List',page:'Order List',actions:[['View Orders','view.order'],['Edit Order','order.edit'],['Receive Stock','purchase.receive'],['Delete Order','order.delete']]},
   {name:'Purchase List',page:'Purchase List',actions:[['View Purchases','view.purchase'],['Correct Purchase','purchase.edit']]}]},
 {menu:'Stock',submenus:[
   {name:'Stock',page:'Stock',actions:[['View Stock','view.stock']]},
   {name:'Low Alert Stock',page:'Low Stock Alert',actions:[['View Alerts','view.stock']]},
   {name:'Adjust Stock',page:'Adjust Stock',actions:[['View Stock','view.stock'],['Adjust Physical Stock','stock.adjust'],['Adjust Company Software Stock','stock.software.adjust']]},
   {name:'Stock Check',page:'Stock Check',actions:[['View Check History','view.stock'],['Create Stock Check','stock.check']]},
   {name:'Leakage Claim',page:'Leakage Claims',actions:[['View Leakage','view.leakage'],['Receive Replacement','leakage.replace']]}]},
 {menu:'Payment',submenus:[
   {name:'Advance Payment Received',page:'Advance Payment Received',actions:[['View Advances','view.advance'],['Receive Advance','advance.receive'],['Return Advance','advance.return']]},
   {name:'Customer Dues',page:'Customer Dues',actions:[['View Dues','view.dues'],['Receive Dues','dues.receive']]},
   {name:'Company Dues',page:'Company Dues',actions:[['View Company Dues','view.companydue'],['Pay Company Dues','company.dues.receive']]},
   {name:'Cash & Bank',page:'Cash & Bank',actions:[['View Cash/Bank','view.finance'],['Transfer Cash to Bank','cash.transfer'],['Add Cash','finance.addCash'],['Add Bank','finance.addBank'],['Adjust Cash','finance.adjustCash'],['Adjust Bank','finance.adjustBank'],['Correct Payment','payment.correct']]},
   {name:'Daily Cash Closing',page:'Daily Cash Closing',actions:[['View Closings','view.closing'],['Close Cash','closing.create']]}]},
 {menu:'Expense',submenus:[{name:'Add Expense',page:'Add Expense',actions:[['Add Expense','expense.add']]},{name:'Expense List',page:'Expense List',actions:[['View Expenses','view.expense'],['Return Expense','expense.return']]}]},
 {menu:'Other',submenus:[
   {name:'Invoice Point',page:'Pending Point',actions:[['View Pending Points','view.points'],['Mark Points Used','points.mark']]},
   {name:'Approved Point List',page:'Approved Point List',actions:[['View Approved Points','view.points']]},
   {name:'Required Stock',page:'Required Stock',actions:[['View Required Stock','view.points'],['Access with Mark Points','points.mark']]},
   {name:'Audit History',page:'Audit History',actions:[['View Audit','view.audit']]},
   {name:'Reports',page:'Reports',actions:[['View Reports','view.reports']]},
   {name:'Settings',page:'Settings',actions:[['View Settings','view.settings'],['Change Settings','settings.update']]},
   {name:'My Profile',page:'My Profile',actions:[['View Profile','view.profile'],['Update Profile','profile.update']]},
   {name:'WhatsApp Connection',page:'WhatsApp Connection',actions:[['View WhatsApp','view.whatsapp']]}]}
];
export const STAFF_GRANTABLE_ACTIONS = Object.freeze([...new Set(STAFF_PERMISSION_TREE.flatMap(g=>g.submenus.flatMap(s=>s.actions.map(a=>a[1]))))]);
export function normalizeStaffGrants(grants){
 if(!Array.isArray(grants)||grants.length>STAFF_GRANTABLE_ACTIONS.length)throw new Error('Invalid staff permissions');
 const all=new Set(STAFF_GRANTABLE_ACTIONS);
 if(grants.some(g=>typeof g!=='string'||!all.has(g)))throw new Error('Unsupported staff permission');
 return [...new Set(grants)];
}
export function pageGrants(page){return [...new Set(STAFF_PERMISSION_TREE.flatMap(g=>g.submenus.filter(s=>s.page===page).flatMap(s=>s.actions.map(a=>a[1]))))]};
