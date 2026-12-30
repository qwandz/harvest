import {LEGAL_FORMS} from './client-profiles.js';
import {CLIENT_IMPORT_LIMIT,CLIENT_IMPORT_BYTES,inspectClientRows} from './client-import.js';
import {PILOT,isPilot} from './plans.js';
import {AI_FIELDS,AI_LEARN_LIMIT} from './harvest-ai.js';
async function readBody(req,h){
 h.ok((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()==='application/json','Cerere JSON necesară.');
 const length=Number(req.headers.get('Content-Length'));if(Number.isFinite(length)&&length>CLIENT_IMPORT_BYTES)throw h.err(413,'Cererea depășește 128 KB.');
 if(!req.body)throw h.err(400,'Cerere invalidă.');
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
 try{while(true){const r=await reader.read();if(r.done)break;bytes+=r.value.byteLength;if(bytes>CLIENT_IMPORT_BYTES){await reader.cancel();throw h.err(413,'Cererea depășește 128 KB.')}text+=decoder.decode(r.value,{stream:true})}text+=decoder.decode()}catch(e){if(e.status)throw e;throw h.err(400,'Codificare UTF-8 invalidă.')}finally{reader.releaseLock()}
 let b;try{b=JSON.parse(text)}catch{throw h.err(400,'Cerere JSON invalidă.')}return b;
}
export async function handleClientImport(req,env,u,h){
 const p=new URL(req.url).pathname;
 if(p==='/api/clients/import-hints'){
  h.accountant(u);if(req.method!=='GET')return h.json({error:'Metodă neacceptată.'},405);
  const hints=await h.all(env,'SELECT fingerprint,field,confirmations FROM harvest_ai_hints WHERE workspace_id=? ORDER BY updated_at DESC,fingerprint LIMIT ?',u.workspace_id,AI_LEARN_LIMIT);
  return h.json({hints,limit:AI_LEARN_LIMIT});
 }
 if(p==='/api/clients/import-hints/reset'){
  h.accountant(u);if(req.method!=='POST')return h.json({error:'Metodă neacceptată.'},405);
  await h.limit(req,env,'ai-hints-reset-'+u.workspace_id);
  const b=await readBody(req,h);
  h.ok(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===1&&b.confirm===true,'Confirmă uitarea mapărilor cabinetului.');
  const current=await h.sha(h.tokenFrom(req));
  const condition="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
  const args=[current,u.id,h.now(),u.workspace_id];
  await env.DB.batch([
   h.sql(env,'DELETE FROM harvest_ai_hints WHERE workspace_id=? AND '+condition,u.workspace_id,...args),
   h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?, 'harvest_ai.hints_reset',NULL,'' WHERE changes()>0",h.uuid(),u.workspace_id,u.id)
  ]);
  if(!await h.first(env,'SELECT 1 AS active WHERE '+condition,...args))throw h.err(409,'Sesiunea s-a modificat. Reautentifică-te.');
  const remaining=await h.first(env,'SELECT count(*) n FROM harvest_ai_hints WHERE workspace_id=?',u.workspace_id);
  return h.json({learned_total:remaining.n});
 }
 if(p!=='/api/clients/import')return null;
 h.accountant(u);if(req.method!=='POST')return h.json({error:'Metodă neacceptată.'},405);
 await h.limit(req,env,'client-import-'+u.workspace_id);
 const b=await readBody(req,h);
 h.ok(b&&typeof b==='object'&&b.confirm===true&&Array.isArray(b.rows)&&b.rows.length>0&&b.rows.length<=CLIENT_IMPORT_LIMIT,'Confirmă importul a 1–50 de firme.');
 h.ok(b.rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).every(k=>['name','cui','email','legal_form'].includes(k))&&(!Object.hasOwn(row,'legal_form')||typeof row.legal_form==='string'&&Object.hasOwn(LEGAL_FORMS,row.legal_form))&&typeof row.name==='string'&&typeof row.cui==='string'&&(row.email==null||typeof row.email==='string')),'Cerere invalidă: verifică denumirea, CUI, forma juridică și emailul.');
 const hints=b.learn??[];
 h.ok(Array.isArray(hints)&&hints.length<=AI_FIELDS.length&&hints.every(x=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===2&&typeof x.fingerprint==='string'&&/^[a-f0-9]{64}$/.test(x.fingerprint)&&AI_FIELDS.includes(x.field))&&new Set(hints.map(x=>x.field)).size===hints.length&&new Set(hints.map(x=>x.fingerprint)).size===hints.length,'Mapare Harvest AI invalidă.');
 h.ok(!hints.length||b.confirm_learning===true,'Confirmă separat memorarea mapării.');
 const pilot=isPilot(u),pre=inspectClientRows(b.rows,[],pilot),bad=pre.filter(r=>r.errors.length);
 if(bad.length)throw h.err(400,'Importul conține rânduri invalide sau CUI-uri duplicate. Verifică previzualizarea.');
 const current=await h.sha(h.tokenFrom(req)),rows=pre.map((r,i)=>({id:h.uuid(),audit:h.uuid(),legal_form:b.rows[i].legal_form??null,revision:h.uuid(),name:r.name,cui:r.cui,email:r.email})),payload=JSON.stringify(rows);
 // One INSERT ... SELECT, so the complete list is evaluated as a unit.
 // The write snapshot rechecks workspace, active owner session, normalized
 // duplicates and remaining pilot capacity. No check-then-insert race.
 const condition="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id)) AND NOT EXISTS(SELECT 1 FROM clients c JOIN json_each(?) j WHERE c.workspace_id=? AND ltrim(c.cui,'0')=json_extract(j.value,'$.cui')) AND (?=0 OR (SELECT count(*) FROM clients WHERE workspace_id=?)+?<=?)";
 const insert="INSERT INTO clients(id,workspace_id,name,cui,email) SELECT json_extract(j.value,'$.id'),?,json_extract(j.value,'$.name'),json_extract(j.value,'$.cui'),json_extract(j.value,'$.email') FROM json_each(?) j WHERE "+condition;
 const audit="INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT json_extract(j.value,'$.audit'),?,?, 'client.created',c.id,'bulk_import' FROM json_each(?) j JOIN clients c ON c.id=json_extract(j.value,'$.id') WHERE c.workspace_id=?";
 try{await env.DB.batch([
  h.sql(env,insert,u.workspace_id,payload,current,u.id,h.now(),u.workspace_id,payload,u.workspace_id,pilot?1:0,u.workspace_id,rows.length,PILOT.clients),
  h.sql(env,audit,u.workspace_id,u.id,payload,u.workspace_id),
  h.sql(env,`INSERT INTO client_profiles(workspace_id,client_id,legal_form,source,revision)
   SELECT c.workspace_id,c.id,json_extract(j.value,'$.legal_form'),'import',json_extract(j.value,'$.revision')
   FROM json_each(?) j JOIN clients c ON c.id=json_extract(j.value,'$.id')
   WHERE c.workspace_id=? AND json_extract(j.value,'$.legal_form') IS NOT NULL`,payload,u.workspace_id),
  // Only a successfully inserted batch can teach the classifier. No source
  // column names, values, file name or raw file are written to this table.
  ...hints.map(x=>h.sql(env,"INSERT INTO harvest_ai_hints(workspace_id,fingerprint,field) SELECT ?,?,? WHERE (SELECT count(*) FROM clients c JOIN json_each(?) j ON c.id=json_extract(j.value,'$.id') WHERE c.workspace_id=?)=? AND (EXISTS(SELECT 1 FROM harvest_ai_hints WHERE workspace_id=? AND fingerprint=?) OR (SELECT count(*) FROM harvest_ai_hints WHERE workspace_id=?)<?) ON CONFLICT(workspace_id,fingerprint) DO UPDATE SET field=excluded.field, confirmations=CASE WHEN field=excluded.field THEN min(confirmations+1,1000) ELSE 1 END,updated_at=CURRENT_TIMESTAMP",u.workspace_id,x.fingerprint,x.field,payload,u.workspace_id,rows.length,u.workspace_id,x.fingerprint,u.workspace_id,AI_LEARN_LIMIT))
 ])}catch(e){if(/unique|constraint/i.test(String(e?.message??'')))throw h.err(409,'Datele cabinetului s-au modificat. Reîncarcă lista și verifică dublurile.');throw e;}
 const saved=await h.first(env,"SELECT count(*) AS n FROM clients c JOIN json_each(?) j ON c.id=json_extract(j.value,'$.id') WHERE c.workspace_id=?",payload,u.workspace_id);
 if(saved.n!==rows.length){
  if(pilot){const n=await h.first(env,'SELECT count(*) AS n FROM clients WHERE workspace_id=?',u.workspace_id);if(n.n+rows.length>PILOT.clients)throw h.err(429,'Pilotul include maximum '+PILOT.clients+' firme de test. Nu a fost importată nicio firmă.');}
  throw h.err(409,'Importul nu a fost efectuat. Lista sau sesiunea s-a modificat; reîncarcă și verifică dublurile.');
 }
 const learned=hints.length?await h.first(env,'SELECT count(*) n FROM harvest_ai_hints WHERE workspace_id=?',u.workspace_id):null;
 return h.json({imported:saved.n,...(learned?{learned_total:learned.n}: {})},201);
}
