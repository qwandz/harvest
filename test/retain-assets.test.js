import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {retainAssets} from '../scripts/retain-assets.mjs';
const html=n=>'<script type="module" src="/assets/'+n+'"></script>';
test('a release keeps the files that tabs opened on earlier releases still ask for, for two weeks',async t=>{
 const root=await mkdtemp(join(tmpdir(),'harvest-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const day=864e5,release=async(name,files,live,now)=>{const dir=join(root,name);await rm(dir,{recursive:true,force:true});const {mkdir}=await import('node:fs/promises');await mkdir(dir);for(const [k,v] of Object.entries(files))await writeFile(join(dir,k),v);
  const n=live&&await retainAssets({origin:'https://x.invalid',dir,now,fetcher:async url=>{const p=new URL(url).pathname;if(p==='/')return new Response(live.html);const b=live.files[p.slice(8)];return b===undefined?new Response('',{status:404}):new Response(b,{headers:{'content-type':p.endsWith('.json')?'application/json':p.endsWith('.css')?'text/css':'text/javascript'}})}});
  const out={};for(const f of await readdir(dir))out[f]=await readFile(join(dir,f),'utf8');return {n,files:out}};
 const entry=v=>'import("./ocr-'+v.repeat(8)+'.js");import("./same-SAMESAME.js")',ocr=v=>'import"./index-'+v.repeat(8)+'.js"';
 const build=v=>({['index-'+v.repeat(8)+'.js']:entry(v),['ocr-'+v.repeat(8)+'.js']:ocr(v),'same-SAMESAME.js':'1'});
 const a=await release('a',build('A')),b=await release('b',build('B'),{html:html('index-AAAAAAAA.js'),files:a.files},0);
 assert.equal(b.n,2);assert.equal(b.files['ocr-AAAAAAAA.js'],ocr('A'));assert.equal(b.files['ocr-BBBBBBBB.js'],ocr('B'));
 // The second release later still has the first one's files; after two weeks they go.
 const c=await release('c',build('C'),{html:html('index-BBBBBBBB.js'),files:b.files},13*day);assert.equal(c.n,4);assert(c.files['ocr-AAAAAAAA.js']);assert(c.files['ocr-BBBBBBBB.js']);
 const d=await release('d',build('D'),{html:html('index-CCCCCCCC.js'),files:c.files},15*day);assert(!d.files['ocr-AAAAAAAA.js']);assert(d.files['ocr-BBBBBBBB.js']);assert(d.files['ocr-CCCCCCCC.js']);
});
test('an error page is never stored as code',async()=>{
 await assert.rejects(retainAssets({origin:'https://x.invalid',dir:join(tmpdir(),'harvest-unused-'+process.pid),fetcher:async url=>new Response(html('index-AAAAAAAA.js'),{headers:{'content-type':'text/html'}})}),/Răspuns neașteptat/);
});
