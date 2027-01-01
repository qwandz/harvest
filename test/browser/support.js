// Browser harness: built app + actual Worker + local D1/R2, synthetic data only.
import {existsSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {openCabinet,serveCabinet,seedCabinet} from '../support/cabinet.js';
const require=createRequire(import.meta.url);
export const SIZES={phone:{width:390,height:844},desktop:{width:1440,height:900}};
export async function openBrowser(t,{port,env={},delay,prepare,args=[]}={}){
 if(!existsSync(new URL('../../dist/index.html',import.meta.url)))throw Error('Rulează npm run build înaintea testelor de browser.');
 const engine=process.env.BROWSER_ENGINE||'chromium',launcher=require('playwright')[engine];
 const origin='http://127.0.0.1:'+port,cabinet=await openCabinet({origin,env}),seed=await seedCabinet(cabinet);
 await prepare?.(cabinet,seed);
 const server=await serveCabinet(cabinet,{port,delay}),browser=await launcher.launch({args}),errors=[];
 t.after(async()=>{await browser.close();await server.close();await cabinet.close()});
 return {origin,cabinet,seed,errors,
  async page(role,viewport){
   const context=await browser.newContext({viewport,locale:'ro-RO',timezoneId:'Europe/Bucharest'});
   if(role){const [name,value]=seed[role].split('=');await context.addCookies([{name,value,url:origin,httpOnly:true,sameSite:'Lax'}])}
   const page=await context.newPage();page.setDefaultTimeout(15000);
   page.on('pageerror',e=>errors.push(String(e)));
   page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text())});
   return page;
  },
  async noOverflow(page){
   const wide=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   if(wide>1)throw Error('Horizontal overflow of '+wide+'px at '+page.url());
   // Text squeezed into a column of single letters does not overflow, but nobody can read it.
   const squeezed=await page.evaluate(()=>[...document.querySelectorAll('#workflow-main *')].filter(e=>{const own=[...e.childNodes].filter(n=>n.nodeType===3&&n.data.trim().length>7);if(!own.length||!e.checkVisibility?.()||e.closest('svg,select,.sr-only'))return false;const b=e.getBoundingClientRect(),size=parseFloat(getComputedStyle(e).fontSize);return b.width>1&&b.width<size*2.2&&b.height>size*6}).map(e=>e.textContent.trim().slice(0,40)));
   if(squeezed.length)throw Error('Squeezed text at '+page.url()+': '+squeezed.slice(0,4).join(' | '));
  },
  // Opens every fold on the screen, then looks for text or icons that spill out of the box drawn around them.
  async openFolds(page){
   for(let i=0;i<4;i++){const n=await page.evaluate(()=>{const d=[...document.querySelectorAll('#workflow-main details:not([open]),.clientwrap details:not([open])')].filter(e=>e.checkVisibility()&&!e.closest('.topbar,.hc-preferences,.profile-menu'));d.forEach(e=>{e.open=true});return d.length});if(!n)break;await page.waitForTimeout(120)}
   await page.waitForLoadState('networkidle').catch(()=>{});
  },
  async spills(page){return page.evaluate(()=>{
   const out=[],scope=document.querySelector('#workflow-main')||document.querySelector('.clientwrap')||document.body,wide=innerWidth;
   const scrolls=e=>{for(let x=e;x&&x!==document.body;x=x.parentElement){const o=getComputedStyle(x);if(/auto|scroll/.test(o.overflowX)&&x.scrollWidth>x.clientWidth+1)return true}return false};
   for(const e of scope.querySelectorAll('button,a,summary,label,h1,h2,h3,h4,p,small,strong,b,span,td,th,dd,dt,li,.pill,legend')){
    if(!e.checkVisibility()||e.closest('.sr-only,svg,select'))continue;const box=e.getBoundingClientRect();if(box.width<4)continue;
    const boxed=e.matches('button,a.btn,.btn,.pill')||parseFloat(getComputedStyle(e).borderLeftWidth)>0;let lo=1e9,hi=-1e9;
    const texts=[...e.childNodes].filter(n=>n.nodeType===3&&n.data.trim());for(const n of texts){const r=document.createRange();r.selectNodeContents(n);for(const q of r.getClientRects()){lo=Math.min(lo,q.left);hi=Math.max(hi,q.right)}}
    if(boxed)for(const v of e.querySelectorAll(':scope>svg,:scope>span')){const q=v.getBoundingClientRect();if(q.width&&getComputedStyle(v).position!=='absolute'){lo=Math.min(lo,q.left);hi=Math.max(hi,q.right)}}
    if(hi<0)continue;const say=(e.innerText||'').trim().replace(/\s+/g,' ').slice(0,40);
    if(boxed&&(hi>box.right+2||lo<box.left-2))out.push('iese din buton: '+say);
    else if((hi>wide+1||lo<-1)&&!scrolls(e))out.push('iese din ecran: '+say);
   }
   return [...new Set(out)].slice(0,12)})},
  async shot(page,name){const dir=process.env.BROWSER_SHOTS;if(!dir)return;mkdirSync(dir,{recursive:true});await page.screenshot({path:dir+'/'+name+'.png',fullPage:true})}
 };
}
