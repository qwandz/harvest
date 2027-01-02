import {localPrintContrast,grayPixels,newCanvas,photoPart,rotateCanvas,skewCorrected,textRegion} from './ocr-image.js';
export function createNeuralOcrReader(){
 let worker=null,id=0,pending=null;
 function dispose(){if(worker)worker.terminate();worker=null;if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(Error('Citire OCR întreruptă.'));}}
 const ask=async(task,canvas,extra={},limit=90000)=>{
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Imagine indisponibilă.')),'image/png'));
  if(blob.size>32*1024*1024)throw Error('Imagine prea mare pentru OCR neural.');
  const bytes=await blob.arrayBuffer();
  if(!worker)worker=new Worker(new URL('./ocr-neural-worker.js',import.meta.url),{type:'module'});
  if(pending)throw Error('Citire OCR deja pornită.');
  const n=++id;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(dispose,limit);pending={id:n,resolve,reject,timer};
   worker.onmessage=({data})=>{if(!pending||data?.id!==pending.id)return;const p=pending;pending=null;clearTimeout(p.timer);if(data.error)p.reject(Error(data.error));else p.resolve(data);};
   worker.onerror=dispose;worker.postMessage({id:n,task,bytes,...extra},[bytes]);
  });
 };
 const free=(...canvases)=>canvases.forEach(c=>{if(c)c.width=c.height=1});
 return {
  async read(canvas,model='latin'){const r=await ask('read',canvas,{model});return {text:String(r.text||''),confidence:Number(r.confidence)||0}},
  /** The document in a photo, cut from the full resolution, upright and flat. A step that fails leaves the photo as it was. */
  async page(file,{crop=null,rotation=0}={}){
   const small=await photoPart(file,{crop,edge:1280});let region;try{region=textRegion((await ask('locate',small)).boxes,small.width,small.height)}finally{free(small)}
   let page=await photoPart(file,{crop,region});const next=c=>{if(c!==page){free(page);page=c}};
   if(rotation)next(rotateCanvas(page,rotation));
   else{const scale=Math.min(1,900/Math.max(page.width,page.height)),look=newCanvas(Math.round(page.width*scale),Math.round(page.height*scale));look.getContext('2d').drawImage(page,0,0,look.width,look.height);
    try{const t=await ask('turn',look,{},150000);if(t.rotation&&t.confidence>.6)next(rotateCanvas(page,360-t.rotation))}catch{}finally{free(look)}}
   next(skewCorrected(page));
   try{const bitmap=await createImageBitmap((await ask('flatten',page,{},150000)).image),flat=newCanvas(bitmap.width,bitmap.height);flat.getContext('2d').drawImage(bitmap,0,0);bitmap.close();next(flat)}catch{}
   return page;
  },
  close:dispose
 };
}
// Preserve natural line proportions and entire frame while lifting thermal-print
// shadows. The original is always retained.
export function neuralContrastCanvas(source){
 const out=newCanvas(source.width,source.height),ctx=out.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(source,0,0);const d=ctx.getImageData(0,0,out.width,out.height),gray=localPrintContrast(grayPixels(d.data),out.width,out.height);
 for(let i=0,j=0;i<d.data.length;i+=4,j++){d.data[i]=d.data[i+1]=d.data[i+2]=gray[j];d.data[i+3]=255;}ctx.putImageData(d,0,0);return out;
}
