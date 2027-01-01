// Readability and keyboard rules on the screens used every day.
import test from 'node:test';import assert from 'node:assert/strict';
import {openBrowser} from './support.js';
const PAGES={owner:['home','documents','clients','tasks','declaration-work','bank','connections','cashbook'],client:['home']};
// Text must be at least 11 px and reach WCAG AA against its nearest opaque background.
const audit=()=>{
 const parse=c=>{const m=c.match(/[\d.]+/g)?.map(Number);return m&&{r:m[0],g:m[1],b:m[2],a:m[3]??1}};
 const lum=({r,g,b})=>[r,g,b].map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 const mix=(f,b)=>({r:f.r*f.a+b.r*(1-f.a),g:f.g*f.a+b.g*(1-f.a),b:f.b*f.a+b.b*(1-f.a),a:1}),out=new Set();
 for(const el of document.querySelectorAll('body *')){
  const text=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ').trim();
  if(!text||!el.checkVisibility({opacityProperty:true,visibilityProperty:true})||el.closest('[disabled],[aria-disabled=true],[aria-hidden=true],svg,.sr-only,option'))continue;
  const box=el.getBoundingClientRect();if(box.width<2||box.height<2)continue;
  const st=getComputedStyle(el),size=parseFloat(st.fontSize),name=el.tagName+'.'+String(el.className).split(' ').slice(0,2).join('.')+' "'+text.slice(0,30)+'"';
  if(size<11)out.add('small '+size+' '+name);
  const layers=[];let bg=null,skip=false;for(let n=el;n;n=n.parentElement){const s=getComputedStyle(n);if(s.backgroundImage!=='none'){skip=true;break}const c=parse(s.backgroundColor);if(c?.a){if(c.a===1){bg=c;break}layers.push(c)}}
  if(skip)continue;bg??={r:255,g:255,b:255,a:1};for(const l of layers.reverse())bg=mix(l,bg);
  const fg=mix(parse(st.color),bg),a=lum(fg),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05),large=size>=24||size>=18.66&&Number(st.fontWeight)>=700;
  if(ratio<(large?3:4.5))out.add('contrast '+ratio.toFixed(2)+' '+name);
 }
 return [...out];
};
test('daily screens: readable text, contrast and no overflow at 320, 390, 768, 1366 and 200% zoom',async t=>{
 const b=await openBrowser(t,{port:8154}),problems=[];
 for(const [role,routes] of Object.entries(PAGES)){
  await Promise.all([{width:320,height:640},{width:390,height:844},{width:768,height:1024},{width:1366,height:768},{width:683,height:384}].map(async size=>{
   const page=await b.page(role,size);
   for(const route of routes){
    await page.goto('about:blank');await page.goto(b.origin+'/#view='+route);await page.locator('main :is(h1,h2):visible').first().waitFor();await page.waitForFunction(()=>!document.querySelector('.module-loading'));await page.waitForLoadState('networkidle');
    try{await b.noOverflow(page)}catch(e){problems.push(size.width+' '+e.message)}
    problems.push(...(await page.evaluate(audit)).map(x=>role+' '+route+' '+size.width+' '+x));
   }
   await page.context().close();
  }));
 }
 assert.deepEqual(problems,[]);
});
test('keyboard: visible focus, focus stays in the dialog, Escape returns to the button; motion is reduced',async t=>{
 const b=await openBrowser(t,{port:8155}),page=await b.page('owner',{width:1366,height:768});
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto(b.origin+'/#view=clients');await page.locator('main :is(h1,h2):visible').first().waitFor();await page.waitForLoadState('networkidle');
 for(let i=0;i<12;i++){await page.keyboard.press('Tab');
  const f=await page.evaluate(()=>{const e=document.activeElement,s=getComputedStyle(e);return {tag:e.tagName,cls:String(e.className),seen:s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0||s.boxShadow!=='none'}});assert.ok(f.tag==='BODY'||f.seen,'no visible focus on '+f.tag+'.'+f.cls)}
 const open=page.locator('main [data-act="client-add"]').first();await open.focus();await page.keyboard.press('Enter');
 const dialog=page.getByRole('dialog').first();await dialog.waitFor();
 for(let i=0;i<25;i++){await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>document.activeElement===document.body||!!document.activeElement.closest('dialog,[role=dialog]')),'focus left the dialog')}
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.act),'client-add');
 const moving=await page.evaluate(()=>[...document.querySelectorAll('*')].filter(e=>{const s=getComputedStyle(e);return parseFloat(s.animationDuration)>.1&&s.animationName!=='none'}).length);assert.equal(moving,0);
 assert.deepEqual(b.errors,[]);
});
