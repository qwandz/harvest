import test from 'node:test';
import assert from 'node:assert/strict';
import {currentRead} from '../src/current-read.js';
test('A to B to A only renders latest data even when transport ignores cancellation',async()=>{
 const gate=currentRead(),calls=[],display=[];
 const open=id=>gate.run(signal=>new Promise((resolve,reject)=>calls.push({id,resolve,reject,signal})),r=>display.push(r));
 const pending=[open('A'),open('B'),open('A')];
 assert.ok(calls[0].signal.aborted&&calls[1].signal.aborted&&!calls[2].signal.aborted);
 calls[2].resolve('latest A');calls[1].reject(Error('late B'));calls[0].resolve('stale A');
 assert.deepEqual(await Promise.all(pending),[false,false,true]);assert.deepEqual(display,['latest A']);
 const last=open('B');gate.cancel();calls[3].resolve('after exit');assert.equal(await last,false);
 await assert.rejects(gate.run(()=>Promise.reject(Error('failed')),()=>{}),/failed/);
});
