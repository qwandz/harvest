import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';
import {validateAssetObservation,summarizeAssetEvidence,litersMilli} from '../src/asset-evidence-work.js';
const today='2026-01-10',date='2026-01-01',base={observed_on:date,reference:'Demo'};
test('exact fuel, interval validation, unknown and incomplete observations',()=>{
 assert.equal(litersMilli('12,345'),12345);
 assert.throws(()=>litersMilli('1.0001'));
 const one={id:'a',...validateAssetObservation({...base,start_km:'100',end_km:'200',liters:'5.125'},'vehicle',today,[])};
 assert.equal(summarizeAssetEvidence([one],'vehicle').rate_hundredths,513);
 assert.throws(()=>validateAssetObservation({...base,start_km:'150',end_km:'250',liters:'1'},'vehicle',today,[one]));
 assert.throws(()=>validateAssetObservation({...base,observed_on:'2025-12-31',start_km:'200',end_km:'300'},'vehicle',today,[one]));
 const two={id:'b',...validateAssetObservation({...base,start_km:'200',end_km:'300',liters:''},'vehicle',today,[one])};
 assert.equal(summarizeAssetEvidence([one,two],'vehicle').rate_hundredths,null);
 assert.equal(summarizeAssetEvidence([one,two,{id:'r',reversal_of:'b'}],'vehicle').rate_hundredths,513);
 const gap={id:'g',...validateAssetObservation({...base,start_km:'201',end_km:'300',liters:'5'},'vehicle',today,[one])};
 assert.equal(summarizeAssetEvidence([one,gap],'vehicle').rate_hundredths,null);
});
test('custody continuity and prior state explicit',()=>{
 const first={id:'a',...validateAssetObservation({...base,from_location:'Depozit A',from_custody:'Rol A',to_location:'Depozit B',to_custody:'Rol B'},'custody',today,[])};
 assert.equal(summarizeAssetEvidence([first],'custody').location,'Depozit B');
 assert.throws(()=>validateAssetObservation({...base,from_location:'Depozit A',from_custody:'Rol A',to_location:'Depozit C',to_custody:'Rol C'},'custody',today,[first]));
 assert.equal(summarizeAssetEvidence([first,{id:'r',reversal_of:'a'}],'custody').location,null);
});
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('asset evidence worker entry, scope, CAS and immutable history',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const c='11111111-1111-4111-8111-111111111111',foreign='22222222-2222-4222-8222-222222222222',origin='https://example.invalid',env={DB:adapter(db)};
 try{
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w] of [[c,'w'],[foreign,'other']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic','12345678');
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',c,'client','b'],['foreign','other',null,'accountant','d']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 const call=async(path,method='GET',data=null,status=200,who='a')=>{const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,Cookie:'harvest_session='+who.repeat(64),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json()};
 const asset=(await call('/work-assets/create','POST',{client:c,kind:'vehicle',code:'TEST1',name:'Synthetic vehicle',location:'Garage',plate:'TEST',confirm:true},201)).id;
 const endpoint='/asset-evidence-work',query=mode=>endpoint+'?client='+c+'&asset='+asset+'&mode='+mode;
 let st=await call(query('vehicle'));assert.equal(st.revision,'');assert.equal(st.asset.id,asset);
 const payload={client:c,asset,mode:'vehicle',asset_revision:st.asset.revision,revision:'',action:'record',confirm:true,...base,start_km:'100',end_km:'200',liters:'8.125'};
 const first=await call(endpoint,'POST',payload,201);
 await call(endpoint,'POST',payload,409);
 await call(query('vehicle'),'GET',null,403,'b');
 await call(query('vehicle'),'GET',null,404,'d');
 st=await call(query('vehicle'));assert.equal(st.summary.rate_hundredths,813);assert.equal(st.revision,first.id);
 await call(endpoint,'POST',{...payload,revision:st.revision,start_km:'150',end_km:'300'},400);
 await call(endpoint,'POST',{...payload,revision:st.revision,action:'reverse',entry_id:first.id,reason:'Demo correction',observed_on:undefined,reference:undefined,start_km:undefined,end_km:undefined,liters:undefined},201);
 st=await call(query('vehicle'));assert.equal(st.summary.active_count,0);assert.equal(st.entries.length,2);
 assert.throws(()=>db.prepare('UPDATE asset_evidence_events SET reference=? WHERE id=?').run('tamper',first.id),/asset_evidence_immutable/);
 assert.equal(db.prepare('SELECT location FROM work_assets WHERE id=?').get(asset).location,'Garage');
 }finally{db.close()}
});
