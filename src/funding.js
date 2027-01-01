// Funding per firm: only programmes whose known conditions are met, one file per request, a document drafted from the firm's own data.
import {readBoundedJSON} from './request-limits.js';
import {liveOwner} from './close-studio.js';
import {validDueDate,accountingDay} from './workflow.js';
import {handleManagementReport} from './management-report.js';
import {aliases,maskQuestion,speak,unsupported} from './assistant.js';
import {PROGRAMMES,QUESTIONS,NETWORK,REGIONS,SOON,FUNDING_CHECKED,validFact,adviceFor,reasonsFor} from './funding-programmes.js';
import {openEuCalls,explainEuCall} from './eu-calls.js';
import {FIRM,knownFacts,factsOf,analyse,openLeads,openScan} from './funding-match.js';
import {nationalProgram} from './national-calls.js';
import {contactFor,stepsFor} from './funding-contacts.js';
import {planFor,sectionPrompt,plainSection,WRITER} from './funding-plan.js';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v),programme=id=>PROGRAMMES.find(p=>p.id===id);
const ACTIVE=['preparing','submitted'];
const OPEN={preparing:['preparing','submitted','dropped'],submitted:['submitted','approved','refused','dropped'],approved:['approved'],refused:['refused'],dropped:['dropped']};
const back=(p,n)=>{const [y,m]=p.split('-').map(Number);return new Date(Date.UTC(y,m-1-n,1)).toISOString().slice(0,7)};
/** Approved RON invoices of the last twelve closed months. A month that cannot be totalled exactly leaves the figures out. */
async function yearFigures(env,h,u,client,today){
 const months=Array.from({length:12},(_,i)=>back(today.slice(0,7),12-i)),out={from:months[0].split('-').reverse().join('.'),to:months[11].split('-').reverse().join('.'),sales:0,sales_count:0,buys:0,buys_count:0};
 try{
  for(const r of await Promise.all(months.map(async m=>{const [y,n]=m.split('-').map(Number),last=new Date(Date.UTC(y,n,0)).getUTCDate();return (await handleManagementReport(new Request('https://harvest.invalid/api/management-report?'+new URLSearchParams({client,period:m,from:m+'-01',to:m+'-'+last,currency:'RON'})),env,u,h)).json()}))){
   if(!r.totals)return {};out.sales+=r.totals.customer.cents;out.sales_count+=r.totals.customer.count;out.buys+=r.totals.supplier.cents;out.buys_count+=r.totals.supplier.count;
  }
 }catch{return {}}
 return out.sales_count||out.buys_count?out:{};
}
/** For a colleague: the same matches and steps, to read, only for a firm given to them. */
export async function staffFunding(env,h,w,client){
 const r=await h.first(env,FIRM+'c.workspace_id=? AND c.id=?',w,client);if(!r)return [];const facts=factsOf(r),leads=await openLeads(env,h),m=analyse(facts,leads,h.now()*1000);
 return [...PROGRAMMES.filter(p=>m.yes.includes(p.id)),...m.leads].map(p=>({name:p.name,benefit:p.benefit,limit:p.limit,lead:!!p.lead,why:reasonsFor(p,facts),steps:stepsFor(p,p.eu&&p.lead?'':planFor(p.kind).title)}));
}
/** For the accountant's chat: what fits the named firm, or which firms already have something that fits. */
export async function fundingAnswer(env,h,w,firms){
 const now=h.now()*1000,[rows,leads]=await Promise.all([h.all(env,FIRM+'c.workspace_id=? ORDER BY c.name LIMIT 2000',w),openLeads(env,h)]),of=r=>analyse(factsOf(r),leads,now);
 if(firms.length){
  const out={lines:[],links:[]};
  for(const r of rows.filter(r=>firms.some(f=>f.id===r.id)).slice(0,3)){
   const m=of(r);out.lines.push(r.name+': '+(m.yes.length?'se potrivesc '+m.yes.length+' finanțări după datele cunoscute.':'nicio finanțare confirmată după datele cunoscute.'));
   for(const p of PROGRAMMES.filter(p=>m.yes.includes(p.id)).slice(0,8))out.lines.push(p.name+': '+p.benefit+'. Se depune la: '+p.where+'.');
   for(const p of m.leads.slice(0,5))out.lines.push('De verificat pentru '+r.name+': '+p.name.slice(0,140)+'. Termen: '+p.limit);
   if(m.questions.length)out.lines.push('De răspuns întâi, pentru '+r.name+': '+QUESTIONS[m.questions[0]].text);out.links.push({label:'Finanțări · '+r.name,act:'client-funding',client:r.id});
  }
  return out;
 }
 const fit=rows.map(r=>({r,n:of(r).yes.length})).filter(x=>x.n).sort((a,b)=>b.n-a.n);
 return {lines:[fit.length?'Firme cu finanțări potrivite după datele cunoscute: '+fit.slice(0,10).map(x=>x.r.name+' ('+x.n+')').join(', ')+'.':'Nicio firmă nu are încă toate răspunsurile pentru finanțări.','Programele verificate de Harvest: '+PROGRAMMES.filter(p=>!p.closes||Date.parse(p.closes)>now).map(p=>p.name).join('; ')+'.','Alte apeluri deschise, citite zilnic și încă de verificat: '+leads.length+'.'],links:[{label:'Finanțări',route:'grant-finder'}]};
}
/** New European calls are shown apart, as leads; only for firms that could take part at all. */
const KNOWN=PROGRAMMES.map(p=>p.eu).filter(Boolean),couldJoin=f=>f.trouble!=='yes'&&f.project!=='no'&&f.size!=='large'&&(!f.form||['srl','sa'].includes(f.form));
const text=(v,max)=>typeof v==='string'&&v.length<=max?v.trim():null;
export async function handleFunding(req,env,u,h){
 const url=new URL(req.url),base='/api/funding',act=url.pathname===base?'':url.pathname.startsWith(base+'/')?url.pathname.slice(base.length+1):null;if(act===null)return null;
 await liveOwner(req,env,u,h);const w=u.workspace_id,today=accountingDay(),now=h.now()*1000;
 const firmOf=async id=>{h.ok(uuid(id),'Alege firma.');const r=await h.first(env,FIRM+'c.workspace_id=? AND c.id=?',w,id);if(!r)throw h.err(404,'Firmă inexistentă.');return {...r,facts_saved:r.facts,...knownFacts(r,JSON.parse(r.facts||'{}'))}};
 const show=async id=>{
  const f=await firmOf(id),facts=factsOf({...f,facts:f.facts_saved}),leads=await openLeads(env,h),{leads:mine,leadAsk,items,missing,...m}=analyse(facts,leads,now),fresh=await openScan(env,h,w,id,{items,missing});
  // A question that only a daily call needs is asked after those of the checked programmes.
  const weight={};for(const a of leadAsk)weight[a.ask]=(weight[a.ask]||0)+1;m.questions=[...new Set([...m.questions,...Object.keys(weight).sort((a,b)=>weight[b]-weight[a])])];
  const [cases,tasks,account,calls]=await Promise.all([
   h.all(env,'SELECT id,programme,state,done,project,figures,plan,submitted_on,reference,revision,updated_at FROM funding_cases WHERE workspace_id=? AND client_id=? ORDER BY updated_at DESC LIMIT 60',w,id),
   h.all(env,"SELECT id,template_key,status,due_date FROM workflow_tasks WHERE workspace_id=? AND client_id=? AND template_key LIKE 'funding:%' AND status<>'cancelled' ORDER BY created_at LIMIT 300",w,id),
   h.first(env,"SELECT 1 yes FROM users WHERE workspace_id=? AND client_id=? AND role='client'",w,id),
   couldJoin(f.facts)?openEuCalls(env,h,KNOWN):[]]);
  const list=cases.map(c=>({...c,done:JSON.parse(c.done),project:JSON.parse(c.project),figures:JSON.parse(c.figures),plan:JSON.parse(c.plan),asked:Object.fromEntries(tasks.filter(t=>t.template_key.startsWith('funding:'+c.id+':')).map(t=>[t.template_key.split(':')[2],{status:t.status,due:t.due_date}]))}));
  const started=(await Promise.all([...new Set(list.map(c=>c.programme).filter(x=>x.startsWith('ro:')&&!mine.some(p=>p.id===x)))].map(x=>nationalProgram(env,h,x)))).filter(Boolean);
  const view=({rules,...p})=>{const plan=planFor(p.kind);return {...p,why:reasonsFor({rules},facts),contact:contactFor({...p,rules}),steps:stepsFor({...p,rules},p.eu&&p.lead?'':plan.title),document:{title:plan.title,questions:plan.questions,sections:plan.sections.map(([k,t])=>[k,t])}}};
  const wanted=new Set([...m.yes,...m.ask.map(a=>a.id),...list.map(c=>c.programme)]);
  return {firm:{id:f.id,name:f.name,cui:f.cui,activity:f.activity||'',caen:f.caen||'',account:!!account},today,checked:FUNDING_CHECKED,facts:f.facts,from:f.from,revision:f.facts_revision,...m,fresh,pending:missing,leads:mine.map(p=>p.id),advice:adviceFor(f.facts,m.yes),calls:calls.filter(c=>!mine.some(p=>p.id==='eu:'+c.id)),
   programmes:[...PROGRAMMES.filter(p=>wanted.has(p.id)),...mine,...started].map(view),
   options:Object.fromEntries(Object.entries(QUESTIONS).map(([k,q])=>[k,q])),cases:list,network:NETWORK.map(n=>({...n,region:n.region?REGIONS[n.region]:''}))};
 };
 if(req.method==='GET'&&!act){
  const c=url.searchParams.get('client');if(c)return h.json(await show(c));
  const [rows,open,scans,leads]=await Promise.all([h.all(env,FIRM+'c.workspace_id=? ORDER BY c.name LIMIT 2000',w),h.all(env,"SELECT client_id,count(*) n FROM funding_cases WHERE workspace_id=? AND state='preparing' GROUP BY client_id",w),h.all(env,'SELECT s.client_id,s.fresh,s.scanned_at,u.name AS person FROM funding_scans s LEFT JOIN firm_responsibilities r ON r.client_id=s.client_id AND r.workspace_id=s.workspace_id LEFT JOIN users u ON u.id=r.primary_user_id WHERE s.workspace_id=?',w),openLeads(env,h)]),by=new Map(open.map(o=>[o.client_id,o.n])),seen=new Map(scans.map(s=>[s.client_id,s])),fits={};
  return h.json({firms:rows.map(r=>{const m=analyse(factsOf(r),leads,now),s=seen.get(r.id);for(const x of m.items)fits[x]=(fits[x]||0)+1;return {id:r.id,name:r.name,cui:r.cui,fit:m.yes.length,lead:m.leads.length,ask:m.missing,cases:by.get(r.id)||0,fresh:s?JSON.parse(s.fresh).filter(x=>m.items.includes(x)).length:0,person:s?.person||''}}),
   scanned:Math.max(0,...scans.map(s=>s.scanned_at)),catalogue:[...PROGRAMMES.filter(p=>!p.closes||Date.parse(p.closes)>now),...leads].map(p=>({id:p.id,kind:p.kind,name:p.name,benefit:p.benefit,who:p.who,limit:p.limit,closes:p.closes,lead:!!p.lead,eu:p.kind==='eu',demand:p.demand||'',url:p.source.url,firms:fits[p.id]||0})).sort((a,b)=>(a.closes||'9').localeCompare(b.closes||'9')),soon:SOON.filter(s=>s.until>=today).map(s=>({name:s.name,opens:s.opens,url:s.source.url})),checked:FUNDING_CHECKED,network:NETWORK.map(n=>({...n,region:n.region?REGIONS[n.region]:''}))});
 }
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 // Answers for a whole cabinet come quickly one after another; only the AI steps are scarce.
 const ai=act==='draft'||act==='explain';await h.limit(req,env,'funding-'+(ai?'ai-':'')+w,ai?120:900);const b=await readBoundedJSON(req,h.err,90000);
 if(act==='explain')return h.json({text:await explainEuCall(env,h,w,b.call)});
 if(act==='facts'){
  const f=await firmOf(b.client);h.ok(b.facts&&typeof b.facts==='object'&&!Array.isArray(b.facts)&&Object.entries(b.facts).every(([k,v])=>validFact(k,v))&&Number.isInteger(b.revision),'Răspuns invalid.');
  const saved=JSON.stringify({...JSON.parse(f.facts_saved||'{}'),...b.facts});
  const r=b.revision===0?await h.first(env,'INSERT INTO funding_facts(workspace_id,client_id,facts,revision,updated_by) VALUES(?,?,?,1,?) ON CONFLICT DO NOTHING RETURNING revision',w,f.id,saved,u.id):await h.first(env,'UPDATE funding_facts SET facts=?,revision=revision+1,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND revision=? RETURNING revision',saved,u.id,w,f.id,b.revision);
  if(!r)throw h.err(409,'Răspunsurile s-au schimbat între timp. Reîncarcă pagina.');return h.json(await show(f.id));
 }
 if(act==='open'){
  const f=await firmOf(b.client),p=programme(b.programme)||await nationalProgram(env,h,b.programme);h.ok(p,'Program necunoscut.');h.ok(analyse(factsOf({...f,facts:f.facts_saved}),p.lead?[p]:[],now).items.includes(p.id),'Firma nu îndeplinește toate condițiile cunoscute ale programului.');
  const id=h.uuid();await env.DB.batch([h.sql(env,'INSERT OR IGNORE INTO funding_cases(id,workspace_id,client_id,programme,created_by) VALUES(?,?,?,?,?)',id,w,f.id,p.id,u.id),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'funding.case_opened',?,? WHERE changes()=1",h.uuid(),w,u.id,id,p.id)]);
  const c=await h.first(env,"SELECT id FROM funding_cases WHERE workspace_id=? AND client_id=? AND programme=? AND state IN ('preparing','submitted')",w,f.id,p.id);return h.json({case:c.id,...await show(f.id)},201);
 }
 h.ok(uuid(b.id),'Alege dosarul.');const c=await h.first(env,'SELECT * FROM funding_cases WHERE id=? AND workspace_id=?',b.id,w);if(!c)throw h.err(404,'Dosar inexistent.');const p=programme(c.programme)||await nationalProgram(env,h,c.programme);if(!p)throw h.err(409,'Programul nu mai este în lista Harvest. Dosarul se poate doar citi.');
 const type=planFor(p.kind),items=[...p.firm.map(x=>'f-'+x[0]),...p.cabinet.map(x=>'c-'+x[0]),...p.confirm.map((_,i)=>'k-'+i)];
 if(act==='save'){
  h.ok(b.revision===c.revision,'Dosarul s-a schimbat între timp. Reîncarcă pagina.');const next={done:JSON.parse(c.done),project:JSON.parse(c.project),plan:JSON.parse(c.plan),state:c.state,submitted_on:c.submitted_on,reference:c.reference,figures:JSON.parse(c.figures)};
  if(b.done!==undefined){h.ok(Array.isArray(b.done)&&b.done.every(x=>items.includes(x))&&new Set(b.done).size===b.done.length,'Listă invalidă.');next.done=b.done}
  if(b.project!==undefined){h.ok(b.project&&typeof b.project==='object'&&Object.entries(b.project).every(([k,v])=>type.questions.some(q=>q.id===k)&&text(v,1000)!==null),'Maximum 1.000 de caractere la fiecare răspuns.');next.project=Object.fromEntries(Object.entries(b.project).map(([k,v])=>[k,v.trim()]));next.figures=await yearFigures(env,h,u,c.client_id,today)}
  if(b.plan!==undefined){h.ok(b.plan&&typeof b.plan==='object'&&Object.entries(b.plan).every(([k,v])=>type.sections.some(s=>s[0]===k)&&text(v,6000)!==null),'Maximum 6.000 de caractere la fiecare secțiune.');next.plan=b.plan}
  if(b.state!==undefined){
   h.ok(OPEN[c.state].includes(b.state),'Starea nu se poate schimba așa.');next.state=b.state;
   if(b.state==='submitted'&&c.state==='preparing'){const ref=text(b.reference,120);h.ok(validDueDate(b.submitted_on)&&b.submitted_on<=today&&ref,'Scrie data depunerii și numărul de înregistrare primit.');next.submitted_on=b.submitted_on;next.reference=ref}
  }
  const r=await h.first(env,'UPDATE funding_cases SET done=?,project=?,figures=?,plan=?,state=?,submitted_on=?,reference=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? RETURNING id',JSON.stringify(next.done),JSON.stringify(next.project),JSON.stringify(next.figures),JSON.stringify(next.plan),next.state,next.submitted_on,next.reference,c.id,w,c.revision);
  if(!r)throw h.err(409,'Dosarul s-a schimbat între timp. Reîncarcă pagina.');if(next.state!==c.state)await env.DB.batch([h.audit(env,u,'funding.state_changed',c.id,next.state)]);
  return h.json(await show(c.client_id));
 }
 if(!ACTIVE.includes(c.state))throw h.err(409,'Dosarul este închis.');
 // Each missing paper becomes a normal request in the client's own list; asking twice adds nothing.
 if(act==='request'){
  h.ok(Array.isArray(b.items)&&b.items.length&&b.items.every(x=>p.firm.some(f=>f[0]===x))&&validDueDate(b.due_date)&&b.due_date>=today,'Alege documentele și un termen care nu a trecut.');
  if(!await h.first(env,"SELECT 1 yes FROM users WHERE workspace_id=? AND client_id=? AND role='client'",w,c.client_id))throw h.err(409,'Firma nu are încă un cont de client. Invit-o mai întâi.');
  const old=new Set((await h.all(env,"SELECT template_key FROM workflow_tasks WHERE workspace_id=? AND client_id=? AND template_key LIKE ? AND status IN ('open','submitted')",w,c.client_id,'funding:'+c.id+':%')).map(t=>t.template_key.split(':')[2])),fresh=p.firm.filter(f=>b.items.includes(f[0])&&!old.has(f[0]));
  if(fresh.length){
   const period=today.slice(0,7),stamp=h.now();
   await env.DB.batch([...fresh.map(([k,t])=>h.sql(env,"INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,kind,due_date,template_key,created_by) VALUES(?,?,?,?,?,'other',?,?,?)",h.uuid(),w,c.client_id,period,('Finanțare: '+t).slice(0,160),b.due_date,'funding:'+c.id+':'+k+':'+stamp,u.id)),
    h.sql(env,"INSERT INTO client_messages(id,workspace_id,client_id,author_id,author_role,body) VALUES(?,?,?,?,'accountant',?)",h.uuid(),w,c.client_id,u.id,'Bună ziua! Pregătim dosarul pentru: '+p.name.slice(0,200)+'.\n\nAm nevoie până la '+b.due_date.split('-').reverse().join('.')+' de:\n'+fresh.map(f=>'– '+f[1]).join('\n')+'\n\nLe puteți trimite cu telefonul, din „Trimite acte”. Mulțumesc!'),h.audit(env,u,'funding.papers_requested',c.id,String(fresh.length))]);
  }
  return h.json(await show(c.client_id));
 }
 if(act==='draft'){
  const section=type.sections.find(s=>s[0]===b.section);h.ok(section,'Secțiune necunoscută.');const f=await firmOf(c.client_id),project=JSON.parse(c.project),firm={...f,figures:JSON.parse(c.figures)};
  const setting=await h.first(env,'SELECT external FROM assistant_settings WHERE workspace_id=?',w),{title,task,context}=sectionPrompt(p,section[0],firm,project),names=aliases([{id:f.id,name:f.name,cui:f.cui}]),safe=names.hide(maskQuestion(context));
  let out=setting?.external===0?null:await speak(env,h,w,[{role:'system',content:WRITER(type.title,title,task)},{role:'user',content:safe}],900);
  const bad=out?unsupported(out,context):[];if(bad.length)out=null;
  return h.json({section:section[0],text:out?names.show(out):plainSection(p,section[0],firm,project),mode:out?'ai':'local',reason:out?'':setting?.external===0?'off':bad.length?'figures':'unavailable'});
 }
 throw h.err(404,'Rută indisponibilă.');
}
