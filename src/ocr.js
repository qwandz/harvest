// Source documents are processed locally in the user's browser.
// All worker code, OCR models and WASM assets are built into Harvest, never sent to an OCR service.
export async function readDocument(file,progress=()=>{}){
 if(file.name.toLowerCase().endsWith('.xml')||file.name.toLowerCase().endsWith('.zip'))return '';
 let worker;
 try{
  const getWorker=async()=>worker??=await (await import('tesseract.js')).createWorker(['ron','eng'],1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr/core',langPath:'/ocr/lang',logger:m=>{if(m.status==='recognizing text')progress(Math.round(m.progress*100))}});
  const recognize=async input=>(await (await getWorker()).recognize(input)).data.text;
  if(file.type==='application/pdf'||file.name.toLowerCase().endsWith('.pdf')){
   const pdfjs=await import('pdfjs-dist'); const {default:workerUrl}=await import('pdfjs-dist/build/pdf.worker.min.mjs?url');pdfjs.GlobalWorkerOptions.workerSrc=workerUrl;
   const pdf=await pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,disableFontFace:true}).promise;
   let result=[];for(let i=1;i<=Math.min(pdf.numPages,10);i++){const page=await pdf.getPage(i);const text=(await page.getTextContent()).items.map(item=>item.str+(item.hasEOL?'\n':' ')).join('');if(text.trim().length>35)result.push(text);else{const v=page.getViewport({scale:1.7}),canvas=document.createElement('canvas');canvas.width=v.width;canvas.height=v.height;await page.render({canvasContext:canvas.getContext('2d'),viewport:v}).promise;result.push(await recognize(canvas))}progress(Math.round(i/Math.min(pdf.numPages,10)*100))}await pdf.destroy();return result.join('\n');
  }
  if(file.type.startsWith('image/'))return await recognize(file);
  return '';
 }finally{if(worker)await worker.terminate()}
}
