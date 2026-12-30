import test from 'node:test';
import assert from 'node:assert/strict';
import {loadIndex} from '../src/document-index-ui.js';
import {setTimeout as wait} from 'node:timers/promises';

test('failed and partial lists preserve scope, offer retry and never invent zero',async t=>{
 const box={isConnected:true,replaceChildren(){this.button=null},append(b){this.button=b}},count={},span={},panel={replaceChildren(){},closest(){return {}}};
 const chip={dataset:{act:'docfilter:'},querySelector:()=>span,classList:{toggle(){}},setAttribute(){}};
 const nodes={'#doc-table':box,'#doc-count':count,'#approved-doc-evidence':panel};
 globalThis.document={querySelector:k=>nodes[k],querySelectorAll:()=>[chip],createElement:()=>({})};
 t.after(()=>delete globalThis.document);
 const s={client:'a',filter:'',query:'dec',monthFilter:'2026-12',typeFilter:''};
 const paths=[],options={s,api:async path=>{
  paths.push(path);if(paths.length===1)throw Error();
  return {stats:{total:paths.length===2?1:0},documents:[]};
 },evidence:()=>''};
 loadIndex(options);await wait(10);
 assert.match(count.textContent,/Nu am putut/);assert.equal(span.textContent,'—');
 box.button.onclick();await wait(10);
 assert.match(count.textContent,/incompletă/);assert.equal(span.textContent,'—');
 box.button.onclick();await wait(10);
 assert.match(box.textContent,/Niciun rezultat/);assert.equal(span.textContent,'0');
 assert.equal(new Set(paths).size,1);assert.match(paths[0],/period=2026-12/);
 Object.assign(s,{client:'',query:'',monthFilter:''});loadIndex(options);await wait(10);
 assert.match(box.textContent,/Nu ai acte/);
});
