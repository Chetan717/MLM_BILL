/** The URL is a capability token. Avoid analytics, external preview or query-string PII. */
export const invoiceUrl=(origin,token)=>{
 if(!/^https?:\/\//.test(String(origin))||!/^[A-Za-z0-9_-]{43}$/.test(String(token)))throw new Error('Invalid invoice link');
 return `${new URL(origin).origin}/invoice/${token}`;
};
export const invoiceShareMessage=(record,url,businessName='Franchise')=>{
 const lookup=label=>(record.fields||[]).find(([key])=>String(key).toLowerCase()===label.toLowerCase())?.[1]||'—';
 const products=(record.lines||[]).map(p=>'• '+p.label+' — '+p.detail).join('\n');
 return `Namaste ${record.contact||'Customer'},\n\n${businessName} se aapka invoice taiyar hai.\nInvoice: ${record.reference}\nDate: ${record.date||'—'}\n${products?`Products:\n${products}\n`:''}Total: ${lookup('Invoice Total')}\nPaid: ${lookup('Received')==='—'?lookup('Payment Reversed'):lookup('Received')}\nStatus: ${lookup('Invoice Status')}\nDues: ${lookup('Payment Dues')}\n\nInvoice ki sabhi details dekhein aur app se PDF download karein:\n${url}\n\nDhanyavaad!`;
};
