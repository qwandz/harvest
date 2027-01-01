import test from 'node:test';
import assert from 'node:assert/strict';
import {lazyMount} from '../src/lazy-mount.js';
const element=()=>({isConnected:true,children:[],replaceChildren(...x){this.children=x},setAttribute(){}});
const settle=()=>new Promise(r=>setTimeout(r));
test('a screen shows its loading note only the first time it opens',async t=>{
 globalThis.document={createElement:()=>({...element(),remove(){}})};t.after(()=>{delete globalThis.document});
 let loads=0,mounts=0,cleans=0;const mount=lazyMount(async()=>{loads++;return {open:el=>{mounts++;el.children=['screen '+mounts];return ()=>cleans++}}},'open');
 const first=element(),close=mount(first,{});assert.equal(first.children[0].textContent,'Se deschide…');await settle();assert.deepEqual(first.children,['screen 1']);close();assert.equal(cleans,1);
 const again=element(),shut=mount(again,{});assert.deepEqual(again.children,['screen 2'],'a refresh mounts at once');shut();assert.equal(loads,1);assert.equal(cleans,2);
});
test('a screen closed while loading never opens, and a failure offers a reload',async t=>{
 globalThis.document={createElement:()=>({...element(),remove(){}})};t.after(()=>{delete globalThis.document});
 let mounts=0;const el=element();lazyMount(async()=>({open:()=>{mounts++}}),'open')(el,{})();await settle();assert.equal(mounts,0);
 const bad=element();lazyMount(async()=>{throw Error('offline')},'open')(bad,{});await settle();assert.equal(bad.children[1].textContent,'Reîncarcă pagina');
 let broken=false;const throws=lazyMount(async()=>({open:()=>{if(broken)throw Error('mount')}}),'open');throws(element(),{});await settle();broken=true;const later=element();throws(later,{});assert.equal(later.children[1].textContent,'Reîncarcă pagina');
});
