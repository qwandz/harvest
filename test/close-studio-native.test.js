import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {unstable_splitSqlQuery} from 'wrangler';
import {unzipSync,strFromU8} from 'fflate';import worker from '../src/worker.js';import {annualChecks,ANNUAL_CATEGORIES} from '../src/close-studio.js';import {parseBalances,compareOpening} from '../src/year-opening.js';
test('opening balances: Romanian amounts, one-ban imbalance, repeated and unclosed accounts',()=>{
 const same='1012;0;1.234.567,89\n5121;1.234.567,89;0';assert.equal(compareOpening(same,same).total,123456789);
 assert.throws(()=>compareOpening(same,same.replace('567,89;0','567,88;0')),/debit și credit/);assert.throws(()=>parseBalances('5121;1;0\n5121;0;1'),/două ori/);assert.throws(()=>parseBalances('5121;1.234;0'),/neclară/);assert.throws(()=>parseBalances('5121;1'),/Rândul 1/);
 const open='607;10;0\n5121;0;10';assert.deepEqual(compareOpening(open,open).unclosed,['607']);assert.deepEqual(compareOpening(open,'5121;10;0\n401;0;10').differences.map(d=>d.account),['401','5121','607']);
});
test('annual checklist requires every category once and explicit source/exception reason',()=>{
 const empty=ANNUAL_CATEGORIES.map(([category])=>({category,state:'pending',document:'',note:''}));
 assert.deepEqual(annualChecks(empty),empty);
 assert.throws(()=>annualChecks(empty.slice(1)));
 assert.throws(()=>annualChecks(empty.map((x,i)=>i?x:{...x,state:'reviewed'})));
 assert.throws(()=>annualChecks(empty.map((x,i)=>i?x:{...x,state:'not_applicable'})));
 assert.throws(()=>annualChecks(empty.map((x,i)=>i?x:{...x,document:crypto.randomUUID()})));
});
test('native D1/R2 close studio and bulk: atomic corrections, period locks, immutable snapshots, annual source drift and verified ZIP',{timeout:120000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'close-studio'},r2Buckets:{FILES:'close-files'},host:'127.0.0.1',port:0}));
 try{
 const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),env={DB,FILES},origin='https://example.invalid';
 for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8')).map(s=>DB.prepare(s)));
 const a=crypto.randomUUID(),b=crypto.randomUUID(),foreign=crypto.randomUUID(),year='2025',period=year+'-01',day=period+'-05';
 for(const w of ['w','other'])await DB.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(w,w).run();
 for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await DB.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(id,w,'Synthetic firm',cui).run();
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',a,'client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  await DB.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused').run();
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');await DB.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,id,Math.floor(Date.now()/1000)+3600).run();
 }
 await DB.batch([DB.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')"),DB.prepare("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w',?)").bind(a)]);
 let n=0;const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++n%250+1),...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  if(status!==null)assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r;
 };
 const j=async(...args)=>(await call(...args)).json(),scope=(mode,client=a,v=mode==='month'?period:year)=>'/close-studio?'+new URLSearchParams({client,mode,[mode==='month'?'period':'year']:v});
 await call(scope('month'),'GET',null,401,'');await call(scope('month'),'GET',null,403,'b');await call(scope('month'),'GET',null,403,'c');await call(scope('month'),'GET',null,404,'d');
 const accounts=[];for(const [code,name] of [['411','Original'],['701','Revenue'],['461','Replacement']]){
  const row=(await j('/work-accounts','POST',{client:a,code,name,confirm:true},201)).account;accounts.push(row);
 }
 const [from,credit,to]=accounts,create=async(when=day)=> (await j('/journal-drafts','POST',{client:a,entry_date:when,description:'Synthetic work entry',lines:[{account_id:from.id,account_revision:from.revision,side:'debit',amount:'12.34'},{account_id:credit.id,account_revision:credit.revision,side:'credit',amount:'12.34'}],confirm:true},201)).draft;
 const d1=await create(),d2=await create();
 const proposal={client:a,period,from:{id:from.id,revision:from.revision},to:{id:to.id,revision:to.revision},drafts:[d1,d2].map(({id,revision})=>({id,revision}))};
 await call('/journal-bulk-correction?client='+foreign+'&period='+period,'GET',null,404);
 const pre=await j('/journal-bulk-correction','POST',{...proposal,action:'preview'});
 assert.equal(pre.changed_lines,2);assert.equal(pre.edits[0].debit,1234);
 await call('/journal-bulk-correction','POST',{...proposal,action:'apply',source_hash:'f'.repeat(64),confirm:true},400);
 const race=await Promise.all([call('/journal-bulk-correction','POST',{...proposal,action:'apply',source_hash:pre.source_hash,confirm:true},null),call('/journal-bulk-correction','POST',{...proposal,action:'apply',source_hash:pre.source_hash,confirm:true},null)]);
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);const applied=await race.find(r=>r.status===200).json();assert.equal(applied.count,2);
 await call('/journal-bulk-correction','POST',{...proposal,action:'apply',source_hash:pre.source_hash,confirm:true},409);
 for(const d of [d1,d2]){
  const row=await DB.prepare('SELECT lines FROM journal_drafts WHERE id=?').bind(d.id).first();assert.equal(JSON.parse(row.lines)[0].account_id,to.id);
  const versions=(await DB.prepare('SELECT event FROM journal_draft_versions WHERE draft_id=? ORDER BY version_no').bind(d.id).all()).results;assert.deepEqual(versions.map(x=>x.event),['created','edited']);
 }
 const third=await create(),fourth=await create();
 const p2={...proposal,drafts:[third,fourth].map(({id,revision})=>({id,revision}))};
 const p2prev=await j('/journal-bulk-correction','POST',{...p2,action:'preview'});
 await j('/journal-drafts/'+fourth.id,'PATCH',{revision:fourth.revision,entry_date:day,description:'Changed by accountant',lines:[{account_id:from.id,account_revision:from.revision,side:'debit',amount:'12.34'},{account_id:credit.id,account_revision:credit.revision,side:'credit',amount:'12.34'}],confirm:true});
 await call('/journal-bulk-correction','POST',{...p2,action:'apply',source_hash:p2prev.source_hash,confirm:true},409);
 assert.equal((await DB.prepare('SELECT revision FROM journal_drafts WHERE id=?').bind(third.id).first()).revision,third.revision);
 // Stale preview may not seal; seal locks insertion, modification, archive and moving from a different month.
 const first=await j(scope('month'));assert.equal(first.current.summary.active,4);
 const fifth=await create();await call('/close-studio','POST',{client:a,action:'seal',period,version:0,source_hash:first.current.hash,reason:'Synthetic close',confirm:true},409);
 let live=await j(scope('month'));
 const seal=async(p)=>{const r=await j(scope('month',a,p));return j('/close-studio','POST',{client:a,action:'seal',period:p,version:r.latest?.version||0,source_hash:r.current.hash,reason:'Synthetic verified work period',confirm:true},201);};
 live=await seal(period);assert.equal(live.latest.state,'sealed');assert.equal(live.current.summary.active,5);
 await call('/journal-drafts','POST',{client:a,entry_date:day,description:'Must block',lines:[{account_id:from.id,account_revision:from.revision,side:'debit',amount:'1'},{account_id:credit.id,account_revision:credit.revision,side:'credit',amount:'1'}],confirm:true},409);
 await call('/journal-drafts/'+fifth.id+'/archive','POST',{revision:fifth.revision,confirm:true},409);
 await call('/journal-bulk-correction','POST',{...proposal,action:'preview'},409);
 const feb=await create(year+'-02-05');
 await call('/journal-drafts/'+feb.id,'PATCH',{revision:feb.revision,entry_date:day,description:'Must block moving',lines:[{account_id:from.id,account_revision:from.revision,side:'debit',amount:'12.34'},{account_id:credit.id,account_revision:credit.revision,side:'credit',amount:'12.34'}],confirm:true},409);
 const reopen=async(r)=>j('/close-studio','POST',{client:a,action:'reopen',period:r.period,version:r.latest.version,source_hash:r.latest.source_hash,reason:'Synthetic corrections required',confirm:true},201);
 assert.equal((await reopen(live)).latest.state,'reopened');await create();await seal(period);
 for(let i=2;i<=12;i++)await seal(year+'-'+String(i).padStart(2,'0'));
 const original=crypto.randomUUID(),bytes=new TextEncoder().encode('Synthetic preparation original');const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex'),object='w/'+a+'/'+original;
 await DB.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,'w',?,'owner','upload','other','Synthetic report','application/pdf',?,?,'approved','{}',?)").bind(original,a,object,sha,year+'-12').run();
 await FILES.put(object,bytes);
 const checks=ANNUAL_CATEGORIES.map(([category],i)=>({category,state:i===0?'reviewed':'not_applicable',document:i===0?original:'',note:i?'Synthetic scope explanation':''}));
 const annual={client:a,year,version:0,state:'prepared',checks};
 await call('/close-studio','POST',{...annual,checks:checks.map((c,i)=>i?c:{...c,document:crypto.randomUUID()}),action:'preview-annual'},409);
 const av=await j('/close-studio','POST',{...annual,action:'preview-annual'});assert.equal(av.ready,true);assert.equal(av.snapshot.months.length,12);
 const dossier=await j('/close-studio','POST',{...annual,action:'save-annual',source_hash:av.hash,reason:'Synthetic calendar-year dossier',confirm:true},201);
 assert.equal(dossier.saved.state,'prepared');assert.equal(dossier.stale,false);
 // The new year keeps a link to these exact approved balances.
 const open={client:a,year,final:'cont;debit;credit\n1012;0;200,00\n5121;1.200,50;0\n121;0;1.000,50',opening:'1012\t0\t200\n121\t0\t1000.50\n5121\t1200,50\t0'},Y='/year-opening',openQ=Y+'?client='+a+'&year='+year;
 assert.equal((await j(Y,'POST',open)).exact,true);
 const okOpen={...open,confirm:true,version:0,dossier_id:dossier.saved.id,reason:''};
 await call(Y,'POST',{...okOpen,opening:open.opening.replace('1200,50','1200,51')},400);
 const moved={...okOpen,opening:'1012;0;200\n117;0;1000,50\n5121;1200,50;0'};await call(Y,'POST',moved,400);await call(Y,'POST',{...okOpen,dossier_id:crypto.randomUUID()},400);
 const kept=await j(Y,'POST',okOpen,201);assert.equal(kept.latest.state,'matched');assert.equal(kept.latest.dossier_id,dossier.saved.id);assert.equal(kept.stale,false);
 await call(Y,'POST',okOpen,400);assert.equal((await j(Y,'POST',{...moved,version:1,reason:'Rezultat trecut în 117'},201)).latest.differences.length,2);
 await assert.rejects(DB.prepare('DELETE FROM year_openings').run(),/year_opening_immutable/);
 const pack={client:a,year,version:dossier.saved.version,source_hash:dossier.saved.source_hash,action:'pack',confirm:true};
 const result=await call('/close-studio','POST',pack);assert.equal(result.headers.get('Content-Type'),'application/zip');
 const unzip=unzipSync(new Uint8Array(await result.arrayBuffer())),manifest=JSON.parse(strFromU8(unzip['manifest.json']));
 assert.equal(manifest.originals.length,1);assert.equal(manifest.originals[0].sha256,sha);assert.deepEqual(unzip[manifest.originals[0].path],bytes);
 const months=JSON.parse(strFromU8(unzip['sigilii-lunare.json']));assert.equal(months.length,12);assert.equal(months[0].drafts.length,6);
 await FILES.put(object,new Uint8Array(bytes.length));await call('/close-studio','POST',pack,409);await FILES.put(object,bytes);
 const sealedJan=await j(scope('month'));await reopen(sealedJan);
 assert.equal((await j(scope('annual'))).stale,true);assert.equal((await j(openQ)).stale,true);await call(Y,'POST',{...okOpen,version:2},409);await call('/close-studio','POST',pack,409);
 await assert.rejects(DB.prepare("UPDATE work_month_seals SET reason='tampered'").run(),/close_seal_immutable/);
 await assert.rejects(DB.prepare("DELETE FROM work_annual_dossiers").run(),/close_annual_immutable/);
 assert.deepEqual((await DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
 }finally{await mf.dispose();}
});
