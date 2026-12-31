// Browser harness: built app + actual Worker + local D1/R2, synthetic data only.
import {existsSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {openCabinet,serveCabinet,seedCabinet} from '../support/cabinet.js';
const require=createRequire(import.meta.url);
export const SIZES={phone:{width:390,height:844},desktop:{width:1440,height:900}};
export async function openBrowser(t,{port,env={},delay,prepare,args=[]}={}){
 if(!existsSync(new URL('../../dist/index.html',import.meta.url)))throw Error('Rulează npm run build înaintea testelor de browser.');
 const {chromium}=require('playwright');
 const origin='http://127.0.0.1:'+port,cabinet=await openCabinet({origin,env}),seed=await seedCabinet(cabinet);
 await prepare?.(cabinet,seed);
 const server=await serveCabinet(cabinet,{port,delay}),browser=await chromium.launch({args}),errors=[];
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
  async shot(page,name){const dir=process.env.BROWSER_SHOTS;if(!dir)return;mkdirSync(dir,{recursive:true});await page.screenshot({path:dir+'/'+name+'.png',fullPage:true})}
 };
}
