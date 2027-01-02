// Pinned public model artifacts; source PDFs/images never leave the browser.
// SHA-256 values are the upstream Git LFS OIDs (or verified dictionary hashes).
import {mkdir, readFile, writeFile, copyFile, stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
const pin='60c7c79a407c434c4dee94221703fd3278471f57',repo='PT-Perkasa-Pilar-Utama/ppu-paddle-ocr-models';
const models=[
 ['detection/PP-OCRv5_mobile_det_infer.onnx','d7fe3ea74652890722c0f4d02458b7261d9f5ae6c92904d05707c9eb155c7924',true],
 ['recognition/multi/latin/v5/latin_PP-OCRv5_mobile_rec_infer.onnx','497dbed20b7fd86334c9deb5082c2958982a316bb16e3589ebc6502cd85cae79',true],
 ['recognition/multi/latin/v5/ppocrv5_latin_dict.txt','7274e68c7675355e45dd75c360c83faa0d0624de33a704c799a7da8897662201',false],
 ['detection/ort/PP-OCRv6_tiny_det.ort','2816e82d26a09d6af722492f80f3059d458377c084eca88f34d84ddf9b385580',true],
 ['recognition/ort/PP-OCRv6_tiny_rec.ort','efc46adf1bde1e05b58748268abb0e71791bfa8616c435676bbca13d1ea47767',true],
 ['recognition/ppocrv6_tiny_dict.txt','2f3717bbd530b681b6db3be35cc485e8a41a932b9558b833986bf0894eb21f2d',false],
 ['correction/PP-LCNet_x1_0_doc_ori.onnx','d85b3185075afca1a83157f73eac2e52b598d72e9d47dd19cc4a2f3605e23e3f',true],
 ['LICENSE','c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4',false],
];
const root='public/ocr-neural';await mkdir(root+'/models',{recursive:true});await mkdir(root+'/ort',{recursive:true});
const fetchModel=async(out,[file,sha,lfs])=>{
 const url=(lfs?'https://media.githubusercontent.com/media/':'https://raw.githubusercontent.com/')+repo+'/'+pin+'/'+file;
 const verified=async()=>{try{const b=await readFile(out);return b.length>0&&b.length<=40*1024*1024&&createHash('sha256').update(b).digest('hex')===sha;}catch{return false}};
 if(!await verified())await run('curl',['--fail','--silent','--show-error','--location','--max-time','120','--retry','1','--output',out,url]);
 if(!await verified())throw Error('OCR model integrity check failed: '+file);
};
for(const model of models)await fetchModel(root+'/models/'+model[0].split('/').at(-1),model);
// UVDoc flattens curled, creased and tilted paper. Static hosting takes at most 25 MB a file, so it is published in two parts.
const flat='node_modules/.cache/UVDoc_grid.onnx';await mkdir('node_modules/.cache',{recursive:true});
await fetchModel(flat,['correction/UVDoc_grid.onnx','5f7c399b3ecd8c9ba965cfa0a8ec5f5dd6e3ca6deef7b61a47b1b10dea54f168',true]);
const uvdoc=await readFile(flat),half=Math.ceil(uvdoc.length/2);for(const i of [0,1])await writeFile(root+'/models/UVDoc_grid.onnx.part'+i,uvdoc.subarray(i*half,(i+1)*half));
for(const ext of ['mjs','wasm']){const name='ort-wasm-simd-threaded.jsep.'+ext,from='node_modules/onnxruntime-web/dist/'+name;if((await stat(from)).size>25*1024*1024)throw Error('OCR runtime exceeds static hosting asset limit');await copyFile(from,root+'/ort/'+name);}
await copyFile('node_modules/ppu-paddle-ocr/LICENSE',root+'/ppu-paddle-ocr-LICENSE.txt');
await copyFile('docs/third-party-ocr/onnxruntime-LICENSE.txt',root+'/onnxruntime-LICENSE.txt');
await copyFile('docs/third-party-ocr/onnxruntime-ThirdPartyNotices.txt',root+'/onnxruntime-ThirdPartyNotices.txt');
await copyFile('node_modules/ppu-ocv/LICENSE',root+'/ppu-ocv-LICENSE.txt');
