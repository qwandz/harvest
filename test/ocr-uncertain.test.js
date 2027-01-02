import test from 'node:test';
import assert from 'node:assert/strict';
import {uncertainFields} from '../src/ocr-uncertain.js';
import {encodeOCRPasses,extractFiscalText} from '../src/ocr-fiscal.js';
import {estimateSkew,textRegion} from '../src/ocr-image.js';
const bon=(total,extra='')=>'BON FISCAL NR. 15\nDATA 05.12.2026\nTOTAL '+total+'\nNUMERAR '+total+'\n'+extra;
const form={number:'15',date:'2026-12-05',total:'121',net:'100',vat:'21',cash:'121',card:''};
test('two readings that disagree mark only that field and show both values',()=>{
 const t=encodeOCRPasses({text:bon('121,00'),confidence:90},{text:bon('127,00'),confidence:85}),r=uncertainFields(t,'receipt',form);
 assert.deepEqual(Object.keys(r).sort(),['cash','total']);assert.match(r.total,/121,00 sau 127,00/);assert.deepEqual(uncertainFields(t,'receipt',form,new Set(['total','cash'])),{});
});
test('a faded receipt, a missing value and 0/O are named; a clean one is not',()=>{
 assert.deepEqual(uncertainFields(encodeOCRPasses({text:bon('121,00'),confidence:92}),'receipt',form),{});
 assert.match(uncertainFields(encodeOCRPasses({text:bon('121,00'),confidence:55}),'receipt',form).total,/greu de citit/);
 assert.match(uncertainFields('','receipt',{...form,date:''}).date,/Necitit/);assert.match(uncertainFields('','z',{number:'1',date:'2026-12-05',total:'1',device:'4O01'}).device,/0\/O/);
});
test('sums follow what the form says now, in bani, even for fields already corrected',()=>{
 const bad=uncertainFields('','receipt',{...form,vat:'19'},new Set(['vat','total','net']));assert.match(bad.vat,/nu dau totalul/);
 assert.match(uncertainFields('','receipt',{...form,cash:'100',card:'20'}).card,/Plățile/);assert.deepEqual(uncertainFields('','receipt',{...form,cash:'100',card:'21'}),{});
 assert.deepEqual(uncertainFields('x','bank',form),{});
 const swapped=extractFiscalText('BON FISCAL NR. 15\nTOTAL 1,00\nTOTAL TVA 121,00','receipt');assert.deepEqual([swapped.total,swapped.vat],[null,null]);assert.match(swapped.flags.join(),/prea mare/);
 assert.equal(extractFiscalText('BON FISCAL NR. 15\nTOTAL 124,00\nTOTAL TVA 24,00','receipt').vat,24);assert.match(uncertainFields('','receipt',{...form,net:'',total:'1',cash:''}).vat,/prea mare/);
});
test('tilt is measured on printed rows and a level page is left alone',()=>{
 const page=deg=>{const w=400,h=300,g=new Uint8Array(w*h).fill(245),t=Math.tan(deg*Math.PI/180);for(let y=0;y<h;y++)for(let x=40;x<360;x++){const r=y-(x-w/2)*t;if(r>30&&r<270&&Math.floor(r)%24<8&&Math.floor(x/5)%3)g[y*w+x]=60}return estimateSkew(g,w,h)};
 for(const deg of [-5,-3,2,3,6])assert(Math.abs(page(deg)-deg)<=.5,deg+' read as '+page(deg));assert.equal(page(0),0);
});
test('the printed area is found in a photo, and a second document is never cut away',()=>{
 const lines=(x,n)=>Array.from({length:n},(_,i)=>({x,y:400+i*30,width:200,height:20}));
 const one=textRegion([...lines(300,12),{x:20,y:20,width:30,height:12}],1000,1280);assert(one.x>.2&&one.x<.3&&one.x+one.width<.62,'a stray speck does not widen the area');assert(one.y<400/1280&&one.y+one.height>750/1280);
 const two=textRegion([...lines(50,12),...lines(700,6)],1000,1280);assert(two.x<.05&&two.x+two.width>.9);
 assert.equal(textRegion([],1000,1280),null);assert.equal(textRegion(lines(10,3),1000,1280),null);
});
