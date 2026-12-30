import {localPrintContrast,grayPixels,newCanvas} from './ocr-image.js';
export function createNeuralOcrReader(){
 let worker=null,id=0,pending=null;
 function dispose(){if(worker)worker.terminate();worker=null;if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(Error('Citire OCR întreruptă.'));}}
 const read=async(canvas,model='latin')=>{
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Imagine indisponibilă.')),'image/png'));
  if(blob.size>32*1024*1024)throw Error('Imagine prea mare pentru OCR neural.');
  const bytes=await blob.arrayBuffer();
  if(!worker)worker=new Worker(new URL('./ocr-neural-worker.js',import.meta.url),{type:'module'});
  if(pending)throw Error('Citire OCR deja pornită.');
  const n=++id;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(dispose,90000);pending={id:n,resolve,reject,timer};
   worker.onmessage=({data})=>{if(!pending||data?.id!==pending.id)return;const p=pending;pending=null;clearTimeout(p.timer);if(data.error)p.reject(Error(data.error));else p.resolve({text:String(data.text||''),confidence:Number(data.confidence)||0});};
   worker.onerror=dispose;worker.postMessage({id:n,bytes,model},[bytes]);
  });
 };
 return {read,close:dispose};
}
// Preserve natural line proportions and entire frame while lifting thermal-print
// shadows. The original is always retained.
export function neuralContrastCanvas(source){
 const out=newCanvas(source.width,source.height),ctx=out.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(source,0,0);const d=ctx.getImageData(0,0,out.width,out.height),gray=localPrintContrast(grayPixels(d.data),out.width,out.height);
 for(let i=0,j=0;i<d.data.length;i+=4,j++){d.data[i]=d.data[i+1]=d.data[i+2]=gray[j];d.data[i+3]=255;}ctx.putImageData(d,0,0);return out;
}
