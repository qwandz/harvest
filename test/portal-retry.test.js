import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {batchReceipt} from '../src/client-portal-flow.js';
const noop=()=>{};
test('portal retries only the two failed originals and keeps the full mixed-month receipt',async()=>{
 const source=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
 const nodes=new Map(),calls=[];
 const form={dataset:{},isConnected:true,elements:{period:{value:'2026-12'},camera:{},files:{},kind:{value:'z'},ocr:{checked:false}},
  querySelectorAll:()=>[],querySelector(key){
   if(!nodes.has(key))nodes.set(key,{replaceChildren:noop,querySelectorAll:()=>[]});
   return nodes.get(key);
  }};
 const ctx={form,FormData,URL,root:{},MutationObserver:class{observe(){}},S:{user:{role:'client',id:'test',client_id:'test'},tasks:[]},
  labels:{z:'Z'},batchReceipt,monthName:p=>p,validPeriod:()=>true,updateRequestBanner:noop,bindCaptureOptions:noop,captureOptions:()=>'',ic:()=>'',esc:x=>String(x).replaceAll('<','&lt;'),
  refreshPaperwork:noop,refresh:noop,toast:noop,render:noop,close:noop,busy:noop,
  api:async(_,opts)=>{
   const file=opts.body.get('file');calls.push([file.name,opts.body.get('period')]);
   if(calls.length===3||calls.length===9)throw Error('<offline>');
   return {duplicate:calls.length===14};
  }};
 runInNewContext(source.slice(source.indexOf('function bindUpload(f)'),source.indexOf('let clientScreen=',source.indexOf('function bindUpload(f)')))+';bindUpload(form)',ctx);
 const input=form.elements.files;
 input.files=Array.from({length:12},(_,i)=>new File(['original'],'<file-'+i+'>.pdf'));
 input.onchange();
 const send=()=>form.onsubmit({preventDefault:noop});
 await Promise.all([send(),send()]);
 assert.equal(calls.length,12);
 const receipt=nodes.get('[data-batch-result]').innerHTML;
 assert.match(receipt,/10 din 12.*Reîncearcă 2/);
 assert.doesNotMatch(receipt,/<offline>|<file-/);
 assert.equal(form.dataset.pending,'2');
 form.elements.period.value='2026-11';
 await send();
 assert.deepEqual(calls.slice(12),[['<file-2>.pdf','2026-11'],['<file-8>.pdf','2026-11']]);
 assert.equal(form.dataset.pending,'0');
 assert.match(ctx.clientUploadNotice,/11 din 12.*lunile selectate.*Deja în dosar: 1/);
 assert.equal(ctx.clientUploadNotice.match(/<li>/g).length,12);
 assert.doesNotMatch(ctx.clientUploadNotice,/offline|Reîncearcă/);
});
