import * as ort from 'onnxruntime-web';
import {PaddleOcrService} from 'ppu-paddle-ocr/web';
ort.env.wasm.wasmPaths='/ocr-neural/ort/';
ort.env.wasm.numThreads=1;
const assets='/ocr-neural/models/';
const models={
 latin:['PP-OCRv5_mobile_det_infer.onnx','latin_PP-OCRv5_mobile_rec_infer.onnx','ppocrv5_latin_dict.txt'],
 tiny:['PP-OCRv6_tiny_det.ort','PP-OCRv6_tiny_rec.ort','ppocrv6_tiny_dict.txt']
};
let engine=null,active=null;
async function getEngine(model){
 if(engine&&active===model)return engine;
 if(engine)await engine.destroy();engine=null;active=null;
 const [detection,recognition,charactersDictionary]=models[model]||models.latin;
 engine=new PaddleOcrService({model:Object.fromEntries(Object.entries({detection,recognition,charactersDictionary}).map(([k,v])=>[k,assets+v])),session:{executionProviders:['wasm'],graphOptimizationLevel:'all'},detection:{maxSideLength:1800},recognition:{minimumConfidence:.45,recBatchSize:4}});
 await engine.initialize();active=model;return engine;
}
self.onmessage=async({data})=>{
 try{
  const {id,bytes,model}=data;if(!(bytes instanceof ArrayBuffer)||bytes.byteLength>32*1024*1024)throw Error('Imagine prea mare pentru OCR local.');
  const service=await getEngine(model);
  const result=await service.recognize(bytes,{noCache:true});
  const text=String(result.text||'').slice(0,45000);const confidence=Math.max(0,Math.min(100,Math.round(Number(result.confidence||0)*100)));
  self.postMessage({id,text,confidence});
 }catch{self.postMessage({id:data?.id,error:'Motorul OCR neural este indisponibil; se folosește citirea clasică.'});}
};
