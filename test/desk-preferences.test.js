import test from 'node:test';
import assert from 'node:assert/strict';
import {deskPreferences} from '../src/desk-preferences.js';
test('desk preference profiles isolate owners, restrict pins and never retain fiscal data',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 const first=deskPreferences('a',storage);
 first.save({profile:'taxi',compact:true,filter:'waiting',stars:['documents','documents','javascript:invalid','!logout'],client:'SECRET'});
 assert.deepEqual(deskPreferences('a',storage).links().map(([id])=>id),['z-evidence','taxi-desk','documents']);
 assert.deepEqual(deskPreferences('b',storage).links(),[]);
 assert.doesNotMatch([...data.values()].join(''),/SECRET|logout|javascript/);
 first.save({profile:'retail',filter:'__proto__'});
 assert.ok(first.links().some(([k])=>k==='stock-work'));assert.equal(first.get().filter,'all');
});
