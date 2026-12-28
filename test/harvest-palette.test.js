import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('../src/harvest-palette.css',import.meta.url),'utf8');
const token=name=>css.match(new RegExp('--'+name+':(#[0-9a-f]{6})','i'))?.[1];
const luminance=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
const ratio=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
test('Harvest foreground and CTA palette meet WCAG 2.2 AA text contrast on worst gradient endpoints',()=>{
 for(const [foreground,background] of [[token('harvest-action-text'),token('harvest-action')],[token('harvest-action-text'),token('harvest-action-hover')],[token('ink'),'#fff8ea'],[token('muted'),'#bfd79c'],[token('muted'),'#e7bc70'],['#264d23','#bfd79c'],['#264d23','#e7bc70'],['#264d23','#d5e5ba']])assert(ratio(foreground,background)>=4.5,foreground+' '+background);
 assert(ratio('#264d23','#fff8ea')>=3);
 assert(!/animation\s*:|transition\s*:|font-size\s*:/.test(css),'no changed motion or typography');
});
