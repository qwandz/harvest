import test from 'node:test';
import assert from 'node:assert/strict';
import {forwardAddressPayload,downloadForwardEml,mountMailForward} from '../src/mail-forward-ui.js';
const id='11111111-1111-4111-8111-111111111111',revision='22222222-2222-4222-8222-222222222222';
const digest=async bytes=>Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
test('address mutations explicit with CAS; selected raw bytes only, bounded response',async()=>{
 assert.deepEqual(forwardAddressPayload('rotate',null,true),{action:'rotate',revision:null,confirm:true});
 assert.deepEqual(forwardAddressPayload('revoke',revision,true),{action:'revoke',revision,confirm:true});
 for(const args of [['rotate',null,false],['create',null,true],['revoke','bad',true]])assert.throws(()=>forwardAddressPayload(...args));
 const bytes=Uint8Array.from([1,2,3,4]);let calls=0;
 const file=await downloadForwardEml(async(path,opts)=>{calls++;assert.equal(path,'/api/mail-forward/items/'+id+'/file');assert.equal(opts.credentials,'same-origin');return new Response(bytes,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(bytes.length)}})},id);
 assert.equal(file.name,'forwarded.eml');assert.deepEqual(new Uint8Array(await file.arrayBuffer()),bytes);assert.equal(calls,1);
 assert.equal((await downloadForwardEml(async()=>new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}),id,8,await digest(bytes))).size,4);
 await assert.rejects(downloadForwardEml(async()=>new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}),id,8,'0'.repeat(64)));
 await assert.rejects(downloadForwardEml(async()=>new Response(bytes,{headers:{'Content-Type':'text/html'}}),id));
 await assert.rejects(downloadForwardEml(async()=>new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}),id,3));
 await assert.rejects(downloadForwardEml(async()=>new Response(bytes,{headers:{'Content-Type':'application/octet-stream','Content-Length':'7'}}),id));
 await assert.rejects(downloadForwardEml(async()=>{throw Error('should not request')},'bad'));
});
class Node{
 constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.isConnected=true;this.textContent='';this.disabled=false}
 append(...children){this.children.push(...children)}
 prepend(...children){this.children.unshift(...children)}
 replaceChildren(...children){this.children=children}
 setAttribute(k,v){this.attrs[k]=v}
 get elements(){return Object.fromEntries(this.desc().filter(x=>x.attrs.name).map(x=>[x.attrs.name,x]))}
 desc(){return [this,...this.children.flatMap(c=>c.desc())]}
 querySelectorAll(selector){return this.desc().filter(x=>selector.split(',').includes(x.tag))}
 set innerHTML(_){throw Error('HTML rendering forbidden')}
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
test('manual status and list, unconfigured never advertises an active route or generates address',async()=>{
 const old=globalThis.document;globalThis.document={createElement:t=>new Node(t)};
 const root=new Node('div'),calls=[];
 try{
  const cleanup=mountMailForward(root,{api:async p=>{calls.push(p);return {configured:false,address:null,active:false,revision:null,items:[],next:null,limits:{}}},post:async()=>{throw Error('unexpected mutation')}});
  await tick();assert.deepEqual(calls,[]);
  root.desc().find(n=>n.textContent==='Verifică configurația și lista carantinei').onclick();await tick();
  assert.deepEqual(calls,['/mail-forward']);assert.ok(root.desc().some(n=>n.textContent.includes('neconfigurat')));
  assert.ok(!root.desc().some(n=>n.textContent==='Generează adresă secretă'));
  cleanup();assert.equal(root.children.length,0);
 }finally{globalThis.document=old}
});
test('only clicked item downloads for local callback; secret rotation requires checkbox; no sender/body rendering',async()=>{
 const old=globalThis.document;globalThis.document={createElement:t=>new Node(t)};
 const root=new Node('div'),loads=[],posts=[],requests=[];
 let active=false;const sourceHash=await digest(Uint8Array.from([1,2,3]));
 const get=()=>({configured:true,address:active?'forward-secret@example.invalid':null,active,revision:active?revision:null,items:[{id,source_sha256:sourceHash,size_bytes:3,state:'ready',discardable:1,created_at:'2026-01-01',subject:'private',sender:'private',body:'private'}],next:null,limits:{page:50}});
 try{
  const cleanup=mountMailForward(root,{api:async()=>get(),post:async(path,payload)=>{posts.push([path,payload]);active=true;return get()},fetcher:async path=>{requests.push(path);return new Response(Uint8Array.from([1,2,3]),{headers:{'Content-Type':'application/octet-stream'}})},onLoadEml:async f=>loads.push(f)});
  const click=async label=>{const n=root.desc().find(x=>x.textContent===label);assert.ok(n,label);await n.onclick();await tick()};
  await click('Verifică configurația și lista carantinei');assert.equal(loads.length,0);assert.equal(requests.length,0);
  assert.ok(!root.desc().some(n=>n.textContent==='private'));
  await click('Generează adresă secretă');const form=root.desc().find(n=>n.tag==='form');assert.ok(form);
  form.onsubmit({preventDefault(){}});await tick();assert.equal(posts.length,0);
  form.elements.confirm.checked=true;form.onsubmit({preventDefault(){}});await tick();assert.deepEqual(posts,[['/mail-forward/address',{action:'rotate',revision:null,confirm:true}]]);
  assert.ok(root.desc().some(n=>n.textContent.includes('rutare efectivă neconfirmată')));
  await click('Descarcă pentru analiză locală');assert.equal(loads.length,1);assert.deepEqual(requests,['/api/mail-forward/items/'+id+'/file']);assert.equal(loads[0].name,'forwarded.eml');
  cleanup();
 }finally{globalThis.document=old}
});
