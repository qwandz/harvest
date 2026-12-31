import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {accountantNav,accountantMenu,navCommands,scopeBar,primaryRoutes,MENU} from '../src/accountant-nav.js';
import {filterTools,allToolsCount} from '../src/workspace-preset-ui.js';

test('six direct destinations and the full tool directory remain available',()=>{
 assert.deepEqual(primaryRoutes.map(x=>x[0]),['home','clients','documents','declaration-queue','hub','assistant']);
 for(const mobile of [true,false]){
  const html=accountantNav('declaration-work',()=>'',mobile);
  assert.equal(html.match(/<button/g).length,6);
  assert.equal(html.match(/aria-current/g).length,1);
  assert.match(html,/nav:hub/);
 }
 const strip=scopeBar({firm:'<img>',period:'2026-12'});
 assert.doesNotMatch(strip,/<img>/);assert.match(strip,/decembrie 2026/);
 assert.equal(scopeBar({}),'','no firm and no month, no extra row');
 // The menu holds every place once; the phone drawer leaves out what the bottom bar already shows.
 const names=MENU.flatMap(([,rows])=>rows.map(r=>r[0]));assert.equal(new Set(names).size,names.length);for(const [r] of primaryRoutes)assert.ok(names.includes(r));
 const full=accountantMenu('archive',()=>''),drawer=accountantMenu('home',()=>'',true);
 assert.equal(full.match(/<button/g).length,names.length);assert.match(full,/data-act="nav:documents" class="nav active" aria-current="location"/);
 assert.equal(drawer.match(/<button/g).length,names.length-primaryRoutes.length);assert.match(drawer,/nav:connections/);
 assert.equal(filterTools('').flatMap(g=>g.items).length,allToolsCount);
 assert.ok(filterTools('declaratii').length);
});

const browser=['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/opt/google/chrome/chrome'].find(x=>existsSync(x));
test('Chromium checks accountant controls at 320, 390, 768, 1366 and 683 CSS pixels', {skip:!browser&&!process.env.GITHUB_ACTIONS,timeout:50000},async t=>{
 assert.ok(browser,'Chrome required on the Linux checks runner');
 const tmp=mkdtempSync(join(tmpdir(),'harvest-ui-'));
 const modules=['accountant-nav','tool-map','workspace-preset-ui','workspace-presets','workspace-navigation','today-board-ui','amef-check','driver-report'];
 const styles=['style','workflow-redesign','everyday-navigation','harvest-palette','dashboard-module-design','dashboard-ux-refit','accountant-nav'];
 const read=path=>readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
 const css=styles.map(x=>read(x+'.css')).join('\n').replace(/@import[^;]+;/g,'');
 const page=`<!doctype html><html lang="ro"><meta charset="utf-8"><style>${css}</style><body><div id="root"></div><script type="module">
 import {accountantNav,accountantMenu,navCommands,scopeBar,mountToolFinder} from '/accountant-nav.js';
 import {boardHTML,bindPreview} from '/today-board-ui.js';
 import {inspectXML,mountAmef,amefPanel} from '/amef-check.js';
 import {mountReport,reportPanel} from '/driver-report.js';
 const width=innerWidth;
 try{
 const ic=()=>'<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="7"/></svg>';
 const root=document.getElementById('root');
 const rows=Array.from({length:20},(_,i)=>({name:'Companie sintetică '+i,cui:'12345678',title:'D300 · 2026-12',kind:'filing',state:'rejected',period:'2026-12',due:'2026-12-31',priority:0}));
 root.innerHTML='<div class="shell"><aside class="sidebar"><nav class="workspace-sidebar-nav">'+accountantMenu('home',ic)+'</nav></aside><main class="main"><div class="topbar"><div class="flex">'+navCommands(ic)+'</div></div>'+scopeBar({firm:'Societate sintetică pentru verificarea numelor foarte lungi',period:'2026-12'})+'<details open id="today-board" class="wf-review-card"><summary>Astăzi · lucrări</summary>'+boardHTML({page:0,size:20,counts:{all:20,correction:3,review:4,today:0,late:1,waiting:0,undated:0},filter:'all',rows})+'</details></main><nav class="mobile-nav hc-dock">'+accountantNav('home',ic,true)+'</nav></div>';
 mountToolFinder(root);
 const check=(condition,m)=>{if(!condition)throw Error(m)};
 const links=[...document.querySelectorAll(width<=850?'.hc-dock button':'.sidebar button')];
 check(links.length===(width<=850?6:${MENU.flatMap(g=>g[1]).length})&&links.every(x=>x.clientWidth>0&&x.scrollWidth<=x.clientWidth+1),'labels');
 for(const el of document.querySelectorAll('.hc-context,.hc-dock,#today-board')){
  const rect=el.getBoundingClientRect();
  check(rect.right<=width+1&&rect.left>=-1&&el.scrollWidth<=el.clientWidth+1,'overflow '+el.className+' '+el.scrollWidth+'/'+el.clientWidth);
 }
 bindPreview(root,rows);
 const last=root.querySelector('[data-preview="19"]');
 last.scrollIntoView({block:'center'});last.focus();
 const top=last.getBoundingClientRect().top;
 last.click();
 const panel=root.querySelector('.hc-inspect');
 check(panel.open&&panel.textContent.includes('Companie sintetică 19')&&panel.scrollWidth<=panel.clientWidth+1,'panel');
 panel.querySelector('button').click();
 check(document.activeElement===last&&Math.abs(last.getBoundingClientRect().top-top)<2,'return row');
 if(width===390){
  const fixture=document.createElement('div');
  root.append(fixture);fixture.innerHTML=amefPanel+reportPanel;
  const scope={cui:'12345678',period:'2026-12',serial:'TEST'};
  const form=fixture.querySelector('form');
  mountAmef(form,scope);
  const xml='<msj xmlns="mfp:anaf:dgti:a4202:declaratie:v1" idM="m" an="2026" luna="12" cif="12345678"><rT idR="r"/></msj>';
  const files=new DataTransfer();
  files.items.add(new File([xml],'test.xml'));
  form.elements.xml.files=files.files;
  await form.elements.xml.onchange();
  check(!form.querySelector('fieldset').disabled,'header '+form.querySelector('[role=alert]').textContent);
  mountReport(fixture,{period:scope.period,client:{name:'Test',cui:scope.cui},device:{driver:'Test',serial:scope.serial,first_day:'2026-12-01'},days:[{state:'verified',reports:1,date:'2026-12-01',cents:123456789}],today:'2026-12-01'});
  fixture.querySelector('[data-preview-report]').click();
  check(fixture.querySelector('pre').textContent.includes('1.234.567,89 lei'),'amount');
  fixture.querySelector('[data-requests]').dispatchEvent(new Event('input',{bubbles:true}));
  check(fixture.querySelector('[data-save-report]').hidden,'outdated preview');
  fixture.remove();
 }
 const trigger=document.querySelector('[data-hc-search]');trigger.focus();trigger.click();
 check(document.querySelectorAll('.hc-results button').length===13,'everyday tools first');
 const input=document.querySelector('.hc-finder input');
 input.value='declaratii';input.dispatchEvent(new Event('input'));
 input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown'}));
 check(document.activeElement===document.querySelector('.hc-results button'),'keyboard');
 document.querySelector('.hc-finder header button').click();
 setTimeout(()=>parent.postMessage({width,result:document.activeElement===trigger?'pass':'focus'},location.origin),50);
 }catch(e){parent.postMessage({width,result:e.message},location.origin)}
 </script></html>`;
 const widths=[320,390,768,1366,683];
 const server=createServer((req,res)=>{
  if(req.url==='/'){
   res.setHeader('Content-Type','text/html');
   // Only one frame can own keyboard focus. Finish its assertions before loading the next width.
   return res.end(`<!doctype html><body><pre id="results"></pre><script>
    const widths=${JSON.stringify(widths)};
    function next(){
     if(!widths.length)return;
     const frame=document.createElement('iframe');
     frame.style.cssText='border:0;height:740px;width:'+widths.shift()+'px';
     frame.src='/frame';
     onmessage=e=>{
      if(e.origin!==location.origin||e.source!==frame.contentWindow)return;
      document.querySelector("pre").textContent+=e.data.width+"="+e.data.result+";";
      frame.remove();next();
     };
     document.body.append(frame);
    }
    next();
   </script>`);
  }
  if(req.url==='/frame'){res.setHeader('Content-Type','text/html');return res.end(page)}
  if(modules.some(m=>req.url==='/'+m+'.js')){res.setHeader('Content-Type','text/javascript');return res.end(read(req.url.slice(1)))}
  res.writeHead(404);res.end();
 });
 t.after(()=>{server.closeAllConnections();server.close();rmSync(tmp,{recursive:true,force:true})});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const {stdout}=await promisify(execFile)(browser,['--headless','--no-sandbox','--disable-background-networking','--disable-gpu','--disable-dev-shm-usage','--user-data-dir='+tmp,'--virtual-time-budget=4000','--dump-dom','http://127.0.0.1:'+server.address().port+'/'],{timeout:40000});
 const report=stdout.match(/<pre id="results">([^<]*)/i)?.[1]||'no results';
 for(const w of widths)assert.ok(report.includes(w+'=pass;'),report);
});
