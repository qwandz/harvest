// Local OCR: images and PDF are processed on the user's device.
// One Tesseract worker per batch (reused for each page), never a paid remote OCR service.
async function imageForOCR(file,contrast=false){
 let bitmap,url;
 try{
  try{bitmap=await createImageBitmap(file)}catch{url=URL.createObjectURL(file);bitmap=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Imaginea nu poate fi citită pe acest dispozitiv.'));img.src=url})}
  const w=bitmap.width||bitmap.naturalWidth,h=bitmap.height||bitmap.naturalHeight,scale=Math.min(1,4000/Math.max(w,h),Math.sqrt(8_000_000/(w*h)));
  if(!w||!h)throw Error('Imagine invalidă.');
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);if(contrast&&'filter' in ctx)ctx.filter='grayscale(1) contrast(1.25)';ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);return canvas;
 }finally{bitmap?.close?.();if(url)URL.revokeObjectURL(url)}
}
export function createDocumentReader(){
 let worker,notify=()=>{};
 const getWorker=async()=>worker??=await (await import('tesseract.js')).createWorker(['ron','eng'],1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr/core',langPath:'/ocr/lang',logger:m=>{if(m.status==='recognizing text')notify(Math.round(m.progress*100))}});
 const recognize=async input=>(await (await getWorker()).recognize(input)).data.text;
 return {async read(file,progress=()=>{},{contrast=false}={}){
  notify=progress;if(/\.(xml|zip|csv)$/i.test(file.name))return '';
  if(file.type==='application/pdf'||file.name.toLowerCase().endsWith('.pdf')){
   const pdfjs=await import('pdfjs-dist'); const {default:workerUrl}=await import('pdfjs-dist/build/pdf.worker.min.mjs?url');pdfjs.GlobalWorkerOptions.workerSrc=workerUrl;
   const pdf=await pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,disableFontFace:true}).promise;
   try{if(pdf.numPages>10)throw Error('PDF cu peste 10 pagini; originalul este păstrat pentru verificare.');
    let result=[];for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i);const text=(await page.getTextContent()).items.map(item=>item.str+(item.hasEOL?'\n':' ')).join('');if(text.trim().length>35)result.push(text);else{const base=page.getViewport({scale:1}),scale=Math.min(1.7,4000/Math.max(base.width,base.height),Math.sqrt(8_000_000/(base.width*base.height))),v=page.getViewport({scale}),canvas=document.createElement('canvas');canvas.width=v.width;canvas.height=v.height;await page.render({canvasContext:canvas.getContext('2d'),viewport:v}).promise;result.push(await recognize(canvas))}progress(Math.round(i/pdf.numPages*100));page.cleanup()}return result.join('\n');
   }finally{await pdf.destroy()}
  }
  if(file.type.startsWith('image/')||/\.(jpg|jpeg|png|webp|heic|heif)$/i.test(file.name)){const canvas=await imageForOCR(file,contrast);return await recognize(canvas)}
  return '';
 },async close(){if(worker){await worker.terminate();worker=null;}}};
}
export async function readDocument(file,progress=()=>{},options={}){const reader=createDocumentReader();try{return await reader.read(file,progress,options)}finally{await reader.close()}}
