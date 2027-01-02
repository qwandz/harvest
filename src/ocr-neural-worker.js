import * as ort from 'onnxruntime-web';
import {PaddleOcrService} from 'ppu-paddle-ocr/web';
ort.env.wasm.wasmPaths='/ocr-neural/ort/';
ort.env.wasm.numThreads=1;
const assets='/ocr-neural/models/';
const models={
 latin:['PP-OCRv5_mobile_det_infer.onnx','latin_PP-OCRv5_mobile_rec_infer.onnx','ppocrv5_latin_dict.txt'],
 tiny:['PP-OCRv6_tiny_det.ort','PP-OCRv6_tiny_rec.ort','ppocrv6_tiny_dict.txt']
};
const session={executionProviders:['wasm'],graphOptimizationLevel:'all'};
let engine=null,active=null,flattener;
async function getEngine(model){
 if(engine&&active===model)return engine;
 if(engine)await engine.destroy();engine=null;active=null;
 const [detection,recognition,charactersDictionary]=models[model]||models.latin;
 engine=new PaddleOcrService({model:Object.fromEntries(Object.entries({detection,recognition,charactersDictionary}).map(([k,v])=>[k,assets+v])),session,detection:{maxSideLength:1800},recognition:{minimumConfidence:.45,recBatchSize:4,maxCropSourceSideLength:3200}});
 await engine.initialize();active=model;return engine;
}
// Static hosting takes files up to 25 MB, so the flattening model is published in parts.
async function joined(name){
 const parts=await Promise.all([0,1].map(async i=>{const r=await fetch(assets+name+'.part'+i);if(!r.ok)throw Error(name);return new Uint8Array(await r.arrayBuffer())})),out=new Uint8Array(parts[0].length+parts[1].length);
 out.set(parts[0]);out.set(parts[1],parts[0].length);return out.buffer;
}
// Turns a page upright and flattens curled, creased or tilted paper (UVDoc). Without it a photo is read as it is.
const getFlattener=()=>flattener??=(async()=>{
 const service=new PaddleOcrService({model:{unwarping:await joined('UVDoc_grid.onnx'),orientation:assets+'PP-LCNet_x1_0_doc_ori.onnx'},session,text:{enabled:false},unwarping:{enabled:true},pageOrientation:{enabled:true}});
 await service.initialize();return service;
})().catch(e=>{flattener=undefined;throw e});
const work={
 async read({bytes,model}){
  const result=await (await getEngine(model)).recognize(bytes,{noCache:true});
  return {text:String(result.text||'').slice(0,45000),confidence:Math.max(0,Math.min(100,Math.round(Number(result.confidence||0)*100)))};
 },
 async locate({bytes}){const {boxes}=await (await getEngine('latin')).detect(bytes);return {boxes:boxes.map(({x,y,width,height})=>({x,y,width,height}))}},
 async turn({bytes}){const {rotation,confidence}=await (await getFlattener()).orient(bytes);return {rotation,confidence}},
 async flatten({bytes}){
  const page=await (await getFlattener()).unwarp(bytes),canvas=page.canvas||page.image||page;
  return {image:await (canvas.convertToBlob?canvas.convertToBlob({type:'image/png'}):new Promise(r=>canvas.toBlob(r,'image/png')))};
 }
};
self.onmessage=async({data})=>{
 try{
  const {id,bytes,task='read'}=data;if(!(bytes instanceof ArrayBuffer)||bytes.byteLength>32*1024*1024)throw Error('Imagine prea mare pentru OCR local.');
  self.postMessage({id,...await work[task](data)});
 }catch{self.postMessage({id:data?.id,error:'Motorul OCR neural este indisponibil; se folosește citirea clasică.'});}
};
