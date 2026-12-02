/**
 * Client-only A4 PDF for record-wise WhatsApp sharing.
 * Generates real PDF bytes from browser canvas; no backend/CDN dependency.
 * Browser share sheet can attach a File on supported mobile browsers.
 * On desktop, PDF is downloaded and the WhatsApp chat is opened for manual attachment.
 */
const PAPER_W=595.28, PAPER_H=841.89, SCALE=2;
export const sharePhone = value => {
  let digits=String(value||'').replace(/\D/g,'');
  if(digits.length===10)digits='91'+digits;
  return /^\d{11,15}$/.test(digits)?digits:'';
};
export const pdfSafeName = s => String(s||'Record').normalize('NFKD')
  .replace(/[^\p{L}\p{N}-]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,65)||'Record';
export const shareFilename = record=>`${pdfSafeName(record.type||'Record')}_${pdfSafeName(record.reference)}_${pdfSafeName(record.contact)}.pdf`;
const encoder=new TextEncoder();

/** Format records as a lightweight multi-page invoice/report PDF. */
export function generateRecordPdf(record) {
  if(typeof document==='undefined')throw Error('PDF generation requires a browser');
  const canvases=[];
  const newPage=()=>{
    const canvas=document.createElement('canvas');canvas.width=Math.round(PAPER_W*SCALE);canvas.height=Math.round(PAPER_H*SCALE);
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
    ctx.scale(SCALE,SCALE);ctx.fillStyle='#fff';ctx.fillRect(0,0,PAPER_W,PAPER_H);
    ctx.fillStyle='#163a60';ctx.fillRect(0,0,PAPER_W,68);
    ctx.fillStyle='#fff';ctx.font='bold 18px Arial, sans-serif';ctx.fillText(String(record.businessName||'MLM FRANCHISE BILLING').slice(0,48),36,30);
    ctx.font='11px Arial, sans-serif';ctx.fillText(String(record.type||'Record').slice(0,60),36,49);
    ctx.fillStyle='#7890a7';ctx.fillRect(35,PAPER_H-38,PAPER_W-70,.5);
    ctx.font='9px Arial, sans-serif';ctx.fillText('Generated for customer review',35,PAPER_H-23);
    canvases.push({canvas,ctx});return {ctx,y:90};
  };
  let {ctx,y}=newPage();
  function ensure(height){if(y+height>PAPER_H-55){({ctx,y}=newPage());}}
  function wrap(s,maxWidth,style='12px Arial, sans-serif'){
    const text=String(s??'—');ctx.font=style;const out=[];
    for(const raw of text.split('\n')){
      let line='';
      // Supports Hindi and other UTF-8 glyphs rendered by the browser's fonts.
      for(const word of raw.split(/\s+/)){
        const attempt=line?line+' '+word:word;
        if(line&&ctx.measureText(attempt).width>maxWidth){out.push(line);line=word;}
        else line=attempt;
        // Extremely long unspaced words are broken by character to prevent clipping.
        while(ctx.measureText(line).width>maxWidth){let i=1;while(i<line.length&&ctx.measureText(line.slice(0,i+1)).width<=maxWidth)i++;out.push(line.slice(0,i));line=line.slice(i);}
      }
      out.push(line||' ');
    }
    return out;
  }
  function heading(text){ensure(39);ctx.fillStyle='#173d64';ctx.font='bold 15px Arial, sans-serif';ctx.fillText(String(text),35,y+12);y+=33;}
  function item(label,value,bold=false){
    const title=String(label||'');const lines=wrap(value,PAPER_W-80,bold?'bold 12px Arial, sans-serif':'12px Arial, sans-serif');
    const height=25+Math.max(0,lines.length-1)*16;ensure(height);
    ctx.fillStyle='#63778f';ctx.font='10px Arial, sans-serif';ctx.fillText(title,39,y+7);
    ctx.fillStyle='#142c49';ctx.font=bold?'bold 12px Arial, sans-serif':'12px Arial, sans-serif';
    lines.forEach((text,i)=>ctx.fillText(text,39,y+23+i*16));
    y+=height+7;
  }
  heading(String(record.title||record.type||'Record'));
  const formattedDate=record.date||new Date().toLocaleString('en-IN');
  item('Record / Invoice',record.reference||'—',true);
  item('Date',formattedDate);
  item('Customer / Company',record.contact||'—',true);
  if(record.mobile)item('Mobile',record.mobile);
  for(const [label,value] of record.fields||[])item(label,value);
  if((record.lines||[]).length){heading('Products / Details');for(const [index,line] of record.lines.entries()){item(String(index+1)+'. '+String(line.label||'Item'),line.detail||'—',false)}}
  if((record.totals||[]).length){heading('Summary');for(const [label,value] of record.totals)item(label,value,true)}
  const images=canvases.map(({canvas})=>{
    const base64=canvas.toDataURL('image/jpeg',0.84).split(',')[1];
    const bytestr=atob(base64),bytes=new Uint8Array(bytestr.length);
    for(let i=0;i<bytes.length;i++)bytes[i]=bytestr.charCodeAt(i);
    return {bytes,width:canvas.width,height:canvas.height};
  });
  const chunks=[];let length=0;const offsets=[0];
  const push=bytes=>{chunks.push(bytes);length+=bytes.length;};
  const utf=s=>encoder.encode(s);
  const str=s=>push(utf(s));
  const start=id=>{offsets[id]=length;str(`${id} 0 obj\n`)};
  const end=()=>str('\nendobj\n');
  str('%PDF-1.4\n%MLM\n');
  start(1);str('<< /Type /Catalog /Pages 2 0 R >>');end();
  start(2);str(`<< /Type /Pages /Kids [${images.map((_,i)=>`${5+i*3} 0 R`).join(' ')}] /Count ${images.length} >>`);end();
  images.forEach((img,i)=>{
    const imageId=3+i*3, contentId=imageId+1, pageId=imageId+2;
    start(imageId);
    str(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`);
    push(img.bytes);str('\nendstream');end();
    const cmds=`q\n${PAPER_W} 0 0 ${PAPER_H} 0 0 cm\n/Im0 Do\nQ\n`;
    start(contentId);str(`<< /Length ${utf(cmds).length} >>\nstream\n${cmds}endstream`);end();
    start(pageId);str(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAPER_W} ${PAPER_H}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`);end();
  });
  const xref=length, maxId=2+images.length*3;
  str(`xref\n0 ${maxId+1}\n0000000000 65535 f \n`);
  for(let id=1;id<=maxId;id++)str(`${String(offsets[id]).padStart(10,'0')} 00000 n \n`);
  str(`trailer\n<< /Size ${maxId+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks,{type:'application/pdf'});
}
export function downloadRecordPdf(blob,filename){
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),120000);
}
export async function sendRecordPdf(record){
  const pdf=generateRecordPdf(record);const filename=shareFilename(record);
  const phone=sharePhone(record.mobile);
  const message=`${record.type||'Record'} ${record.reference||''} - ${record.contact||''}. PDF attached separately.`;
  const file=new File([pdf],filename,{type:'application/pdf'});
  if(navigator.canShare?.({files:[file]}) && navigator.share){
    try{await navigator.share({files:[file],title:record.title||record.type,text:message});return {shared:true,filename};}
    catch(e){if(e.name==='AbortError')return {cancelled:true,filename};}
  }
  downloadRecordPdf(pdf,filename);
  if(phone)window.open(`https://wa.me/${phone}?text=${encodeURIComponent(`Please find ${record.type||'the document'} ${record.reference||''} attached as PDF.`)}`,'_blank','noopener,noreferrer');
  return {downloaded:true,chatOpened:!!phone,filename};
}
