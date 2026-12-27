import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {summarizeZEvidence,zMonthDays,Z_EVIDENCE_LIMIT} from '../src/z-evidence.js';import {zIdentity} from '../src/paperwork.js';
const taxi={number:'10',device:'DEMOAAA',date:'2026-12-01',currency:'RON',zMode:'taxi',zWarning:'',total:100.25,net:null,vat:null,cash:null,card:null,other:null,km:null,passengerKm:null,trips:null};
const rec=(id,data,status='approved',period='2026-12',extra={})=>({id,name:'demo-'+id+'.pdf',data,status,intake_period:period,duplicate_key:data?zIdentity(data):null,identity_count:1,...extra});
test('Z calendar counts observed dates only, including review/rejection, and exact eligible total requires identity and validation',()=>{
 assert.equal(zMonthDays('2028-02').length,29);assert.equal(zMonthDays('2027-02').length,28);
 const rows=[
 rec('a',taxi,'approved','2026-11'),rec('b',{...taxi,number:'12',date:'2026-12-03',total:0}),rec('c',{...taxi,device:'DEMOBBB',number:'1',total:10},'exported'),
 rec('d',{...taxi,number:'1',device:'DEMOCCC',date:'2026-12-02'}),rec('e',{...taxi,number:'0001',device:'DEMOCCC',date:'2026-12-02'},'review'),
 rec('f',{...taxi,device:'DEMODDD',date:'2026-12-04'},'approved','2026-12',{identity_count:2}),
 rec('g',{...taxi,number:'11',device:'',date:'2026-12-05'}),rec('h',{...taxi,number:'13',date:'2026-12-06',total:1.001}),
 rec('i',null),rec('j',{...taxi,number:'9',date:'2026-11-30'}),rec('k',{...taxi,number:'15',date:'2026-12-07'},'rejected')
 ];
 const r=summarizeZEvidence(rows,'2026-12');
 assert.equal(r.observed_days,7);assert.equal(r.eligible_days,2);assert.equal(r.eligible,3);assert.equal(r.total_cents,11025);assert.equal(r.duplicate_documents,3);assert.equal(r.invalid_dates,1);assert.equal(r.outside_month,1);assert.equal(r.unclear_identity,2);
 assert.equal(r.days[0].reports,2);assert.equal(r.days[0].cents,11025);assert.equal(r.days[1].cents,0);assert.equal(r.days[1].eligible,0);
 assert.equal(r.days[30].reports,0);assert.equal(r.sources.find(x=>x.id==='b').cents,0);assert.equal(r.sources.find(x=>x.id==='h').cents,null);
 assert(r.sources.find(x=>x.id==='a').flags.includes('dossier_mismatch'));assert(r.sources.find(x=>x.id==='e').flags.includes('duplicate'));
 assert(r.warnings.some(x=>x.serial==='DEMOAAA'&&x.from===11&&x.to===11));
 const no=summarizeZEvidence([],'2026-12');assert.equal(no.observed_days,0);assert.equal(no.total_cents,null);assert.equal(no.days.length,31);
 const legacy=summarizeZEvidence([rec('badkey',taxi,'approved','2026-12',{duplicate_key:null})],'2026-12');assert.equal(legacy.eligible,0);assert(legacy.sources[0].flags.includes('identity_key'));
});
const adapter=db=>({prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}}});
test('Z evidence API selects exact month by report date or assigned dossier, bounds source rows and isolates owner/tenant',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const origin='https://example.invalid',env={DB:adapter(db)};
 try{
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','23456789'],['big','w','34567890'],['c3','other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic '+id,cui);
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 db.exec("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic'); INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c1')");
 const insert=(id,data,status='approved',period='2026-12',c='c1',w='w',u='owner',kind='z',key=typeof data==='object'&&data?zIdentity(data):null)=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period,duplicate_key,raw_text,note) VALUES(?,?,?,?,'upload',?,?,'application/pdf',?,?,?,?,?,?,?,?)").run(id,w,c,u,kind,id+'.pdf',w+'/'+c+'/'+id,id,status,typeof data==='string'?data:JSON.stringify(data),period,key,'DO-NOT-EXPOSE-RAW','DO-NOT-EXPOSE-NOTE');
 insert('a',taxi,'approved','2026-11');insert('b',{...taxi,number:'12',date:'2026-12-03',total:0},'approved',null);insert('c',{...taxi,number:'1',device:'DEMOBBB',total:10},'exported');
 insert('d',{...taxi,number:'1',device:'DEMOCCC',date:'2026-12-02'});insert('e',{...taxi,number:'0001',device:'DEMOCCC',date:'2026-12-02'},'review');
 insert('f',{...taxi,device:'DEMODDD',date:'2026-12-04'});insert('foutside',{...taxi,device:'DEMODDD',date:'2026-11-29'},'review','2026-11');
 insert('g',{...taxi,number:'11',device:'',date:'2026-12-05'});insert('h',{...taxi,number:'13',date:'2026-12-06',total:1.001});insert('i','{malformed');
 insert('j',{...taxi,number:'9',date:'2026-11-30'});insert('k',{...taxi,number:'15',date:'2026-12-07'},'rejected');insert('l',{...taxi,number:'16',date:'2026-12-08',total:true});
 insert('unassigned','{malformed','review',null);insert('otherfirm',taxi,'approved','2026-12','c2');insert('otherworkspace',taxi,'approved','2026-12','c3','other','foreign');insert('invoice',taxi,'review','2026-12','c1','w','owner','invoice');
 const call=async(patch={},who='a',status=200,method='GET')=>{
  const q=new URLSearchParams({client:'c1',period:'2026-12',...patch});const r=await worker.fetch(new Request(origin+'/api/z-evidence?'+q,{method,headers:{Origin:origin,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{})}}),env);
  assert.equal(r.status,status,r.status===status?'':await r.clone().text());return r.json();
 };
 const r=await call();assert.equal(r.matched,12);assert.equal(r.sources.length,12);assert.equal(r.observed_days,8);assert.equal(r.eligible,3);assert.equal(r.total_cents,11025);assert.equal(r.invalid_dates,1);assert.equal(r.outside_month,1);assert.equal(r.unassigned_invalid,1);assert.equal(r.duplicate_documents,3);
 assert.equal(r.counts.review,1);assert.equal(r.counts.rejected,1);assert.equal(r.counts.exported,1);assert.equal(r.counts.approved,9);
 assert.equal(r.sources.find(x=>x.id==='l').cents,null);assert(r.sources.find(x=>x.id==='l').flags.includes('amount'));
 assert(r.sources.find(x=>x.id==='f').flags.includes('duplicate'));assert(!r.sources.some(x=>x.id==='foutside'));
 assert(!JSON.stringify(r).includes('DO-NOT-EXPOSE'));assert(!r.sources.some(x=>['otherfirm','otherworkspace','invoice'].includes(x.id)));
 const no=await call({period:'2026-10'});assert.equal(no.matched,0);assert.equal(no.total_cents,null);assert.equal(no.days.length,31);
 assert.equal((await call({client:'c2'})).total_cents,10025);
 await call({client:'c3'},'a',404);await call({},'d',404);await call({},'b',403);await call({},'c',403);await call({},'',401);await call({period:'2026-13'},'a',400);await call({bad:'1'},'a',400);await call({},'a',405,'POST');
 for(let i=0;i<Z_EVIDENCE_LIMIT;i++)insert('large-'+i,{...taxi,number:String(i+1)},'review','2026-12','big');
 const full=await call({client:'big'});assert.equal(full.matched,Z_EVIDENCE_LIMIT);assert.equal(full.total_cents,null);assert.equal(full.sources.length,500);
 insert('large-more',{...taxi,number:'999'},'review','2026-12','big');
 const capped=await call({client:'big'});assert.equal(capped.matched,501);assert.equal(capped.over_limit,true);assert.deepEqual(capped.sources,[]);assert.equal(capped.total_cents,null);
 assert.equal(db.prepare("SELECT count(*) n FROM audit").get().n,0);assert.equal(db.prepare("SELECT status FROM documents WHERE id='a'").get().status,'approved');
 }finally{db.close()}
});
