// The nightly round: every firm against every open programme. New matches wait as alerts until someone opens the firm's page.
import {PROGRAMMES,QUESTIONS,formFromName,countyFromAddress,matchFirm,matchProgramme} from './funding-programmes.js';
import {nationalPrograms} from './national-calls.js';
import {callPage} from './eu-calls.js';
const FORM={srl:'srl',pfa:'pfa',ii:'ii',if:'if',professional:'professional',ong:'ong',cult:'ong'};
/** What is already known about the firm; the accountant's own answer always wins. */
export function knownFacts(row,saved={}){
 const guess={form:FORM[row.legal_form]||formFromName(row.name),county:countyFromAddress(row.address)},facts={},from={};
 for(const k of Object.keys(QUESTIONS)){if(saved[k]){facts[k]=saved[k];from[k]='answer'}else if(guess[k]){facts[k]=guess[k];from[k]='profile'}}
 return {facts,from};
}
export const FIRM='SELECT c.id,c.name,c.cui,p.legal_form,p.activity,p.caen,p.address,f.facts,coalesce(f.revision,0) AS facts_revision FROM clients c LEFT JOIN client_profiles p ON p.workspace_id=c.workspace_id AND p.client_id=c.id LEFT JOIN funding_facts f ON f.workspace_id=c.workspace_id AND f.client_id=c.id WHERE ';
/** The CAEN code is used for matching only; it is not one of the questions. */
export const factsOf=row=>{const caen=String(row.caen??'').match(/\d{4}/)?.[0];return {...knownFacts(row,JSON.parse(row.facts||'{}')).facts,...(caen?{caen}:{})}};
const DOMAINS=[['agri',/\bfarm|agri|\bfood|livestock|crop/i],['energy',/hydrogen|energy|solar|battery|wind power/i],['transport',/automotive|mobility|transport|vehicle|\bports?\b/i],['build',/construction|building|fa[cç]ade|furniture|wood/i],['materials',/advanced material|composite|ceramic|metallurg|\bsteel/i],['digital',/software|robot|\bAI\b|artificial intelligence|cyber|\bdata\b|semiconductor|quantum|cloud/i]];
/** The project's field is taken from the call's title; the long text mentions almost every field. */
export function euLead(c){
 const t=c.title+' '+c.project,domain=DOMAINS.filter(d=>d[1].test(t)).map(d=>d[0]);
 return {id:'eu:'+c.id,lead:true,eu:true,kind:'eu',name:c.title,benefit:'Suma este în anunț',who:'Firme cu un proiect în domeniul apelului, după condițiile din anunț.',alert:!!domain.length,demand:'',closes:c.closes+'T12:00:00Z',limit:c.closes.split('-').reverse().join('.')+'; ora este în anunț.',
  rules:[{fact:'form',in:['srl','sa']},{fact:'trouble',in:['no']},{fact:'size',in:['micro','small','medium']},{fact:'project',in:['yes']},{fact:'domain',in:domain}],
  confirm:['Anunțul acceptă firme din România','Proiectul răspunde temei din anunț','Firma nu a mai primit bani pentru același proiect'],firm:[['proiect','Descrierea scurtă a proiectului și a echipei'],['demo','Dovezi că soluția funcționează: poze, teste, clienți']],cabinet:[['ghid','Ghidul apelului, citit până la capăt'],['imm','Încadrarea ca IMM'],['bilant','Ultimele situații financiare']],
  where:'Platforma indicată în anunț',how:'Cererea se scrie în engleză, online.',after:'',source:{label:'Portalul UE',url:callPage(c.id)},checked:''};
}
/** Everything open that is not one of the checked programmes. */
export async function openLeads(env,h){
 const known=new Set(PROGRAMMES.map(p=>p.eu).filter(Boolean)),[ro,eu]=await Promise.all([nationalPrograms(env,h),h.all(env,'SELECT id,title,project,closes FROM eu_calls WHERE closes>=? ORDER BY closes,id LIMIT 200',new Date(h.now()*1000).toISOString().slice(0,10))]);
 return [...ro,...eu.filter(c=>!known.has(c.id)).map(euLead)];
}
/** Same rules as for a checked programme. A call whose applicants are unknown never matches. */
export const leadMatches=(leads,facts,now)=>{const yes=[],ask=[];for(const p of leads){if(!p.alert)continue;const m=matchProgramme(p,facts,now);if(m.state==='yes')yes.push(p);else if(m.state==='ask')ask.push({id:p.id,ask:m.ask})}return {yes,ask}};
/** One firm: ids that fit and how many more could fit after an answer. */
export function analyse(facts,leads,now){const m=matchFirm(facts,now),l=leadMatches(leads,facts,now);return {items:[...m.yes,...l.yes.map(p=>p.id)].sort(),missing:m.ask.length+l.ask.length,...m,leads:l.yes,leadAsk:l.ask}}
const LIMIT=1500;
/** Firms not looked at for longest go first, so every firm gets its turn whatever the size of the cabinet. */
export async function scanAllFirms(env,h){
 const now=h.now(),leads=await openLeads(env,h),rows=await h.all(env,FIRM.replace('SELECT c.id','SELECT c.workspace_id,s.items AS had,s.fresh AS waiting,s.missing AS lacked,c.id').replace(' WHERE ',' LEFT JOIN funding_scans s ON s.client_id=c.id ORDER BY coalesce(s.scanned_at,0),c.id LIMIT '+LIMIT)),put=[],same=[];let failed=0;
 for(const r of rows)try{
  const a=analyse(factsOf(r),leads,now*1000),had=JSON.parse(r.had||'[]'),fresh=[...new Set([...JSON.parse(r.waiting||'[]'),...a.items.filter(x=>!had.includes(x))])].filter(x=>a.items.includes(x));
  if(r.had===JSON.stringify(a.items)&&r.waiting===JSON.stringify(fresh)&&r.lacked===a.missing)same.push(r.id);
  else put.push(h.sql(env,'INSERT INTO funding_scans(client_id,workspace_id,items,fresh,missing,found_at,scanned_at) VALUES(?1,?2,?3,?4,?5,?6,?6) ON CONFLICT(client_id) DO UPDATE SET items=excluded.items,found_at=CASE WHEN length(excluded.fresh)>length(funding_scans.fresh) THEN excluded.found_at ELSE funding_scans.found_at END,fresh=excluded.fresh,missing=excluded.missing,scanned_at=excluded.scanned_at',r.id,r.workspace_id,JSON.stringify(a.items),JSON.stringify(fresh),a.missing,now));
 }catch{failed++}
 if(same.length)put.push(h.sql(env,'UPDATE funding_scans SET scanned_at=? WHERE client_id IN (SELECT value FROM json_each(?))',now,JSON.stringify(same)));
 for(let i=0;i<put.length;i+=50)await env.DB.batch(put.slice(i,i+50));
 return {total:Math.max(1,rows.length),failed};
}
/** The accountant is looking at the firm now: what is on screen is no longer news. Returns what was new. */
export async function openScan(env,h,w,client,a){
 const old=await h.first(env,'SELECT fresh FROM funding_scans WHERE client_id=? AND workspace_id=?',client,w),now=h.now();
 await h.run(env,"INSERT INTO funding_scans(client_id,workspace_id,items,missing,scanned_at) VALUES(?,?,?,?,?) ON CONFLICT(client_id) DO UPDATE SET items=excluded.items,fresh='[]',missing=excluded.missing,scanned_at=excluded.scanned_at",client,w,JSON.stringify(a.items),a.missing,now);
 return JSON.parse(old?.fresh||'[]').filter(x=>a.items.includes(x));
}
const plural=(n,a,b)=>n===1?'1 '+a:n+(n%100>=20||n&&n%100===0?' de ':' ')+b,dmy=s=>s.slice(0,10).split('-').reverse().join('.');
/** Alerts for the cabinet: new matches per firm, with who looks after the firm, and started files that are about to close. */
export async function fundingNotices(env,h,w){
 const now=h.now()*1000,[rows,cases]=await Promise.all([
  h.all(env,"SELECT s.client_id,s.fresh,s.found_at,c.name,u.name AS person FROM funding_scans s JOIN clients c ON c.id=s.client_id AND c.workspace_id=s.workspace_id LEFT JOIN firm_responsibilities r ON r.client_id=c.id AND r.workspace_id=c.workspace_id LEFT JOIN users u ON u.id=r.primary_user_id WHERE s.workspace_id=? AND s.fresh<>'[]' ORDER BY c.name LIMIT 500",w),
  h.all(env,"SELECT f.id,f.client_id,f.programme,c.name FROM funding_cases f JOIN clients c ON c.id=f.client_id AND c.workspace_id=f.workspace_id WHERE f.workspace_id=? AND f.state='preparing' LIMIT 300",w)]);
 if(!rows.length&&!cases.length)return {items:[],trail:[]};
 const leads=await openLeads(env,h),by=new Map([...PROGRAMMES,...leads].map(p=>[p.id,p])),soon=p=>p.closes&&Date.parse(p.closes)>now?Date.parse(p.closes):Infinity,days=p=>Math.ceil((soon(p)-now)/864e5),items=[],trail=[];
 for(const c of cases){const p=by.get(c.programme);if(p&&days(p)<=10){items.push({id:'fund-case:'+c.id+':'+days(p),group:'funding',urgent:true,title:c.name+' · dosar de depus',text:(days(p)<=1?'Se închide în cel mult o zi':'Se închide în '+plural(days(p),'zi','zile'))+' · '+p.name.slice(0,90),route:'grant-finder',client:c.client_id});trail.push({client_id:c.client_id,name:c.name,n:1,urgent:true})}}
 const found=rows.map(r=>({...r,list:JSON.parse(r.fresh).map(id=>by.get(id)).filter(p=>p&&(!p.closes||Date.parse(p.closes)>now)).sort((a,b)=>soon(a)-soon(b))})).filter(r=>r.list.length).sort((a,b)=>soon(a.list[0])-soon(b.list[0])||b.list.length-a.list.length);
 for(const r of found.slice(0,6)){const p=r.list[0];items.push({id:'fund:'+r.client_id+':'+r.found_at,group:'funding',urgent:false,title:r.name+' · '+plural(r.list.length,'finanțare nouă potrivită','finanțări noi potrivite'),text:[p.name.slice(0,90)+(p.lead?' (de verificat)':''),p.closes?'termen '+dmy(p.closes):'',r.person?'se ocupă '+r.person:''].filter(Boolean).join(' · '),route:'grant-finder',client:r.client_id})}
 if(found.length>6)items.push({id:'fund-more:'+found.length+':'+Math.max(...found.map(r=>r.found_at)),group:'funding',urgent:false,title:'Finanțări noi pentru încă '+plural(found.length-6,'firmă','firme'),text:'Lista completă este la Finanțări.',route:'grant-finder'});
 for(const r of found)trail.push({client_id:r.client_id,name:r.name,n:r.list.length,urgent:false});
 return {items,trail};
}
