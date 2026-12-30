import {mkdir,copyFile,readdir} from 'node:fs/promises';
await mkdir('public/ocr/core',{recursive:true});await mkdir('public/ocr/lang',{recursive:true});
await copyFile('node_modules/tesseract.js/dist/worker.min.js','public/ocr/worker.min.js');
for(const file of await readdir('node_modules/tesseract.js-core'))if(/\.wasm(\.js)?$/.test(file))await copyFile('node_modules/tesseract.js-core/'+file,'public/ocr/core/'+file);
for(const lang of ['ron','eng'])await copyFile('node_modules/@tesseract.js-data/'+lang+'/4.0.0_best_int/'+lang+'.traineddata.gz','public/ocr/lang/'+lang+'.traineddata.gz');
await import('./ocr-neural-assets.mjs');
