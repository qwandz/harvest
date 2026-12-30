import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';
import {activityDayRange,activityLocalDay,shiftActivityDay,ACTIVITY_PAGE} from '../src/accountant-activity.js';
import {validAccountantActivity,accountantActivityHTML,groupAccountantActivity,activitySourceTitle,activityActionCounts,validRecentFirms,recentFirmsHTML} from '../src/accountant-activity-ui.js';
function adapter(db){return{prepare(s){return{bind(...args){return{first:async()=>db.prepare(s).get(...args)??null,run:async()=>db.prepare(s).run(...args),all:async()=>({results:db.prepare(s).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}}}
test('Romanian calendar day boundaries include DST spring/fall and convert exact UTC date',()=>{
 assert.deepEqual(activityDayRange('2026-03-29'),{from:'2026-03-28 22:00:00',until:'2026-03-29 21:00:00'});
 assert.deepEqual(activityDayRange('2026-10-25'),{from:'2026-10-24 21:00:00',until:'2026-10-25 22:00:00'});
 assert.deepEqual(activityDayRange('2026-12-29'),{from:'2026-12-28 22:00:00',until:'2026-12-29 22:00:00'});
 assert.equal(activityLocalDay(new Date('2026-12-29T22:00:00Z')),'2026-12-30');
 assert.throws(()=>activityDayRange('2026-02-30'));
});
test('actual Worker personal history: real actions, exact source and owner, date boundaries, history state not current status, private projection, stable cursor',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const storage=new Map(),env={DB:adapter(db),FILES:{put:async(k,b)=>storage.set(k,new Uint8Array(b)),delete:async k=>storage.delete(k)},BOOTSTRAP_SECRET:'synthetic-own-activity-bootstrap-1234',TOKEN_ENCRYPTION_KEY:'synthetic-own-activity-test-key-123456789'},origin='https://example.invalid',password='synthetic-own-activity-password-42';
 let ip=0;const call=async(path,method='GET',data,cookie='',code=200)=>{const headers={Origin:origin,Cookie:cookie,'CF-Connecting-IP':'192.0.2.'+(++ip%200+1)};if(data&&!(data instanceof FormData))headers['Content-Type']='application/json';const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body:data instanceof FormData?data:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 try{
 const a=await call('/setup','POST',{workspace:'Internal cabinet',name:'Owner',username:'own-activity-owner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
 const f=await call('/register','POST',{workspace:'Foreign cabinet',name:'Foreign',username:'foreign-own-activity',password,password_confirmation:password,pilot_ack:true});
 const firmA=(await call('/clients','POST',{name:'Firm <A>',cui:'12345678'},a.cookie,201)).client,firmB=(await call('/clients','POST',{name:'Firm B',cui:'87654321'},a.cookie,201)).client,foreign=(await call('/clients','POST',{name:'DO-NOT-LEAK-FOREIGN',cui:'12345678'},f.cookie,201)).client;
 const me=await call('/me','GET',null,a.cookie),owner=me.user.id,workspace=db.prepare('SELECT workspace_id FROM users WHERE id=?').get(owner).workspace_id;
 const actor=crypto.randomUUID(),token='e'.repeat(64),sessionHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
 db.prepare('INSERT INTO users(id,workspace_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?)').run(actor,workspace,'peer@example.invalid','Other accountant','peer-own-activity','accountant','unused');
 db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(sessionHash,actor,Math.floor(Date.now()/1000)+3600);
 const peerCookie='harvest_session='+token;
 const invite=await call('/invite','POST',{client_id:firmA.id,email:'portal@example.invalid'},a.cookie);
 const portal=await call('/invite/redeem','POST',{code:new URL(invite.link).hash.split('=')[1],username:'portal-own-activity',name:'Portal',password});
 const staffLink=await call('/team/invite','POST',{client_ids:[firmA.id],email:'staff@example.invalid',confirm:true},a.cookie,201);
 const staff=await call('/team/redeem','POST',{code:new URL(staffLink.link).hash.split('=')[1],username:'staff-own-activity',name:'Staff',password,password_confirmation:password});
 const send=(firm,text,cookie)=>call('/hub/messages','POST',{client_id:firm.id,text},cookie,201);
 const form=(firm,name,payload)=>{const p=new FormData();p.append('file',new File(['%PDF-1.4\n'+payload+'\n%%EOF'],name,{type:'application/pdf'}));p.append('kind','other');p.append('period','2026-12');p.append('client_id',firm.id);return p};
 const d=await call('/documents','POST',form(firmA,'source <doc>.pdf','DO-NOT-LEAK-ORIGINAL'),a.cookie,201),fd=await call('/documents','POST',form(foreign,'FOREIGN_FILE.pdf','other cabinet'),f.cookie,201);
 const doc=await call('/documents/'+d.id,'GET',null,a.cookie);await call('/documents/'+d.id,'PATCH',{data:{...doc.document.data,number:'edited'},note:'DO-NOT-LEAK-NOTE'},a.cookie);
 await call('/documents/'+d.id+'/approve','POST',{data:doc.document.data,confirm:true,note:'DO-NOT-LEAK-NOTE'},a.cookie);
 await call('/documents/'+d.id+'/reject','POST',{note:'DO-NOT-LEAK-REJECTION'},a.cookie);
 const message=await send(firmB,'DO-NOT-LEAK-MESSAGE',a.cookie);const inbound=await send(firmA,'DO-NOT-LEAK-PORTAL',portal.cookie),peer=await send(firmA,'DO-NOT-LEAK-PEER',peerCookie),foreignMsg=await send(foreign,'DO-NOT-LEAK-FOREIGN-MESSAGE',f.cookie);
 const task=await call('/tasks','POST',{client_id:firmB.id,period:'2026-12',title:'Source task',note:'DO-NOT-LEAK-TASK-NOTE'},a.cookie,201);
 await call('/tasks/'+task.id,'PATCH',{status:'done'},a.cookie);await call('/tasks/'+task.id,'PATCH',{status:'open'},a.cookie);
 // Move real recorded rows into a historical day, including second-accurate boundaries.
 const day=shiftActivityDay(activityLocalDay(),-1),priorDay=shiftActivityDay(day,-1),range=activityDayRange(day),stamp=range.from,minusSecond=v=>new Date(Date.parse(v.replace(' ','T')+'Z')-1000).toISOString().slice(0,19).replace('T',' '),lastSecond=minusSecond(range.until);
 db.prepare("UPDATE audit SET created_at=? WHERE workspace_id=? AND user_id=? AND action IN ('document.edited','document.approved','document.rejected','hub.message_sent','task.created','task.updated')").run(stamp,workspace,owner);
 db.prepare("UPDATE audit SET created_at=? WHERE action='document.approved' AND target=?").run(lastSecond,d.id);
 db.prepare("UPDATE audit SET created_at=? WHERE action='document.received' AND target=?").run(minusSecond(stamp),d.id);
 db.prepare("UPDATE audit SET created_at=? WHERE target IN (?,?,?,?)").run(stamp,inbound.id,peer.id,foreignMsg.id,fd.id);
 const insert=(action,target,detail,when=stamp)=>db.prepare('INSERT INTO audit(id,workspace_id,user_id,action,target,detail,created_at) VALUES(?,?,?,?,?,?,?)').run(crypto.randomUUID(),workspace,owner,action,target,detail,when);
 insert('document.approved',fd.id,'DO-NOT-LEAK-CROSS-TENANT');
 insert('hub.message_sent',peer.id,'DO-NOT-LEAK-OTHER-ACTOR');
 insert('unrecognised.action','DO-NOT-LEAK-TARGET','DO-NOT-LEAK-DETAIL');
 insert('document.approved',d.id,'', range.until);
 const history=async(extra='',cookie=a.cookie,code=200)=>call('/accountant/activity?day='+day+extra,'GET',null,cookie,code);
 const data=await history();assert(validAccountantActivity(data));assert.equal(data.summary.total,7);assert.equal(data.summary.firms,2);assert.equal(data.summary.approved,1);assert.equal(data.summary.messages,1);assert.equal(data.summary.tasks_done,1);assert.equal(data.summary.not_shown,3);assert.equal(data.events[0].action,'document.approved');assert.equal(data.events[0].created_at,lastSecond);
 const dEvents=data.events.filter(x=>x.source.id===d.id);assert.equal(dEvents.length,3);assert(dEvents.every(x=>x.source.document_kind==='other'));assert(dEvents.some(x=>x.action==='document.approved')&&dEvents.some(x=>x.action==='document.rejected'));assert.equal(data.events.find(x=>x.action==='task.completed').source.id,task.id);assert(data.events.some(x=>x.action==='task.reopened'));
 const inspect=JSON.stringify(data);assert(!inspect.includes('DO-NOT-LEAK'));assert(!inspect.includes(fd.id));assert(!inspect.includes(peer.id));assert(!inspect.includes('workspace_id'));assert(!inspect.includes('detail'));
 const groups=groupAccountantActivity(data.events);assert.equal(groups.length,2);
 const html=accountantActivityHTML(data,{day,events:data.events,icon:()=>'<svg/>'});assert(html.includes('source &lt;doc&gt;.pdf'));assert(!html.includes('source <doc>'));assert(html.includes('message='+message.id));assert(html.includes('document='+d.id));assert(html.includes('23:59:59'));
 // Direct historic message source inclusive; no read pointer changes.
 const readCount=db.prepare('SELECT count(*) n FROM client_message_reads').get().n;
 await send(firmB,'Later message',a.cookie);
 const direct=await call('/hub/messages?client='+firmB.id+'&through='+message.id,'GET',null,a.cookie);assert.equal(direct.messages.at(-1).id,message.id);assert.equal(db.prepare('SELECT count(*) n FROM client_message_reads').get().n,readCount);
 await call('/hub/messages?client='+firmA.id+'&through='+message.id,'GET',null,a.cookie,404);
 await call('/hub/messages?client='+firmA.id+'&through='+inbound.id,'GET',null,portal.cookie,403);
 for(const cookie of [portal.cookie,staff.cookie])await history('',cookie,403);await history('','',401);
 await history('&unexpected=1',a.cookie,400);await history('&day='+day,a.cookie,400);
 const otherActor=await history('',peerCookie);assert.equal(otherActor.events.length,1);assert.equal(otherActor.events[0].source.id,peer.id);
 // 55 more events with tied timestamps, stable across concurrent additions.
 for(let i=0;i<55;i++)insert('document.edited',d.id,'provenance-private');
 const first=await history();assert.equal(first.events.length,ACTIVITY_PAGE);assert(first.next);assert.equal(first.summary.total,62);
 insert('document.approved',d.id,'post-snapshot');
 const second=await history('&cursor='+encodeURIComponent(first.next));assert.equal(second.summary.total,62);assert.equal(second.events.length,12);assert.equal(new Set([...first.events,...second.events].map(x=>x.id)).size,62);assert.equal(second.next,null);
 await history('&cursor='+encodeURIComponent(first.next),peerCookie,400);await history('&cursor='+encodeURIComponent(first.next),f.cookie,400);
 const prev=await call('/accountant/activity?day='+priorDay,'GET',null,a.cookie);assert(prev.events.some(x=>x.action==='document.received'&&x.source.id===d.id));
 const obligation=await call('/hub/obligations','POST',{client_id:firmA.id,title:'Declared fiscal obligation',category:'TVA',period:'2026-12',due_date:'2027-01-25',amount:'15.23',reference:'DO-NOT-LEAK-OBLIGATION',confirm:true},a.cookie,201);
 const reportForm=new FormData();for(const [k,v] of Object.entries({client_id:firmB.id,period:'2026-12',title:'Report source',kind:'balanta',confirm:'on'}))reportForm.append(k,v);reportForm.append('file',new File(['%PDF-1.4\nreport\n%%EOF'],'fixture-report.pdf',{type:'application/pdf'}));
 const report=await call('/hub/reports','POST',reportForm,a.cookie,201);
 const declaration=await call('/declaration-work/create','POST',{client:firmA.id,form_code:'D300',title:'D300',report_period:'2026-12',variant:'inițială',work_month:'2026-12',due_date:'2027-01-25',note:'DO-NOT-LEAK-DECLARATION',confirm:true},a.cookie,201);
 const moreDay=shiftActivityDay(day,-2);for(const id of [obligation.id,report.id,declaration.id])db.prepare('UPDATE audit SET created_at=? WHERE workspace_id=? AND user_id=? AND target=?').run(activityDayRange(moreDay).from,workspace,owner,id);
 const extras=await call('/accountant/activity?day='+moreDay,'GET',null,a.cookie);assert.equal(extras.summary.total,3);assert.deepEqual(new Set(extras.events.map(e=>e.kind)),new Set(['obligation','report','declaration']));assert.equal(extras.events.find(e=>e.kind==='report').source.id,report.id);assert.doesNotMatch(JSON.stringify(extras),/DO-NOT-LEAK/);
 // Real uploads across six firms; client creation alone does not appear in recent work.
 const firms=[],docs=[];for(let i=0;i<6;i++){const firm=(await call('/clients','POST',{name:'Recent firm '+i,cui:String(10000000+i)},a.cookie,201)).client;firms.push(firm);docs.push(await call('/documents','POST',form(firm,'recent-'+i+'.pdf','fixture-'+i),a.cookie,201))}
 const unworked=(await call('/clients','POST',{name:'Just imported',cui:'10000009'},a.cookie,201)).client;
 const recent=()=>call('/accountant/recent-firms','GET',null,a.cookie),before=await recent();assert(validRecentFirms(before));assert.equal(before.firms.length,5);assert.deepEqual(before.firms.map(x=>x.id),firms.slice(1).reverse().map(x=>x.id));assert(!before.firms.some(x=>x.id===unworked.id));
 const firstDoc=await call('/documents/'+docs[0].id,'GET',null,a.cookie);await call('/documents/'+docs[0].id+'/approve','POST',{data:firstDoc.document.data,confirm:true},a.cookie);
 const after=await recent();assert.equal(after.firms[0].id,firms[0].id);assert.equal(after.firms[0].last_action,'Document aprobat');assert.equal(after.firms.length,5);assert(!JSON.stringify(after).includes('DO-NOT-LEAK'));assert(!JSON.stringify(after).includes(foreign.id));
 assert(recentFirmsHTML(after).includes('view=clients&amp;firm='+firms[0].id));
 for(const cookie of [portal.cookie,staff.cookie])await call('/accountant/recent-firms','GET',null,cookie,403);await call('/accountant/recent-firms','GET',null,'',401);await call('/accountant/recent-firms?client='+foreign.id,'GET',null,a.cookie,400);


 }finally{db.close()}
});

test('home shows a single history button while detailed history groups repeating document actions and hides generated filenames',()=>{
 const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8'),home=app.slice(app.indexOf('function workflowDash(){'),app.indexOf('function everydayView('));
 assert(home.includes("button('nav:accountant-activity','Activitatea mea'"));assert(home.includes('client-activity-home'));assert(!home.includes('personal-activity-home'));assert(home.indexOf('client-activity-home')<home.indexOf('Activitatea mea'));
 const id=crypto.randomUUID(),docIds=Array.from({length:3},()=>crypto.randomUUID()),day=activityLocalDay();
 const events=[...docIds.map(doc=>['document.archived','Document arhivat',doc]),...docIds.slice(0,2).map(doc=>['document.approved','Document aprobat',doc])].map(([action,label,doc])=>({id:crypto.randomUUID(),client_id:id,client_name:'DIGITAL EDGE TEST',kind:'document',action,label,icon:'doc',created_at:day+' 08:00:00',source:{id:doc,name:crypto.randomUUID()+'.jpeg',period:null,state:'archived',document_kind:'receipt'}}));
 const data={day,today:day,timezone:'Europe/Bucharest',events,next:null,summary:{total:5,firms:1,approved:2,messages:0,tasks_done:0,not_shown:0}};
 assert(validAccountantActivity(data));assert.deepEqual(activityActionCounts(events),[{label:'Arhivări',count:3},{label:'Aprobări',count:2}]);
 assert.equal(activitySourceTitle(events[0]),'Bon fiscal · fără denumire');
 const html=accountantActivityHTML(data,{day,events,icon:()=>''});
 assert.equal((html.match(/<details class="personal-group"/g)||[]).length,1);assert.match(html,/<b>3<\/b> Arhivări/);assert.match(html,/<b>2<\/b> Aprobări/);
 assert.match(html,/5 din 5 acțiuni încărcate/);assert(!html.includes('.jpeg'));assert(!html.includes(' open>'));assert(html.includes('Deschide arhiva documentelor'));
 const expanded=accountantActivityHTML(data,{day,events,expanded:new Set([id])});assert.match(expanded,/<details class="personal-group"[^>]+ open>/);
 assert.equal(activitySourceTitle({...events[0],source:{...events[0].source,name:'Factura 45.pdf'}}),'Factura 45.pdf');
});
