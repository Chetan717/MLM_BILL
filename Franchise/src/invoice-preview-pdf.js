/**
 * Customer invoice PDF = the exact invoice-preview DOM, never a separately
 * formatted summary. html2canvas runs locally in the browser; no customer
 * data is sent to an external PDF service. A4 pages are generated on-device.
 *
 * For selectable-text / printer-driver fidelity users can choose Print
 * Invoice -> Save as PDF, which uses the browser's native print renderer.
 */
const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const PAGE_MARGIN = 24;
const CAPTURE_WIDTH = 718; // 190mm @ 96 CSS dpi; matches .inv-sheet preview
const MAX_IMAGE_PIXELS = 28_000_000;
const encode = new TextEncoder();

function assertCanvas(canvas) {
  if (!canvas || !Number.isFinite(canvas.width) || !Number.isFinite(canvas.height) || canvas.width < 100 || canvas.height < 100) {
    throw new Error('Invoice preview could not be captured. Use Print Invoice → Save as PDF.');
  }
}

export function splitInvoiceCanvas(canvas, suggestedCuts = []) {
  assertCanvas(canvas);
  const maxHeight = Math.floor((A4_HEIGHT - 2 * PAGE_MARGIN) * canvas.width / (A4_WIDTH - 2 * PAGE_MARGIN));
  // Ordinary invoices (even with detailed delivery/point history) fit one A4
  // page at a modest reduction, without breaking the total/payment section.
  if (canvas.height <= maxHeight * 1.19) return [{start:0,end:canvas.height}];

  const cuts = [...new Set(suggestedCuts.map(x => Math.floor(x)).filter(x => x > 0 && x < canvas.height))].sort((a,b) => a-b);
  const segments=[];
  let start=0;
  while (start < canvas.height) {
    if (canvas.height-start <= maxHeight) {segments.push({start,end:canvas.height});break;}
    const proposed=start+maxHeight;
    const safe = cuts.filter(x => x > start + maxHeight * .62 && x < proposed - 12).at(-1);
    const end=safe||proposed;
    if(end<=start)throw Error('Unable to paginate invoice');
    segments.push({start,end});start=end;
    if(segments.length>100)throw Error('Invoice is too long to export');
  }
  return segments;
}

function jpegBytes(canvas) {
  const uri=canvas.toDataURL('image/jpeg',.94);
  if(!uri.startsWith('data:image/jpeg;base64,'))throw Error('Browser cannot encode PDF page');
  const raw=atob(uri.slice(uri.indexOf(',')+1));
  const bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return bytes;
}

function makePageCanvas(source,segment) {
  const multiplier=2;
  const page=document.createElement('canvas');
  page.width=Math.round(A4_WIDTH*multiplier);page.height=Math.round(A4_HEIGHT*multiplier);
  const ctx=page.getContext('2d');
  if(!ctx)throw Error('Canvas rendering is unavailable');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,page.width,page.height);
  const segmentHeight=segment.end-segment.start;
  const contentW=A4_WIDTH-2*PAGE_MARGIN, contentH=A4_HEIGHT-2*PAGE_MARGIN;
  const ratio=Math.min(contentW/source.width,contentH/segmentHeight);
  const destW=source.width*ratio*multiplier, destH=segmentHeight*ratio*multiplier;
  const destX=(page.width-destW)/2;
  const destY=PAGE_MARGIN*multiplier;
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(source,0,segment.start,source.width,segmentHeight,destX,destY,destW,destH);
  return page;
}

/** Minimal standards-compliant multi-page JPEG-based PDF, no PDF library/CDN. */
export function invoicePdfFromCanvas(canvas, suggestedCuts=[]) {
  const images=splitInvoiceCanvas(canvas,suggestedCuts).map(segment=>{
    const page=makePageCanvas(canvas,segment);
    return {bytes:jpegBytes(page),width:page.width,height:page.height};
  });
  const chunks=[];
  const offsets=[];
  let length=0;
  const push = data => {chunks.push(data);length+=data.length;};
  const text = s => push(encode.encode(s));
  const start = id => {offsets[id]=length;text(`${id} 0 obj\n`);};
  const end = () => text('\nendobj\n');
  text('%PDF-1.4\n%MLM-BILL\n');
  start(1);text('<< /Type /Catalog /Pages 2 0 R >>');end();
  start(2);text(`<< /Type /Pages /Kids [${images.map((_,i)=>`${5+i*3} 0 R`).join(' ')}] /Count ${images.length} >>`);end();
  images.forEach((img,i)=>{
    const imageId=3+i*3,contentId=imageId+1,pageId=imageId+2;
    start(imageId);text(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`);
    push(img.bytes);text('\nendstream');end();
    const commands=`q\n${A4_WIDTH} 0 0 ${A4_HEIGHT} 0 0 cm\n/Im0 Do\nQ\n`;
    start(contentId);text(`<< /Length ${encode.encode(commands).length} >>\nstream\n${commands}endstream`);end();
    start(pageId);text(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH} ${A4_HEIGHT}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`);end();
  });
  const xref=length, maxId=2+images.length*3;
  text(`xref\n0 ${maxId+1}\n0000000000 65535 f \n`);
  for(let i=1;i<=maxId;i++)text(`${String(offsets[i]).padStart(10,'0')} 00000 n \n`);
  text(`trailer\n<< /Size ${maxId+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks,{type:'application/pdf'});
}

function measureSafeCuts(element) {
  const y=element.getBoundingClientRect().top;
  const points=[];
  // Never cut through an individual invoice product, total row, payment
  // amount, delivery statement, point usage, or a recipient/summary label.
  const breakable=' .inv-brand, .inv-info-grid, .inv-table thead, .inv-table tbody tr, .inv-table tfoot, .inv-bottom-left > div, .inv-payments > div, .inv-bottom, .inv-footer';
  for(const child of element.querySelectorAll(breakable)) {
    const box=child.getBoundingClientRect();
    points.push(box.top-y,box.bottom-y);
  }
  return points;
}

/**
 * Render a fresh desktop-width clone of exactly the invoice that customers
 * see in the preview, including branding, table, delivery, points and totals.
 * Does not use the generic record.lines/record.fields PDF template.
 */
export async function generateInvoicePreviewPdf(sheet,{renderer}={}) {
  if(typeof document==='undefined'||!sheet)throw Error('Invoice preview is not available');
  const html2canvas=renderer||(await import('html2canvas')).default;
  const host=document.createElement('div');
  host.setAttribute('aria-hidden','true');
  host.style.cssText=`position:fixed;left:0;top:0;width:${CAPTURE_WIDTH}px;pointer-events:none;z-index:-1000;background:#fff`;
  const clone=sheet.cloneNode(true);
  clone.removeAttribute('id');
  clone.style.cssText=`width:${CAPTURE_WIDTH}px;max-width:none;min-width:0;min-height:0;margin:0;padding:12mm 10mm 9mm;zoom:1;box-shadow:none;border-radius:0;background:#fff`;
  host.appendChild(clone);
  document.body.appendChild(host);
  try {
    if(document.fonts?.ready)await document.fonts.ready;
    const imgs=[...clone.querySelectorAll('img')];
    await Promise.all(imgs.map(im=>im.complete?Promise.resolve():new Promise(resolve=>{
      im.addEventListener('load',resolve,{once:true});im.addEventListener('error',resolve,{once:true});setTimeout(resolve,3500);
    })));
    const pixelScale=Math.min(2,Math.max(1,12000/(clone.scrollHeight||12000)));
    if(CAPTURE_WIDTH*(clone.scrollHeight||1)*pixelScale*pixelScale>MAX_IMAGE_PIXELS)throw Error('Invoice is too large to capture; use Print Invoice → Save as PDF');
    const cuts=measureSafeCuts(clone);
    const canvas=await html2canvas(clone,{backgroundColor:'#fff',scale:pixelScale,logging:false,useCORS:true,allowTaint:false,
      width:CAPTURE_WIDTH,height:Math.ceil(clone.scrollHeight),windowWidth:1200,scrollX:0,scrollY:0});
    assertCanvas(canvas);
    return invoicePdfFromCanvas(canvas,cuts.map(y=>y*canvas.height/clone.scrollHeight));
  } finally {
    host.remove();
  }
}
