import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {assetCloseHTML} from '../src/asset-close-ui.js';
import worker from '../src/worker.js';
import {activeAssetClose,fxCloseEvidence,inventoryEvidence,lifecycleEvidence} from '../src/asset-close-work.js';
import {accountingDay} from '../src/workflow.js';

const id=()=>crypto.randomUUID(),today=accountingDay(),asset=(name,location)=>({id:id(),code:name,name,kind:'equipment',location,revision:id(),archived_at:null});
const closeDate='2025-01-31',fx={observed_on:closeDate,rows:[{position:'Cont A',currency:'JPY',foreign_amount:'100.00',carrying_ron:'3.00',rate:'3.0741',multiplier:'100',source_date:'2025-01-31',source:'Curs declarat BNR sample'}]};
test('exact close comparison respects source date, multiplier, signed values, duplicate positions and no guessed holiday',()=>{
 const p=fxCloseEvidence(fx);assert.equal(p.rows[0].converted_ron_minor,307);assert.equal(p.summary.difference_ron_minor,7);
 assert.equal(fxCloseEvidence({...fx,rows:[{...fx.rows[0],foreign_amount:'-100.00',carrying_ron:'-3.00'}]}).summary.difference_ron_minor,-7);
 assert.equal(fxCloseEvidence({...fx,rows:[{...fx.rows[0],foreign_amount:'-0.01',carrying_ron:'0',rate:'1.5',multiplier:'1'}]}).summary.converted_ron_minor,-2);
 for(const edit of [{currency:['JPY']},{currency:'RON'},{rate:'1e3'},{rate:'0'},{rate:'1.23456'},{multiplier:'0'},{multiplier:'1\n'},{source_date:'2024-12-31'},{source_date:'2025-02-01'},{foreign_amount:100}])assert.throws(()=>fxCloseEvidence({...fx,rows:[{...fx.rows[0],...edit}]}));
 assert.throws(()=>fxCloseEvidence({...fx,observed_on:'2025-01-30'}));assert.throws(()=>fxCloseEvidence({...fx,rows:[fx.rows[0],{...fx.rows[0],position:' cont   a '}]}));
});
test('lifecycle continuity and declared inventory coverage are distinct from stock quantity',()=>{
 const a=asset('A','Room A'),b=asset('B',null);
 const initial={observed_on:'2025-01-01',operation:'modernize',before_state:'active',after_state:'active',before_value:'100.00',after_value:'120.00'};
 const first={id:id(),observed_on:initial.observed_on,payload:lifecycleEvidence(initial,a,[])};
 assert.equal(first.payload.delta,2000);
 assert.throws(()=>lifecycleEvidence({...initial,before_value:'100',after_value:'150'},a,[first]));
 const next=lifecycleEvidence({...initial,operation:'suspend',before_value:'120',after_value:'120',after_state:'suspended'},a,[first]);assert.equal(next.after_state,'suspended');
 assert.throws(()=>lifecycleEvidence({...initial,operation:'reactivate',before_value:'120',after_value:'120'},a,[first]));
 const reverse={id:id(),reversal_of:first.id};assert.equal(activeAssetClose([first,reverse]).length,0);
 const rows=[{asset:a.id,revision:a.revision,status:'damaged',observed_location:'Room B'},{asset:b.id,revision:b.revision,status:'not_checked',observed_location:''}];
 const p=inventoryEvidence(rows,[a,b]);assert.equal(p.summary.damaged,1);assert.equal(p.summary.location_mismatch,1);assert.equal(p.summary.not_checked,1);
 assert.throws(()=>inventoryEvidence([rows[0]],[a,b]));assert.throws(()=>inventoryEvidence([rows[0],rows[0]],[a,b]));assert.throws(()=>inventoryEvidence([{...rows[0],revision:id()},rows[1]],[a,b]));assert.throws(()=>inventoryEvidence([{...rows[0],status:'missing'},rows[1]],[a,b]));
});
test('Romanian view exposes scope, physical observation and exact FX limitations',()=>{
 for(const mode of ['asset-lifecycle','asset-inventory','fx-close-evidence']){
  const s={mode,client:'',asset:'',data:null,loading:false,error:''},html=assetCloseHTML([{id:'x',name:'<script>',cui:'123'}],s);
  assert.match(html,/Alege firma/);assert.match(html,/&lt;script&gt;/);assert(!html.includes('<script>'));
 }
});
test('native D1/R2 Worker entry: asset/firm isolation, immutable source snapshots, complete inventory CAS, close batch & correction',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'asset-close-test'},r2Buckets:['FILES'],host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),env={DB:db,FILES:await mf.getR2Bucket('FILES')};
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 const a=id(),b=id(),foreign=id(),as1=asset('TEST1','Depozit A'),as2=asset('TEST2','Depozit B'),other=asset('TEST3','Depozit C'),doc=id();
 for(const w of ['w','other'])await db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(w,w).run();
 for(const [cid,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(cid,w,'Sintetic',cui).run();
 
 const sha=async v=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))).toString('hex');
 for(const [name,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',a,'client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  await db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(name,w,client,name+'@example.invalid',name,name+'-test',role,'unused').run();
  const hash=await sha(char.repeat(64));await db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,name,Math.floor(Date.now()/1000)+3600).run();
 }
 await db.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')").run();
 for(const [asset,cid] of [[as1,a],[as2,a],[other,b]])await db.prepare('INSERT INTO work_assets(id,workspace_id,client_id,code,code_key,name,kind,location,revision,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(asset.id,'w',cid,asset.code,asset.code,asset.name,asset.kind,asset.location,asset.revision,'owner').run();
 await db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data) VALUES(?,'w',?,'owner','upload','other','Synthetic original','application/pdf',?,?,'approved','{}')").bind(doc,a,doc,'a'.repeat(64)).run();
 const base='https://example.invalid/api/asset-close-work',query=(mode,asset='',client=a)=>'?client='+client+'&mode='+mode+'&asset='+asset;
 let attempt=0;
 const call=async(q='',data=null,code=200,who='a')=>{const req=new Request(base+q,{method:data?'POST':'GET',headers:{Origin:'https://example.invalid','CF-Connecting-IP':'192.0.2.'+(++attempt),'Content-Type':'application/json',...(who?{Cookie:'harvest_session='+who.repeat(64)}:{})},body:data?JSON.stringify(data):undefined});const r=await worker.fetch(req,env);if(code!==null)assert.equal(r.status,code,(await r.clone().text()));return {...await r.json(),httpStatus:r.status};};
 const common={client:a,mode:'asset-lifecycle',asset:as1.id,asset_revision:as1.revision,revision:'',action:'record',confirm:true,reference:'Synthetic',observed_on:'2025-01-01',document_id:doc};
 const v={...common,operation:'modernize',before_state:'active',after_state:'active',before_value:'100',after_value:'120'};
 await call(query('asset-lifecycle',as1.id),null,401,'');await call(query('asset-lifecycle',as1.id),null,403,'b');await call(query('asset-lifecycle',as1.id),null,403,'c');await call(query('asset-lifecycle',as1.id),null,404,'d');await call(query('asset-lifecycle',other.id),null,404);
 const first=await call('',v,201);await call('',v,409);
 const before=await call(query('asset-lifecycle',as1.id));assert.equal(before.entries[0].payload.delta,2000);assert.equal(before.entries[0].source_current,1);
 await db.prepare('UPDATE documents SET updated_at=? WHERE id=?').bind('2025-12-31',doc).run();
 assert.equal((await call(query('asset-lifecycle',as1.id))).entries[0].source_current,0);
 await call('',{...common,revision:first.id,operation:'suspend',before_state:'active',after_state:'suspended',before_value:'100',after_value:'100'},400);
 await call('',{client:a,mode:'asset-lifecycle',asset:as1.id,asset_revision:as1.revision,revision:first.id,action:'reverse',confirm:true,entry_id:first.id,reason:'Corecție'},201);
 const inv={client:a,mode:'asset-inventory',asset:'',asset_revision:null,revision:'',action:'record',confirm:true,reference:'Count',observed_on:today,rows:[{asset:as1.id,revision:as1.revision,status:'present',observed_location:'Depozit A'},{asset:as2.id,revision:as2.revision,status:'not_checked',observed_location:''}]};
 await call('',{...inv,rows:[inv.rows[0]]},400);const race=await Promise.all([call('',inv,null),call('',inv,null)]);assert.deepEqual(race.map(r=>r.httpStatus).sort(),[201,409]);const count=race.find(r=>r.httpStatus===201);assert.equal((await call(query('asset-inventory'))).entries[0].payload.summary.not_checked,1);
 await call('',{...inv,revision:count.id},409);
 const revised=id();await db.prepare("UPDATE work_assets SET location='Depozit X',revision=? WHERE id=?").bind(revised,as1.id).run();assert.equal((await call(query('asset-inventory'))).entries[0].register_changed,true);
 const fxPayload={client:a,mode:'fx-close-evidence',asset:'',asset_revision:null,revision:'',action:'record',confirm:true,reference:'Close',...fx};
 const x=await call('',fxPayload,201);assert.equal((await call(query('fx-close-evidence'))).entries[0].payload.summary.difference_ron_minor,7);await call('',{...fxPayload,revision:x.id},409);
 await assert.rejects(db.prepare('UPDATE asset_close_events SET reference=? WHERE id=?').bind('bad',x.id).run(),/asset_close_immutable/);
 await assert.rejects(db.prepare('DELETE FROM asset_close_events WHERE id=?').bind(x.id).run(),/asset_close_immutable/);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM journal_drafts').first()).n,0);assert.equal((await env.FILES.list()).objects.length,0);
 const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'asset_close.%'").all()).results;assert.equal(audit.length,4);assert(audit.every(r=>r.detail===''));
 }finally{await mf.dispose();}
});
