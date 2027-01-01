// Photographs the real, built app for the public page: node scripts/landing-screens.mjs <folder>
// Firms, people and amounts are invented; the screens are the product itself. Needs npm run build, Playwright and ffmpeg.
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadLaws} from '../src/law-library.js';
import {openCabinet,serveCabinet,PASSWORD,SECRET} from '../test/support/cabinet.js';
const {chromium}=createRequire(import.meta.url)('playwright'),OUT=process.argv[2]||'public/ecrane',port=8290,origin='http://127.0.0.1:'+port,view={width:390,height:800},period='2026-12';
mkdirSync(OUT,{recursive:true});const tmp=mkdtempSync(join(tmpdir(),'ecrane-'));
const FIRMS=[['Brutăria din Colț SRL','87654321'],['Atelier Verde SRL','87654322'],['Cafeneaua Veche SRL','87654323']];
const receipt=`<body style="margin:0;width:720px;height:960px;background:linear-gradient(140deg,#8d6a48,#6f4f33);display:grid;place-items:center"><div style="width:430px;transform:rotate(-2deg);background:#fdfcf7;padding:34px 30px;font:22px/1.5 monospace;color:#222;box-shadow:0 22px 50px #0007"><center><b>PAPETĂRIA CENTRALĂ</b><br>Str. Mare nr. 4<br><br></center>HÂRTIE A4 &nbsp; 2 x 25,00<br>BIBLIORAFT 5 x 10,00<br><hr>TOTAL TVA 21% &nbsp; 17,36<br><b style="font-size:31px">TOTAL &nbsp; 100,00</b><br>CARD &nbsp; 100,00<br><br><center>12.12.2026 &nbsp; 10:42<br>BON FISCAL</center></div></body>`;
const xml=readFileSync(new URL('../test/sample-invoice.xml',import.meta.url),'utf8');
const invoice=(no,day,seller,sellerCui,buyer,buyerCui,net,what)=>{const vat=(net*.21).toFixed(2),all=(net*1.21).toFixed(2);return xml.replace('RO12345678','@S').replace('RO87654321','@B').replace('DEMO-001',no).replace('2026-12-26','2026-12-'+day).replace('DEMO FURNIZOR SRL',seller).replace('@S','RO'+sellerCui).replace('DEMO CLIENT SRL',buyer).replace('@B','RO'+buyerCui).replaceAll('>21.00<','>'+vat+'<').replaceAll('>100.00<','>'+net.toFixed(2)+'<').replaceAll('>121.00<','>'+all+'<').replace('>50.00<','>'+(net/2).toFixed(2)+'<').replace('Produse demo &amp; servicii',what)};
const maker=await chromium.launch(),drawing=await maker.newPage({viewport:{width:720,height:960}});await drawing.setContent(receipt);await drawing.screenshot({path:tmp+'/bon.png'});await maker.close();
execFileSync('ffmpeg',['-y','-loglevel','error','-loop','1','-i',tmp+'/bon.png','-t','1','-r','10','-pix_fmt','yuvj420p',tmp+'/bon.mjpeg']);
const cab=await openCabinet({origin}),server=await serveCabinet(cab,{port}),{post,enter,json}=cab;
const h={all:async(e,q,...a)=>(await e.DB.prepare(q).bind(...a).all()).results,sql:(e,q,...a)=>e.DB.prepare(q).bind(...a)};while(await loadLaws(cab.env,h,{max:12}));
const browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-video-capture='+tmp+'/bon.mjpeg']});
try{
 const owner=await enter('/setup',{workspace:'Cabinet Marin',name:'Marin Ana',username:'ana.marin',email:'ana@example.invalid',secret:SECRET,password:PASSWORD,workspace_preset:'accountant'}),firms=[];
 for(const [name,cui] of FIRMS)firms.push((await post('/clients',{name,cui,email:'firma'+cui+'@example.invalid'},owner,201)).client);
 const invite=await post('/invite',{client_id:firms[0].id,email:'client@example.invalid'},owner),client=await enter('/invite/redeem',{code:new URL(invite.link).hash.split('=')[1],name:'Ionescu Maria',username:'maria',password:PASSWORD},'192.0.2.21');
 const add=async(firm,body)=>{const f=new FormData();f.set('file',new File([body],'factura.xml',{type:'application/xml'}));f.set('kind','invoice');f.set('client_id',firm.id);f.set('period',period);await json('/documents',{method:'POST',body:f,cookie:owner,code:201})};
 const [b,a,c]=FIRMS;
 await add(firms[0],invoice('MP-2041','04','Moara de Piatră SRL','12345678',...b,1850,'Făină albă, 50 saci'));
 await add(firms[0],invoice('EN-7713','11','Energie Plus SA','12345679',...b,640,'Energie electrică'));
 await add(firms[0],invoice('BC-118','18',...b,...c,2400,'Produse de panificație'));
 await add(firms[1],invoice('LN-88','09','Lemn Nordic SRL','12345680',...a,3200,'Panouri stejar'));
 const open=async cookie=>{const x=await browser.newContext({viewport:view,deviceScaleFactor:2,locale:'ro-RO',timezoneId:'Europe/Bucharest',reducedMotion:'reduce',permissions:['camera']}),[name,value]=cookie.split('=');await x.addCookies([{name,value,url:origin,httpOnly:true,sameSite:'Lax'}]);const p=await x.newPage();p.setDefaultTimeout(15000);return p};
 const shot=async(p,name)=>{await p.addStyleTag({content:'.toast,#toast,[class*=toast]{display:none!important}'});await p.waitForTimeout(500);await p.screenshot({path:tmp+'/'+name+'.png'});execFileSync('ffmpeg',['-y','-loglevel','error','-i',tmp+'/'+name+'.png','-vf','scale=640:-1:flags=lanczos','-c:v','libwebp','-quality','80',OUT+'/'+name+'.webp']);console.log(name)};
 const at=async(p,l,gap=60)=>{await l.evaluate((e,g)=>window.scrollTo(0,e.getBoundingClientRect().top+scrollY-g),gap)};
 const phone=await open(client);await phone.goto(origin+'/#cabinet');await phone.getByRole('heading',{name:'Trimite documente'}).waitFor();await phone.locator('[data-act=client-camera]').first().click();const cam=phone.locator('dialog.cam');await cam.getByRole('button',{name:'Fotografiază actul'}).click();await cam.getByText('1 act fotografiat').waitFor();await shot(phone,'foto');
 const p=await open(owner);
 await p.goto(origin+'/#cabinet');await p.locator('nav:visible').getByRole('button',{name:'Harvest AI',exact:true}).click();await p.getByLabel('Întrebarea ta').fill('Care este cota standard de TVA?');await p.getByRole('button',{name:'Trimite',exact:true}).click();await p.locator('.ha-actions button').first().waitFor();await p.evaluate(()=>{for(const e of document.querySelectorAll('.ha-page *'))if(e.scrollHeight>e.clientHeight+20&&/auto|scroll/.test(getComputedStyle(e).overflowY))e.scrollTop=0});await shot(p,'ai');
 await p.goto(origin+'/#cabinet');await p.locator('.mf-steps').waitFor();await p.getByLabel('Luna',{exact:true}).fill(period);await p.getByLabel('Luna',{exact:true}).blur();
 const teach=p.locator('.mf-body[data-step=teach] form');await teach.first().waitFor();
 for(let i=0;i<8&&await teach.count();i++){const input=p.locator('.mf-rule input').first();if(!await input.count())break;const n=await p.locator('.mf-rule').count();await input.fill(['301','605','707','301'][i]||'628');await p.locator('.mf-rule button').first().click();await p.waitForFunction(n=>document.querySelectorAll('.mf-rule').length<n,n)}
 const clean=p.locator('.mf-body[data-step=clean]');if(!await clean.isVisible())await p.locator('.mf-steps button').nth(2).click();await clean.waitFor();await p.getByLabel('Confirm facturile de mai sus').check();await at(p,p.locator('.mf-steps'));await shot(p,'aprobare');
 await p.getByRole('button',{name:/^Aprobă/}).click();await p.locator('.mf-body[data-step=ready]').waitFor();await p.getByLabel('Confirm predarea').check();await at(p,p.locator('.mf-steps'));await shot(p,'saga');
 await p.goto(origin+'/#view=declaration-queue');await p.locator('.mf-pick').getByLabel('Firma',{exact:true}).selectOption({label:b[0]});await p.locator('.mf-pick').getByLabel('Luna',{exact:true}).fill(period);
 const pick=(l,v)=>p.getByLabel(l).selectOption(v);await pick('Este plătitoare de TVA?','Înregistrare normală');await pick('Are salariați?','Da');await pick('Lucrează cu firme din UE?','Nu');await pick('Cum se impozitează?','Microîntreprindere');await pick('Depune SAF-T?','Aplicabil');await p.getByRole('button',{name:'Salvează'}).click();await pick('Cât de des depune TVA?','Lunar');await p.getByRole('button',{name:'Salvează'}).click();
 const d=p.locator('.mf-decl',{hasText:'D300'});await d.waitFor();await d.getByRole('button',{name:'Completează automat'}).click();
 for(const [l,v] of [['Adresa din registru','Str. Mare 12'],['Banca','Banca'],['IBAN','RO49AAAA1B31007593840000'],['Cod CAEN','1071'],['Pro-rata TVA (%)','0'],['Nume declarant','Marin'],['Prenume declarant','Ana'],['Funcția','Administrator']])await d.getByLabel(l,{exact:true}).fill(v);
 await d.getByRole('button',{name:'Salvează'}).click();await d.locator('.mf-table').waitFor();await at(p,d);await shot(p,'declaratie');
 await p.goto(origin+'/#cabinet');await p.getByRole('button',{name:'Finanțări · '+b[0]}).click();await p.getByRole('heading',{name:'Finanțări · '+b[0]}).waitFor();
 for(let i=0;i<14&&await p.locator('.fu>.fu-ask').count();i++){const box=p.locator('.fu>.fu-ask'),q=await box.locator('h2').innerText(),ans=/județ/.test(q)?'Sibiu':/mărime/.test(q)?'Micro: sub 10 angajați':/insolvență|transport|parc|cercetare/.test(q)?'Nu':'Da',s=box.locator('select');if(await s.count())await s.selectOption(ans);else await box.getByRole('button',{name:ans,exact:true}).click();await box.getByRole('heading',{name:q}).waitFor({state:'detached'})}
 await p.evaluate(()=>scrollTo(0,0));await shot(p,'finantari');
}finally{await browser.close();await server.close();await cab.close();rmSync(tmp,{recursive:true,force:true})}
