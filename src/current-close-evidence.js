import {readBoundedJSON} from './request-limits.js';
import {validPeriod,accountingDay} from './workflow.js';
import {projectDraftLedger,DRAFT_LEDGER_LIMITS} from './draft-ledger-reports.js';
const base='/api/current-close-evidence',PAGE=25,VIEW_LIMIT=100,ROLL_LIMIT=500,VERSION_LIMIT=50,SELECTION_LIMIT=25,RAW_LIMIT=900000;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const version=v=>Number.isSafeInteger(v)&&v>=1&&v<VERSION_LIMIT;
const shape=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v)?v.trim():null;
const code=v=>typeof v==='string'&&/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(v);
const key=v=>JSON.stringify([v.account_id,v.code,v.name]);
const same=(a,b)=>a.account_id===b.id&&a.code===b.code&&a.name===b.name;
const periodOk=v=>validPeriod(v)&&v<=accountingDay().slice(0,7);
const sum=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('Limita calculului exact a fost depășită.');return n};
const queryOk=(q,allowed)=>[...q.keys()].every(k=>allowed.includes(k)&&q.getAll(k).length===1);
function accountInput(a){
 if(!shape(a,['account_id','code','name'])||!uuid(a.account_id)||!code(a.code)||clean(a.name,160)!==a.name)throw Error('Alege instantaneul exact al contului.');
 return {account_id:a.account_id,code:a.code,name:a.name};
}
export function closeSignedCents(value){
 if(value===''||value===null)return null;
 if(typeof value!=='string'||!/^[-+]?\d{1,10}(?:[.,]\d{1,2})?$/.test(value))throw Error('Sumă RON exactă cu maximum două zecimale sau câmp necunoscut.');
 const [w,f='']=value.replace(/^[-+]/,'').split(/[.,]/),n=Number(w)*100+Number(f.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n>999999999999)throw Error('Sumă peste limita de lucru.');
 return n===0?0:value.startsWith('-')?-n:n;
}
export function closeViewSelection(input){
 if(!input||typeof input!=='object')throw Error('Selecție nevalidă.');
 if(input.mode==='snapshots'){
  if(!shape(input,['mode','snapshots'])||!Array.isArray(input.snapshots)||input.snapshots.length<1||input.snapshots.length>SELECTION_LIMIT)throw Error('Selectează 1–25 instantanee de cont.');
  const snapshots=input.snapshots.map(accountInput),seen=new Set(snapshots.map(key));
  if(seen.size!==snapshots.length)throw Error('Instantanee duplicate.');
  return {mode:'snapshots',snapshots:snapshots.sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0)};
 }
 if(input.mode==='prefix'&&shape(input,['mode','prefix'])&&code(input.prefix))return {mode:'prefix',prefix:input.prefix};
 if(input.mode==='range'&&shape(input,['mode','from','to'])&&code(input.from)&&code(input.to)&&input.from<=input.to)return {mode:'range',from:input.from,to:input.to};
 throw Error('Prefix sau interval lexical de coduri nevalid.');
}
const currentTuple=(a,accounts)=>accounts.find(c=>c.id===a.account_id);
const hasTuple=(a,report,accounts)=>report.accounts.some(x=>x.key===key(a))||accounts.some(c=>same(a,c));
export function closeFilterView(report,accounts,selection){
 if(report.withheld)return {accounts:[],missing:[],changed:[],subset_totals:null};
 const select=selection.mode==='snapshots'?new Set(selection.snapshots.map(key)):null,
 filtered=report.accounts.filter(a=>select?select.has(a.key):selection.mode==='prefix'?a.code.startsWith(selection.prefix):a.code>=selection.from&&a.code<=selection.to);
 const tracked=selection.mode==='snapshots'?selection.snapshots:filtered.map(({account_id,code,name})=>({account_id,code,name}));
 const missing=tracked.filter(a=>!hasTuple(a,report,accounts));
 const changed=tracked.filter(a=>{const curr=currentTuple(a,accounts);return !curr||!same(a,curr)||curr.archived_at!=null}).map(a=>({...a,current:currentTuple(a,accounts)||null}));
 const subset_totals=filtered.reduce((t,a)=>({debit:sum(t.debit,a.debit),credit:sum(t.credit,a.credit),net:sum(t.net,a.net_movement)}),{debit:0,credit:0,net:0});
 return {accounts:filtered,missing,changed,subset_totals};
}
export function closeRollSnapshot(report,accounts,input){
 if(report.withheld)throw Error('Controlul ciornelor este indisponibil; nu se calculează rulaje parțiale.');
 const account=accountInput(input.account);
 if(!hasTuple(account,report,accounts))throw Error('Instantaneul exact al contului nu mai este disponibil.');
 const a=report.accounts.find(x=>x.key===key(account));
 // A validated whole-month population with no matching line has zero OBSERVED
 // draft movement only. Other snapshots of the same id remain separate.
 const movement={debit:a?.debit??0,credit:a?.credit??0,net:a?.net_movement??0,line_count:a?.line_count??0,draft_count:a?.draft_count??0};
 const other_snapshots=report.accounts.filter(x=>x.account_id===account.account_id&&x.key!==key(account)).map(({account_id,code,name})=>({account_id,code,name}));
 if(other_snapshots.length>50)throw Error('Peste 50 de instantanee diferite pentru cont; nu se salvează o fișă parțială.');
 const opening_cents=closeSignedCents(input.opening),closing_cents=closeSignedCents(input.closing),opening_reference=clean(input.opening_reference,180),closing_reference=clean(input.closing_reference,180);
 if(!opening_reference||!closing_reference||opening_reference.normalize('NFC').toLocaleLowerCase('ro')===closing_reference.normalize('NFC').toLocaleLowerCase('ro'))throw Error('Declară două referințe distincte pentru valorile de început și de final.');
 const predicted_cents=opening_cents===null?null:sum(opening_cents,movement.net),difference_cents=predicted_cents===null||closing_cents===null?null:sum(closing_cents,-predicted_cents),current=currentTuple(account,accounts);
 return {account,movement,opening_cents,closing_cents,predicted_cents,difference_cents,opening_reference,closing_reference,comparison:difference_cents===null?'incomplete':difference_cents===0?'matched':'mismatch',account_changed:!current||!same(account,current)||current.archived_at!=null,other_snapshots,basis:'draft_snapshot_only'};
}
// Same bounded current active-draft SQLite JSON shape checks as the existing
// draft report. The shared projectDraftLedger function is the only calculator.
// Raw JSON strings from a single SQL snapshot are also the mutation guard.
const draftsSQL=`(SELECT json_group_array(json_patch(json_object('id',d.id,'entry_date',d.entry_date,'description',d.description,'lines',d.lines,'revision',d.revision,'archived_at',d.archived_at,'shape_ok',
 CASE WHEN json_valid(d.lines) THEN CASE WHEN json_type(d.lines)='array' THEN CASE WHEN EXISTS(
 SELECT 1 FROM json_each(d.lines) j WHERE CASE WHEN j.type<>'object' THEN 1 ELSE json_type(j.value,'$.amount') IS NOT 'integer' OR (SELECT count(*) FROM json_each(j.value))<>6 END
 ) THEN 0 ELSE 1 END ELSE 0 END ELSE 0 END),CASE WHEN d.source_state='manual' THEN '{}' ELSE json_object('source_state',d.source_state) END))
 FROM (SELECT id,entry_date,description,lines,revision,archived_at,source_state FROM journal_drafts_source_view WHERE workspace_id=? AND client_id=? AND archived_at IS NULL ORDER BY id LIMIT ${DRAFT_LEDGER_LIMITS.drafts+1}) d)`;
const accountsSQL=`(SELECT json_group_array(json_object('id',a.id,'code',a.code,'name',a.name,'revision',a.revision,'archived_at',a.archived_at)) FROM
 (SELECT id,code,name,revision,archived_at FROM work_accounts WHERE workspace_id=? AND client_id=? ORDER BY id LIMIT ${DRAFT_LEDGER_LIMITS.accounts+1}) a)`;
async function scopeSource(env,h,s,period){
 const r=await h.first(env,'SELECT '+draftsSQL+' AS drafts_json,'+accountsSQL+' AS accounts_json',...s,...s);
 if(!r||typeof r.drafts_json!=='string'||typeof r.accounts_json!=='string'||new TextEncoder().encode(r.drafts_json).length+new TextEncoder().encode(r.accounts_json).length>RAW_LIMIT)throw h.err(409,'Sursa de lucru depășește limita. Nu se afișează o selecție parțială.');
 let drafts,accounts;try{drafts=JSON.parse(r.drafts_json);accounts=JSON.parse(r.accounts_json)}catch{throw h.err(409,'Sursă de lucru nevalidă.')}
 const report=projectDraftLedger(drafts,accounts.map(a=>a.id),period);
 const source_hash=report.withheld?null:await h.sha(JSON.stringify([period,r.drafts_json,r.accounts_json]));
 return {report,accounts:accounts.length>DRAFT_LEDGER_LIMITS.accounts?[]:accounts,source_hash,raw:r};
}
const sourceGuard='('+draftsSQL+'=? AND '+accountsSQL+'=?)';
const sourceArgs=(s,source)=>[...s,source.raw.drafts_json,...s,source.raw.accounts_json];
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const clientGuard='EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?)';
async function authArgs(req,u,h){return [await h.sha(h.tokenFrom(req)),u.id,u.workspace_id]}
async function assertOwner(req,env,u,h){if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...await authArgs(req,u,h)))throw h.err(403,'Sesiunea proprietarului nu mai este activă.')}
const tables={views:'current_close_views',rollforwards:'current_close_rollforwards'};
const histories={views:'current_close_view_versions',rollforwards:'current_close_roll_versions'};
function project(row,kind){if(!row)return null;return kind==='views'?{...row,selection:JSON.parse(row.selection)}:{...row,account:JSON.parse(row.account_json),snapshot:JSON.parse(row.snapshot)}}
async function stored(env,h,s,kind,id){return h.first(env,'SELECT * FROM '+tables[kind]+' WHERE workspace_id=? AND client_id=? AND id=?',...s,id)}
const stale=(row,source)=>!source.source_hash||source.source_hash!==row.source_hash;
async function currentRoll(row,env,h,s){let source;try{source=await scopeSource(env,h,s,row.period)}catch(e){if(e.status!==409)throw e;source={source_hash:null}}return {...project(row,'rollforwards'),stale:stale(row,source)}}
async function doSource(req,env,u,h,s,period,expected){
 const source=await scopeSource(env,h,s,period);
 if(!source.source_hash||source.source_hash!==expected)throw h.err(409,'Sursa ciornelor este indisponibilă sau s-a modificat. Reîncarcă previzualizarea.');
 return source;
}
export async function handleCurrentCloseEvidence(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const match=p.match(/^\/api\/current-close-evidence\/(views|rollforwards)(?:\/([a-f0-9-]{36})\/(history|archive|review))?$/),kind=match?.[1],id=match?.[2],suffix=match?.[3],preview=p===base+'/preview';
 if(!preview&&(!kind||(id&&!uuid(id))||suffix==='archive'&&kind!=='views'||suffix==='review'&&kind!=='rollforwards'))throw h.err(404,'Registru inexistent.');
 await assertOwner(req,env,u,h);if(m==='POST')await h.limit(req,env,'current-close-evidence-'+u.workspace_id);
 const reply=async (value,status=200)=>{await assertOwner(req,env,u,h);return h.json(value,status)};
 if(m==='GET'){
  const client=q.get('client'),period=q.get('period');
  h.ok(uuid(client),'Alege firma.');await h.checkClient(env,u,client);const s=[u.workspace_id,client];
  if(preview){
   const viewId=q.get('view');h.ok(queryOk(q,['client','period','view'])&&periodOk(period)&&(!viewId||uuid(viewId)),'Alege luna și vederea de lucru.');
   const live=await scopeSource(env,h,s,period);let view=null,filtered=null;
   if(viewId){const row=await stored(env,h,s,'views',viewId);if(!row||row.state!=='active')throw h.err(404,'Vedere indisponibilă.');view=project(row,'views');filtered=closeFilterView(live.report,live.accounts,view.selection)}
   return reply({period,source_hash:live.source_hash,report:live.report,accounts:live.accounts,view,filtered});
  }
  if(suffix==='history'){
   h.ok(queryOk(q,['client']),'Parametri nevalizi.');
   const row=await stored(env,h,s,kind,id);if(!row)throw h.err(404,'Fișă inexistentă.');
   const versions=await h.all(env,'SELECT v.* FROM '+histories[kind]+' v JOIN '+tables[kind]+' r ON r.id=v.record_id WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY v.version DESC LIMIT 51',...s,id);
   if(versions.length>VERSION_LIMIT)throw h.err(409,'Istoric indisponibil.');
   return reply({row:kind==='views'?project(row,kind):await currentRoll(row,env,h,s),versions:versions.map(r=>project(r,kind))});
  }
  if(id)throw h.err(405,'Metodă nepermisă.');
  const pageText=q.get('page')??'0',page=Number(pageText),max=kind==='views'?VIEW_LIMIT:ROLL_LIMIT;
  h.ok(queryOk(q,kind==='views'?['client','page']:['client','period','page'])&&/^\d{1,2}$/.test(pageText)&&page<Math.ceil(max/PAGE)&&(kind==='views'||periodOk(period)),'Alege luna și pagina validă.');
  const rows=await h.all(env,'SELECT * FROM '+tables[kind]+' WHERE workspace_id=? AND client_id=?'+(kind==='views'?'':' AND period=?')+' ORDER BY created_at DESC,id LIMIT 26 OFFSET ?',...s,...(kind==='views'?[]:[period]),page*PAGE);
  if(page===Math.ceil(max/PAGE)-1&&rows.length>PAGE)throw h.err(409,'Limita registrului a fost depășită.');
  let live=null;if(kind==='rollforwards'&&rows.length){try{live=await scopeSource(env,h,s,period)}catch(e){if(e.status!==409)throw e;live={source_hash:null}}}
  return reply({rows:rows.slice(0,PAGE).map(r=>kind==='views'?project(r,kind):{...project(r,kind),stale:stale(r,live)}),page,next:rows.length>PAGE?page+1:null});
 }
 if(m!=='POST'||preview||suffix==='history')throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,16000);h.ok(queryOk(q,[])&&uuid(b?.client)&&b.confirm===true,'Confirmă explicit firma și datele.');
 await h.checkClient(env,u,b.client);const s=[u.workspace_id,b.client],sa=await authArgs(req,u,h);
 let stmt,action,newId=id,expected;
 if(suffix==='archive'){
  h.ok(shape(b,['client','version','confirm'])&&version(b.version),'Confirmă versiunea.');
  const old=await stored(env,h,s,kind,id);if(!old)throw h.err(404,'Vedere inexistentă.');
  if(old.version!==b.version||old.state!=='active')throw h.err(409,'Versiune sau stare depășită.');
  stmt=h.sql(env,"UPDATE current_close_views SET state='archived',version=version+1,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state='active' AND "+owner+' AND '+clientGuard,u.id,...s,id,b.version,...sa,...s);
  expected=b.version+1;action='current_close.view_archived';
 }else if(suffix==='review'){
  h.ok(shape(b,['client','version','state','reason','confirm'])&&version(b.version)&&['pending','reviewed','acknowledged','cancelled'].includes(b.state)&&clean(b.reason,180),'Confirmă starea, versiunea și motivul.');
  const old=await stored(env,h,s,kind,id);if(!old)throw h.err(404,'Fișă inexistentă.');
  if(old.version!==b.version||old.state==='cancelled'||old.state===b.state||old.state!=='pending'&&!['pending','cancelled'].includes(b.state))throw h.err(409,'Versiune sau stare depășită.');
  const snapshot=JSON.parse(old.snapshot);
  h.ok((b.state!=='reviewed'||snapshot.comparison==='matched')&&(b.state!=='acknowledged'||snapshot.comparison!=='matched'),'Diferențele și valorile necunoscute pot fi consemnate, nu marcate concordante.');
  let guard='',ga=[];
  if(b.state!=='cancelled'){const live=await doSource(req,env,u,h,s,old.period,old.source_hash);guard=' AND '+sourceGuard;ga=sourceArgs(s,live)}
  stmt=h.sql(env,"UPDATE current_close_rollforwards SET state=?,reason=?,version=version+1,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+guard,b.state,b.reason.trim(),u.id,...s,id,b.version,...sa,...s,...ga);
  expected=b.version+1;action='current_close.roll_'+({pending:'reopened',reviewed:'reviewed',acknowledged:'acknowledged',cancelled:'cancelled'}[b.state]);
 }else{
  h.ok(periodOk(b.period)&&hash(b.source_hash),'Alege luna și sursa previzualizată.');
  const create=b.id===undefined;h.ok(create?b.version===undefined:uuid(b.id)&&version(b.version),'Identificator sau versiune nevalidă.');
  h.ok(shape(b,kind==='views'?['client','period','source_hash','name','selection','confirm','id','version']:['client','period','source_hash','account','opening','closing','opening_reference','closing_reference','confirm','id','version']),'Date nevalide.');
  const live=await doSource(req,env,u,h,s,b.period,b.source_hash),guard=sourceGuard,ga=sourceArgs(s,live);
  newId=create?h.uuid():b.id;let old=null;if(!create){old=await stored(env,h,s,kind,newId);if(!old)throw h.err(404,'Fișă inexistentă.');if(old.version!==b.version||old.state==='cancelled'||old.state==='archived')throw h.err(409,'Versiune sau stare depășită.')}
  if(kind==='views'){
   const name=clean(b.name,100);h.ok(name,'Declară numele vederii.');
   let selection;try{selection=closeViewSelection(b.selection);if(selection.mode==='snapshots'&&selection.snapshots.some(a=>!hasTuple(a,live.report,live.accounts)))throw Error('Unele instantanee nu mai sunt disponibile.')}catch(e){throw h.err(400,e.message)}
   const name_key=name.normalize('NFC').toLocaleLowerCase('ro'),json=JSON.stringify(selection);
   if(create)stmt=h.sql(env,'INSERT INTO current_close_views(id,workspace_id,client_id,name,name_key,selection,created_by,changed_by) SELECT ?,?,?,?,?,?,?,? WHERE '+owner+' AND '+clientGuard+' AND '+guard+' AND (SELECT count(*) FROM current_close_views WHERE workspace_id=? AND client_id=?)<100 AND NOT EXISTS(SELECT 1 FROM current_close_views WHERE workspace_id=? AND client_id=? AND name_key=?)',newId,...s,name,name_key,json,u.id,u.id,...sa,...s,...ga,...s,...s,name_key);
   else stmt=h.sql(env,"UPDATE current_close_views SET name=?,name_key=?,selection=?,changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state='active' AND "+owner+' AND '+clientGuard+' AND '+guard+' AND NOT EXISTS(SELECT 1 FROM current_close_views WHERE workspace_id=? AND client_id=? AND name_key=? AND id<>?)',name,name_key,json,u.id,...s,newId,b.version,...sa,...s,...ga,...s,name_key,newId);
   action='current_close.view_'+(create?'created':'corrected');
  }else{
   let snapshot;try{snapshot=closeRollSnapshot(live.report,live.accounts,b)}catch(e){throw h.err(400,e.message)}
   const accountKey=key(snapshot.account),accountJson=JSON.stringify(snapshot.account),json=JSON.stringify(snapshot);
   h.ok(json.length<=16000,'Fișa depășește limita instantaneului; nu se salvează parțial.');
   if(create)stmt=h.sql(env,'INSERT INTO current_close_rollforwards(id,workspace_id,client_id,period,account_key,account_json,source_hash,snapshot,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+clientGuard+' AND '+guard+' AND (SELECT count(*) FROM current_close_rollforwards WHERE workspace_id=? AND client_id=? AND period=?)<500 AND NOT EXISTS(SELECT 1 FROM current_close_rollforwards WHERE workspace_id=? AND client_id=? AND period=? AND account_key=?)',newId,...s,b.period,accountKey,accountJson,b.source_hash,json,u.id,u.id,...sa,...s,...ga,...s,b.period,...s,b.period,accountKey);
   else{
    if(old.period!==b.period||old.account_key!==accountKey)throw h.err(409,'Luna și instantaneul contului sunt stabile. Creează o fișă distinctă.');
    stmt=h.sql(env,"UPDATE current_close_rollforwards SET source_hash=?,snapshot=?,state='pending',reason='Corectură declarată',changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND period=? AND account_key=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+' AND '+guard,b.source_hash,json,u.id,...s,b.period,accountKey,newId,b.version,...sa,...s,...ga);
   }
   action='current_close.roll_'+(create?'created':'corrected');
  }
  expected=create?1:b.version+1;
 }
 const auditId=h.uuid(),audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",auditId,u.workspace_id,u.id,action,newId);
 await env.DB.batch([stmt,audit]);
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND user_id=? AND action=? AND target=?',auditId,u.workspace_id,u.id,action,newId))throw h.err(409,'Sursa, sesiunea, versiunea, limita sau identitatea s-a schimbat.');
 const row=await stored(env,h,s,kind,newId);if(!row||row.version!==expected)throw h.err(409,'Versiunea s-a modificat.');
 return reply({row:kind==='views'?project(row,kind):await currentRoll(row,env,h,s)},expected===1?201:200);
}
