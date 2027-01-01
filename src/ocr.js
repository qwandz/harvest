// Local OCR: images/PDF are processed on the user's device. One Romanian +
// English Tesseract worker per batch, with bounded adaptive recognition passes.
import {imageCanvas,skewCorrected,enhancedCanvas,thermalPrintCanvas,newCanvas,OCR_IMAGE_LIMIT,OCR_MAX_EDGE} from './ocr-image.js';
import {extractFiscalText,encodeOCRPasses} from './ocr-fiscal.js';
import {extractZFields} from './paperwork.js';
import {loadOcrPart,OcrLoadError} from './ocr-load.js';
const fiscalKind=kind=>['invoice','receipt','z'].includes(kind);
function evidence(text,kind){const d=kind==='z'?extractZFields(text):extractFiscalText(text,kind);return ['date','number','net','vat','total'].filter(k=>d[k]!==null&&d[k]!==''&&d[k]!==undefined).length;}
export function rankOcrResults(results,kind){return results.filter(r=>r?.text?.trim()).slice().sort((a,b)=>(Number(b.confidence)||0)-(Number(a.confidence)||0)+4*(evidence(b.text,kind)-evidence(a.text,kind)));}
export function needsAlternate(result,kind,enhanced=false){return enhanced||!result?.text?.trim()||result.confidence<83||(fiscalKind(kind)&&evidence(result.text,kind)<3);}
export function createDocumentReader(){
 let worker,neural,notify=()=>{},start=0,span=100;
 const getWorker=async()=>{if(worker)return worker;const {createWorker}=await loadOcrPart(()=>import('tesseract.js'));try{return worker=await createWorker(['ron','eng'],1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr/core',langPath:'/ocr/lang',logger:m=>{if(m.status==='recognizing text')notify(Math.round(start+span*m.progress))}})}catch(cause){throw new OcrLoadError(cause)}};
 const recognize=async(input,mode,from,to)=>{start=from;span=to-from;const w=await getWorker();await w.setParameters({tessedit_pageseg_mode:String(mode),preserve_interword_spaces:'1',user_defined_dpi:'300'});const {data}=await w.recognize(input);return {text:data.text||'',confidence:Number(data.confidence)||0}};
 const readCanvas=async(source,{kind,enhanced=false},from,to,fast=false)=>{
  let straight=source,second=null;try{straight=skewCorrected(source);const mode=kind==='receipt'||kind==='z'?6:3,alt=kind==='receipt'||kind==='z'?3:6,mid=from+(to-from)*.55;
   const first=await recognize(straight,mode,from,mid),results=[first];
   if(!fast&&needsAlternate(first,kind,enhanced)){try{second=enhancedCanvas(straight);results.push(await recognize(second,alt,mid,to));}catch{/* Preserve the first real reading if enhancement is unavailable. */}}
   notify(Math.round(to));const ranked=rankOcrResults(results,kind);return {primary:ranked[0]||first,alternate:ranked[1]||null};
  }finally{if(second)second.width=second.height=1;if(straight!==source)straight.width=straight.height=1}
 };
 return {async read(file,progress=()=>{},{contrast=false,kind=contrast?'receipt':'invoice',enhanced=false,crop=null,rotation=0}={}){
  let last=0;notify=n=>{last=Math.max(last,Math.min(100,n));progress(last)};progress(0);if(/\.(xml|zip|csv)$/i.test(file.name))return '';
  if(file.type==='application/pdf'||file.name.toLowerCase().endsWith('.pdf')){
   const pdfjs=await loadOcrPart(()=>import('pdfjs-dist')),{default:workerUrl}=await loadOcrPart(()=>import('pdfjs-dist/build/pdf.worker.min.mjs?url'));pdfjs.GlobalWorkerOptions.workerSrc=workerUrl;
   const pdf=await pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,disableFontFace:true}).promise.catch(e=>{throw /worker/i.test(e?.message)?new OcrLoadError(e):e});
   try{if(pdf.numPages>10)throw Error('PDF cu peste 10 pagini; originalul este păstrat pentru verificare.');const pages=[];
    for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i);try{const text=(await page.getTextContent()).items.map(item=>item.str+(item.hasEOL?'\n':' ')).join(''),from=(i-1)/pdf.numPages*100,to=i/pdf.numPages*100;
      if(text.trim().length>35&&(!fiscalKind(kind)||evidence(text,kind)>=2||pdf.numPages>1&&!enhanced)){pages.push({primary:{text,confidence:100},alternate:null});notify(Math.round(to));continue}
      const base=page.getViewport({scale:1}),scale=Math.min(2.5,OCR_MAX_EDGE/Math.max(base.width,base.height),Math.sqrt(OCR_IMAGE_LIMIT/(base.width*base.height))),v=page.getViewport({scale}),canvas=newCanvas(Math.max(1,Math.floor(v.width)),Math.max(1,Math.floor(v.height)));try{await page.render({canvasContext:canvas.getContext('2d'),viewport:v}).promise;pages.push(await readCanvas(canvas,{kind,enhanced},from,to,pdf.numPages>3&&!enhanced));}finally{canvas.width=canvas.height=1}
     }finally{page.cleanup()}}
    const combined=key=>({text:pages.map(p=>(p[key]||p.primary).text).join('\n'),confidence:Math.min(...pages.map(p=>(p[key]||p.primary).confidence))});return encodeOCRPasses(combined('primary'),pages.some(p=>p.alternate)?combined('alternate'):null);
   }finally{await pdf.destroy()}
  }
  if(file.type.startsWith('image/')||/\.(jpg|jpeg|png|webp|heic|heif)$/i.test(file.name)){
   let neuralPasses=[];
   // Fiscal photos use the faster, Romanian-capable neural text detector and recognizer.
   // Preserve the old engine when the browser cannot run WASM or the image has no usable figures.
   if(kind==='receipt'||kind==='invoice'){
    let native,boost;
    try{
     const {createNeuralOcrReader,neuralContrastCanvas}=await import('./ocr-neural.js');neural??=createNeuralOcrReader();
     native=await imageCanvas(file,{crop,rotation,upscale:false});notify(6);
     // On a tilted photo a label sits level with the amount of the row above it; straighten before rows are paired.
     const level=skewCorrected(native);if(level!==native){native.width=native.height=1;native=level}
     const first=await neural.read(native,'latin');if(first.text.trim())neuralPasses.push(first);notify(32);
     const d=extractFiscalText(first.text,kind),needs=enhanced||first.confidence<85||!d.date||!d.number||d.total===null||d.vat===null;
     if(needs&&!d.multi&&!d.typeMismatch){boost=neuralContrastCanvas(native);try{const p=await neural.read(boost,'latin');if(p.text.trim())neuralPasses.push(p)}catch{}notify(60)}
     const usable=()=>neuralPasses.some(p=>p.confidence>=50&&extractFiscalText(p.text,kind).total!==null);
     const blocked=()=>neuralPasses.some(p=>p.confidence>=50&&(extractFiscalText(p.text,kind).multi||extractFiscalText(p.text,kind).typeMismatch));
     if(!usable()&&!blocked()){try{const p=await neural.read(native,'tiny');if(p.text.trim())neuralPasses.push(p)}catch{}notify(75)}
     if(usable()||blocked()){notify(100);return encodeOCRPasses(neuralPasses[0],neuralPasses[1],neuralPasses.slice(2))}
    }catch{/* Existing Tesseract OCR remains the no-cost fallback. */}finally{if(boost)boost.width=boost.height=1;if(native)native.width=native.height=1;}
   }
   const canvas=await imageCanvas(file,{crop,rotation});try{
   const result=await readCanvas(canvas,{kind,enhanced},0,kind==='receipt'?60:100),passes=[result.primary,result.alternate].filter(Boolean),extra=[];
   if(kind==='receipt'&&!passes.some(p=>p.confidence>=50&&extractFiscalText(p.text,kind).total!==null)&&!passes.some(p=>p.confidence>=50&&(extractFiscalText(p.text,kind).multi||extractFiscalText(p.text,kind).typeMismatch))){
    const native=await imageCanvas(file,{crop,rotation,upscale:false});
    try{
     // Preserve the complete frame first. For a narrow thermal document on a
     // busy background, a second left or right focus retains independent text.
     // No original image changes; the user still must confirm every field.
     const regions=[null,...(!crop&&native.height>native.width*1.2?[{x:.04,y:0,width:.8,height:1},{x:.16,y:0,width:.8,height:1}]:[])];
     for(let i=0;i<regions.length&&extra.length<2;i++){
      const focus=thermalPrintCanvas(native,regions[i]);try{const p=await recognize(focus,6,60+i*13,Math.min(99,73+i*13));if(p.text.trim())extra.push(p);if(p.confidence>=50&&extractFiscalText(p.text,kind).total!==null)break;}finally{focus.width=focus.height=1;}
     }
    }finally{native.width=native.height=1;}
   }
   notify(100);return encodeOCRPasses(result.primary,result.alternate,[...extra,...rankOcrResults(neuralPasses,kind)].slice(0,2));
  }finally{canvas.width=canvas.height=1}}
  return '';
 },async close(){neural?.close();neural=null;if(worker){await worker.terminate();worker=null;}}};
}
export async function readDocument(file,progress=()=>{},options={}){const reader=createDocumentReader();try{return await reader.read(file,progress,options)}finally{await reader.close()}}
