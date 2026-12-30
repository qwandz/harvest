import {validPeriod,validDueDate} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';
const yesNo=['Da','Nu'];
export const attributes={
 legal:['Formă juridică',['SRL','SA','PFA','II','IF','ONG','Altă formă']],
 income:['Determinarea venitului',['Sistem real','Normă de venit','Alt mod','Nu se aplică']],
 regime:['Regim fiscal',['Profit','Microîntreprindere','Venit','Alt regim']],
 vat:['TVA',['Înregistrare normală','Cod special','Neînregistrat']],
 frequency:['Perioadă TVA',['Lunar','Trimestrial','Semestrial','Anual','Altă perioadă','Nu se aplică']],
 staff:['Salariați',yesNo],eu:['Operațiuni UE',yesNo],amef:['Aparat fiscal',yesNo],
 saft:['SAF-T',['Aplicabil','Neaplicabil']],
 year:['Exercițiu financiar',['Calendaristic','Modificat']],
};
export const unknown='De verificat';
export function vectorForMonth(rows,month){
 if(!validPeriod(month))throw Error('Lună invalidă.');
 const last=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).toISOString().slice(0,10),first=month+'-01';
 const facts={},reviews=[];
 for(const key of Object.keys(attributes)){
  const events=rows.filter(r=>r.attribute===key).sort((a,b)=>b.starts.localeCompare(a.starts)||b.seq-a.seq);
  const current=events.find(r=>r.starts<=last);
  const value=!current||current.ends&&current.ends<last?unknown:current.value;
  const prior=events.find(r=>r.starts<=first);
  const changed=!!(current&&current.starts>first||prior?.ends&&prior.ends>=first&&prior.ends<last);
  const seq=events.reduce((n,x)=>Math.max(n,x.seq),0);
  facts[key]={value,changed,seq,source:current||null};
  if(changed)reviews.push([key,attributes[key][0]+' · schimbare în cursul lunii. Verifică separat perioadele.']);
 }
 const yes=key=>facts[key].value==='Da'&&!facts[key].changed;
 if(yes('staff'))reviews.push(['D112','Salariați declarați. Verifică D112 și perioada statului de salarii.']);
 if(yes('eu'))reviews.push(['D390','Operațiuni UE. Verifică tipul operațiunii și eventuala raportare D390.']);
 if(yes('amef'))reviews.push(['Z','Aparat fiscal declarat. Compară seriile și rapoartele Z.']);
 if(facts.vat.value==='Înregistrare normală'&&!facts.vat.changed)reviews.push(['D300','TVA înregistrată. Verifică D300 și periodicitatea din vector.']);
 if(facts.saft.value==='Aplicabil'&&!facts.saft.changed)reviews.push(['D406','SAF-T marcat aplicabil. Verifică perioada și fișierele D406.']);
 if(facts.year.value==='Modificat')reviews.push(['year','Exercițiu modificat. Confirmă începutul și sfârșitul înainte de planificare.']);
 return {facts,reviews};
}
export async function handleTaxVector(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/tax-vector')return null;
 h.accountant(u);
 const write=req.method==='POST';
 if(!write&&req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const b=write?await readBoundedJSON(req,h.err,2048):Object.fromEntries(url.searchParams);
 h.ok(b&&typeof b.client==='string'&&b.client,'Alege firma.');
 const c=await h.checkClient(env,u,b.client),scope=[u.workspace_id,c.id,c.cui];
 if(!write){
  h.ok(validPeriod(b.month),'Lună invalidă.');
  const events=await h.all(env,`SELECT attribute,seq,starts,ends,value,evidence FROM tax_vector_events WHERE workspace_id=? AND client_id=? AND cui=? ORDER BY starts DESC,seq DESC`,...scope);
  return h.json({...vectorForMonth(events,b.month),events});
 }
 h.ok(b.confirm===true&&c.cui===b.cui&&typeof b.attribute==='string'&&Object.hasOwn(attributes,b.attribute)&&
  [unknown,...attributes[b.attribute][1]].includes(b.value)&&Number.isSafeInteger(b.seq)&&b.seq>=0&&validDueDate(b.starts)&&
  (b.ends===null||validDueDate(b.ends)&&b.ends>=b.starts)&&typeof b.evidence==='string'&&/^[\p{L}\p{N}][\p{L}\p{N} ._/-]{0,99}$/u.test(b.evidence)&&!/[0-9]{13}/.test(b.evidence),
  'Verifică valoarea, intervalul și referința documentului. Nu include date personale.');
 const id=h.uuid();
 const [saved]=await env.DB.batch([
  h.sql(env,`INSERT INTO tax_vector_events(id,workspace_id,client_id,cui,attribute,seq,starts,ends,value,evidence,actor)
   SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=? AND cui=?)
   AND EXISTS(SELECT 1 FROM sessions s JOIN users a ON a.id=s.user_id WHERE s.hash=? AND s.expires>? AND a.id=? AND a.workspace_id=? AND a.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=a.id))
   AND coalesce((SELECT MAX(seq) FROM tax_vector_events WHERE workspace_id=? AND client_id=? AND cui=? AND attribute=?),0)=?`,
   id,...scope,b.attribute,b.seq+1,b.starts,b.ends,b.value,b.evidence,u.id,...scope,await h.sha(h.tokenFrom(req)),h.now(),u.id,u.workspace_id,...scope,b.attribute,b.seq),
  h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'vector.updated',?,? WHERE changes()=1",h.uuid(),u.workspace_id,u.id,id,b.attribute)
 ]);
 if(!saved.meta.changes)throw h.err(409,'Profilul s-a schimbat. Reîncarcă înainte de a continua.');
 return h.json({id},201);
}

// Preview only. A planned D700 never updates confirmed events.
export function vectorProposal(events,key,starts,value){
 if(!validDueDate(starts)||!Object.hasOwn(attributes,key)||!attributes[key][1].includes(value))
  throw Error('Selectează data și valoarea propusă.');
 const rows=events.filter(e=>e.attribute===key).sort((a,b)=>b.starts.localeCompare(a.starts)||b.seq-a.seq);
 const previous=rows.find(x=>x.starts<=starts);
 const before=previous&&(!previous.ends||previous.ends>=starts)?previous.value:unknown;
 if(before===value)throw Error('Valoarea propusă coincide cu cea din evidență la această dată.');
 const next=rows.findLast(x=>x.starts>starts);
 const month=starts.slice(0,7);
 const proposed=[...events,{attribute:key,starts,seq:(rows.reduce((max,e)=>Math.max(max,e.seq),0)+1),value}];
 const reviews=vectorForMonth(proposed,month).reviews.map(([,label])=>label);
 const impact={staff:'D112 și perioadele de salarizare',vat:'D300, D394 și data schimbării regimului TVA',
  frequency:'perioadele de raportare TVA și termenele deschise',eu:'D390 și verificările VIES',
  regime:'D100, D101 și perioada de tranziție',saft:'calendarul D406 și tipul raportării',
  year:'închiderea exercițiului și raportările anuale',legal:'aplicabilitatea declarațiilor pentru noua formă',
  amef:'rapoartele Z și aparatele active',income:'perioada și sursele din dosarul titularului'};
 return {before,value,month,starts,prior:previous?.evidence??null,next:next?.starts??null,
  impact:impact[key],reviews};
}
