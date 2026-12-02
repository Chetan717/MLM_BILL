import React,{useEffect,useRef,useState} from 'react';
import {invoiceViewHtml,INVOICE_STYLE,invoicePdfName} from './invoice-print.js';
import {downloadRecordPdf} from './share-pdf.js';
import {generateInvoicePreviewPdf} from './invoice-preview-pdf.js';
import './public-invoice.css';

export default function PublicInvoicePage(){
 const token=window.location.pathname.split('/')[2]||'';
 const [data,setData]=useState(null),[error,setError]=useState(''),[downloading,setDownloading]=useState(false),[downloadError,setDownloadError]=useState('');
 const previewRef=useRef(null);
 useEffect(()=>{
   if(!/^[A-Za-z0-9_-]{43}$/.test(token)){setError('Invalid invoice link. Ask the franchise to share a new link.');return}
   const controller=new AbortController();
   fetch('/api/public/invoice/'+encodeURIComponent(token),{signal:controller.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'})
     .then(async r=>{const body=await r.json();if(!r.ok)throw Error(body.error||'Invoice unavailable');return body;})
     .then(setData).catch(e=>{if(e.name!=='AbortError')setError(e.message)});
   return ()=>controller.abort();
 },[token]);
 const download=async()=>{
   if(!data||downloading)return;
   setDownloadError('');setDownloading(true);
   try{
     const sheet=previewRef.current?.querySelector('.inv-sheet');
     const pdf=await generateInvoicePreviewPdf(sheet);
     downloadRecordPdf(pdf,invoicePdfName(data.invoice)+'.pdf');
   }catch(e){setDownloadError('PDF download failed: '+e.message+' You can still use Print Invoice → Save as PDF.')}
   finally{setDownloading(false)}
 };
 return <main className="invoice-public-page">
   {error?<div className="invoice-public-message"><h2>Invoice Link</h2><p>{error}</p></div>:
   !data?<div className="invoice-public-message">Loading your invoice…</div>:
   <><style>{INVOICE_STYLE}</style><div className="invoice-public-toolbar">
     <div><strong>{data.invoice.profile.franchiseName||'Your Franchise'}</strong><small>Invoice {data.invoice.invoice.id} · Secure customer copy</small></div>
     <div className="invoice-public-buttons"><button onClick={download} disabled={downloading}>{downloading?'Preparing…':'Download PDF'}</button><button className="outline" onClick={()=>window.print()}>Print Invoice</button></div>
   </div>{downloadError&&<p role="alert" className="invoice-public-download-error">{downloadError}</p>}<div className="invoice-public-sheet" ref={previewRef} dangerouslySetInnerHTML={{__html:invoiceViewHtml(data.invoice)}}/>
   <p className="invoice-public-note">This secure link expires on {new Date(data.expiresAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}. Please do not forward it to others.</p></>}
 </main>;
}
