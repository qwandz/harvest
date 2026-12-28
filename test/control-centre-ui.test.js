import test from 'node:test';import assert from 'node:assert/strict';
import {controlAttention,controlRows,controlCategoryCounts,controlPriority,validateControlCentreResponse,controlCentreHTML,mountControlCentre,CONTROL_PAGE_SIZE} from '../src/control-centre-ui.js';

const period='2026-12',today='2026-12-27',week='2027-01-03';
const row=(id,extra={})=>({
 id,name:'Firma '+id,cui:'12345678',packet_status:'missing',tasks_total:0,tasks_done:0,tasks_open:0,requests_waiting:0,requests_received:0,
 docs_total:0,docs_review:0,docs_invalid:0,docs_rejected:0,docs_verified:0,unassigned_docs:0,
 decl_total:0,decl_open:0,decl_receipt:0,decl_problem:0,decl_confirmed:0,decl_not_required:0,
 profiles_total:0,profiles_required:0,profiles_unknown:0,profiles_not_required:0,profiles_with_record:0,profiles_stale:0,profiles_disagree:0,profile_missing:0,
 deadline_overdue:0,deadline_today:0,deadline_week:0,unread_messages:0,anaf_docs:0,anaf_check_state:null,anaf_checked_at:null,z_docs:0,z_review:0,bank_docs:0,bank_review:0,d112_records:0,d112_profiles:0,...extra
});
const complete={packet_status:'submitted',tasks_total:1,tasks_done:1,docs_total:1,docs_verified:1,profiles_total:1,profiles_not_required:1};
const due=(id,client_id,source,due_date,month=period)=>({id,client_id,client_name:'Firma '+client_id,source,title:'Termen '+id,period:month,due_date,state:'open'});
const data=(rows,deadlines=[])=>{
 const summary={overdue:rows.reduce((n,r)=>n+r.deadline_overdue,0),today:rows.reduce((n,r)=>n+r.deadline_today,0),week:rows.reduce((n,r)=>n+r.deadline_week,0)};summary.matched=summary.overdue+summary.today+summary.week;
 return {period,today,week,over_limit:false,limit:500,rows,deadline_summary:summary,deadlines};
};
const html=(d,extra={})=>controlCentreHTML(d,{clients:d?.rows||[],period,...extra});
test('attention categories are exclusive, evidence based and distinct from tax compliance',()=>{
 const empty=row('empty'),clear=row('clear',complete),work=row('work',{...complete,docs_review:1}),urgent=row('urgent',{...complete,decl_problem:1}),coverage=row('coverage',{...complete,profile_missing:1});
 assert.equal(controlAttention(empty),'coverage');assert.equal(controlAttention(clear),'clear');assert.equal(controlAttention(work),'work');assert.equal(controlAttention(urgent),'urgent');assert.equal(controlAttention(coverage),'coverage');
 assert.equal(controlAttention(row('unknown-date',{...complete,unassigned_docs:2})),'coverage');
 assert.equal(controlAttention(row('unknown-profile',{...complete,profiles_unknown:1})),'coverage');
 assert.equal(controlAttention(row('local-anaf',{...complete,anaf_check_state:'failed'})),'urgent');
 assert.equal(controlAttention(row('observed-z',{...complete,z_docs:2,z_review:1})),'work');
 const sorted=controlRows([clear,work,urgent,coverage,empty]);assert.deepEqual(sorted.map(controlAttention),['urgent','work','coverage','coverage','clear']);
 assert.deepEqual(controlCategoryCounts(sorted),{urgent:1,work:1,coverage:2,clear:1});assert.deepEqual(controlRows(sorted,'work').map(r=>r.id),['work']);
 assert.equal(controlPriority(data([empty])).kind,'prepare');assert.equal(controlPriority(data([coverage])).kind,'profiles');assert.equal(controlPriority(data([row('bad-date',{...complete,unassigned_docs:1})])).kind,'unassigned');
 assert.equal(controlPriority(data([row('bad-doc',{...complete,docs_invalid:1})])).kind,'documents');
 assert.equal(controlPriority(data([clear])).kind,'monthly');assert.equal(controlPriority(data([])).kind,'import');assert.equal(controlAttention(row('discrepancy',{...complete,profiles_disagree:1})),'coverage');
});
test('deadline list and priority use saved exact source/date/period, including cross-month dates, never inferred tax dates',()=>{
 const d=data([row('a',{...complete,deadline_overdue:1}),row('b',{...complete,deadline_today:1,deadline_week:1})],[
  due('late','a','declaration','2026-12-20','2026-11'),due('now','b','task',today),due('next','b','obligation','2027-01-02',null)
 ]);
 assert.equal(validateControlCentreResponse(d,period),true);
 const p=controlPriority(d);assert.deepEqual({kind:p.kind,client:p.client,period:p.period,id:p.id},{kind:'declaration',client:'a',period:'2026-11',id:'late'});
 const markup=html(d);assert.match(markup,/2026-12-20/);assert.match(markup,/2026-11/);assert.match(markup,/2027-01-02/);assert.match(markup,/Toate perioadele/);assert.match(markup,/Următoarele 7 zile/);assert.match(markup,/data-cc-kind="declaration" data-cc-client="a" data-cc-period="2026-11" data-cc-id="late"/);
 assert.equal(validateControlCentreResponse({...d,week:'2027-01-04'},period),false);
 assert.equal(validateControlCentreResponse({...d,deadline_summary:{...d.deadline_summary,matched:4}},period),false);
 assert.equal(validateControlCentreResponse({...d,deadlines:[{...d.deadlines[0],due_date:'2026-02-30'},...d.deadlines.slice(1)]},period),false);
 assert.equal(validateControlCentreResponse({...d,deadlines:[{...d.deadlines[0],due_date:'2027-01-04'},...d.deadlines.slice(1)]},period),false);
 const many=data([row('a',{...complete,deadline_week:20})],Array.from({length:15},(_,i)=>due('id'+i,'a','task','2026-12-28')));
 assert.equal(validateControlCentreResponse(many,period),true);const m=html(many);assert.match(m,/15 \/ 20 afișate/);assert.match(m,/Vezi încă 12 termene/);assert.match(m,/Lista este limitată la 15 termene/);
});
test('rendering is bounded, escaped, explicit about missing data and guarded against partial/error results',()=>{
 const rows=Array.from({length:CONTROL_PAGE_SIZE+2},(_,i)=>row('firm'+i,{...complete,name:'Firma '+String(i).padStart(2,'0')}));
 rows[0]={...rows[0],name:'<script>alert(1)</script>',profiles_total:2,profiles_required:1,profile_missing:1,unassigned_docs:1,anaf_check_state:'ok',anaf_checked_at:'2026-12-01T12:00:00Z',docs_total:5,docs_verified:5,anaf_docs:2,z_docs:1,z_review:1,decl_total:1,decl_confirmed:1,d112_records:1,d112_profiles:1,bank_docs:2,bank_review:1,unread_messages:1};
 const d=data(rows),m=html(d);
 assert.match(m,/Ce necesită atenție azi/);assert.match(m,/Portofoliu/i);assert.match(m,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.doesNotMatch(m,/<script>/);
 assert.equal((m.match(/class="cc-firm cc-firm-/g)||[]).length,CONTROL_PAGE_SIZE);
 assert.match(m,/Pagina 1 \/ 2/);assert.match(m,/Fără fișă în luna de lucru/);assert.match(m,/O fișă lipsă nu dovedește întârziere legală/);assert.match(m,/Periodicitatea|periodicitatea non-lunară/);
 assert.match(m,/data-cc-kind="unassigned"/);assert.match(m,/data-cc-kind="mail-inbox"/);assert.match(m,/data-cc-kind="anaf"/);assert.match(m,/data-cc-kind="efactura-local-audit" data-cc-client="firm0" data-cc-period="2026-12"/);assert.match(m,/data-cc-kind="fiscal-artifact-package" data-cc-client="firm0" data-cc-period="2026-12"/);assert.match(m,/data-cc-kind="z"/);assert.match(m,/data-cc-kind="bank"/);assert.match(m,/data-cc-kind="bank-continuity" data-cc-client="firm0" data-cc-period="2026-12"/);assert.match(m,/data-cc-kind="payroll"/);assert.match(m,/data-cc-kind="payroll-handoff" data-cc-client="firm0" data-cc-period="2026-12"/);assert.match(m,/data-cc-kind="messages"/);assert.match(m,/data-cc-kind="quality" data-cc-client="firm0" data-cc-period="2026-12"/);assert.match(m,/data-cc-kind="historical-ledger" data-cc-client="firm0" data-cc-period="2026-12"/);assert.match(m,/data-cc-kind="saft-source" data-cc-client="firm0" data-cc-period="2026-12"/);assert.match(m,/data-cc-kind="recovery-integrity" data-cc-client="firm0" data-cc-period="2026-12"/);assert.match(m,/data-cc-kind="team-firm-responsibilities" data-cc-client="firm0" data-cc-period="2026-12"/);assert.match(m,/data-cc-kind="practice-fees" data-cc-client="firm0" data-cc-period="2026-12"/);
 assert.match(m,/Verificare salvată: rezultat disponibil/);assert.match(m,/2026-12-01T12:00:00Z/);assert.match(m,/Zero în evidența locală nu înseamnă neaplicabilitate/);
 assert.match(m,/F4109/);assert.match(m,/REGES-ONLINE/);assert.match(m,/Recipise ANAF/);assert.doesNotMatch(m,/100% conform|Conform fiscal|Salarizare finalizată|AMEF transmis/i);
 assert.equal((html(d,{page:1}).match(/class="cc-firm cc-firm-/g)||[]).length,2);
 assert.equal((html(d,{status:'work'}).match(/class="cc-firm cc-firm-/g)||[]).length,1);
 assert.match(html(data([row('e')])),/Nicio sarcină salvată/);assert.match(html(data([row('e')])),/Nicio fișă salvată/);assert.match(html(data([])),/Nicio firmă în selecție/);assert.match(html(data([])),/Importă portofoliul/);assert.equal(validateControlCentreResponse(data([row('broken',{...complete,docs_total:2})]),period),false);
 const over={period,today,week,over_limit:true,limit:500,rows:[],deadline_summary:null,deadlines:[]};
 assert.equal(validateControlCentreResponse(over,period),true);assert.match(html(over),/nu se afișează totaluri parțiale/);assert.doesNotMatch(html(over),/class="cc-metric /);
 const missing={...d,rows:[{...rows[0],docs_total:undefined},...rows.slice(1)]};
 assert.equal(validateControlCentreResponse(missing,period),false);assert.match(html(missing),/Date incomplete/);assert.doesNotMatch(html(missing),/class="cc-metric /);
 assert.doesNotMatch(html(d,{busy:true}),/class="cc-metric /);assert.doesNotMatch(html(d,{error:'Eroare'}),/class="cc-metric /);
});
test('mount sends only explicit navigation actions, omits empty client, persists only explicit filters and ignores stale fetches',async()=>{
 const old=globalThis.FormData;globalThis.FormData=class{constructor(target){this.values=target.values||{}}get(k){return this.values[k]}};
 const listeners=new Map(),root={isConnected:true,innerHTML:'',addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),contains:()=>true,querySelector:()=>({focus(){},scrollIntoView(){}})};
 const requests=[],actions=[],filters=[],notices=[];
 const api=path=>new Promise(resolve=>requests.push({path,resolve}));
 const tick=()=>new Promise(r=>setTimeout(r,0));
 try{
  const clients=[row('a'),row('b')],cleanup=mountControlCentre(root,{api,clients,initialPeriod:period,notify:x=>notices.push(x),onAction:x=>actions.push(x),onFilters:x=>filters.push(x)});
  assert.equal(requests[0].path,'/control-centre?period=2026-12');assert.deepEqual(filters,[]);
  const d=data([row('a',{...complete,deadline_overdue:1})],[due('late','a','task','2026-12-20','2026-11')]);
  requests[0].resolve(d);await tick();assert.match(root.innerHTML,/Ce necesită atenție azi/);
  const button={disabled:false,isConnected:true,dataset:{ccKind:'task',ccClient:'a',ccPeriod:'2026-11',ccId:'late'}};
  await listeners.get('click')({target:{closest:()=>button}});assert.deepEqual(actions,[{kind:'task',client:'a',period:'2026-11',id:'late'}]);
  const forged={...button,dataset:{...button.dataset,ccId:'forged'}};await listeners.get('click')({target:{closest:()=>forged}});assert.equal(actions.length,1);
  await listeners.get('click')({target:{closest:()=>({...button,dataset:{ccKind:'quality',ccClient:'a',ccPeriod:period,ccId:''}})}});assert.deepEqual(actions.at(-1),{kind:'quality',client:'a',period,id:''});
  await listeners.get('click')({target:{closest:()=>({...button,dataset:{ccKind:'historical-ledger',ccClient:'a',ccPeriod:period,ccId:''}})}});assert.deepEqual(actions.at(-1),{kind:'historical-ledger',client:'a',period,id:''});
  const submit=values=>listeners.get('submit')({target:{id:'cc-filter-form',values},preventDefault(){}});
  submit({period,client:'a'});submit({period,client:'b'});assert.deepEqual(filters,[{period,client:'a'},{period,client:'b'}]);
  assert.equal(requests[1].path,'/control-centre?period=2026-12&client=a');assert.equal(requests[2].path,'/control-centre?period=2026-12&client=b');
  requests[2].resolve(data([row('b',{...complete,name:'Latest firm B'})]));await tick();assert.match(root.innerHTML,/Latest firm B/);
  requests[1].resolve(data([row('a',{...complete,name:'Stale firm A'})]));await tick();assert.doesNotMatch(root.innerHTML,/Stale firm A/);
  cleanup();assert.equal(listeners.size,0);
 }finally{globalThis.FormData=old;}
});
