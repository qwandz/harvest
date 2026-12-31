import test from 'node:test';
import assert from 'node:assert/strict';
import {countText,photoName,liveCamera} from '../src/camera-capture.js';
test('photo names sort in the order taken and counts read naturally in Romanian',()=>{
 assert.equal(photoName(new Date('2026-12-05T08:09:10Z'),3),'poza-20261205-080910-03.jpg');assert.deepEqual([0,1,2,19,20,60].map(countText),['0 acte fotografiate','1 act fotografiat','2 acte fotografiate','19 acte fotografiate','20 de acte fotografiate','60 de acte fotografiate']);
 assert.equal(liveCamera(),false);
});
