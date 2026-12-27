import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {reminderDates,REMINDER_PAGE} from '../src/reminders.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{for(const s of statements)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('calendar date uses Bucharest midnight in winter and summer, not UTC',()=>{
 assert.deepEqual(reminderDates(new Date('2027-01-01T22:30:00Z')),{today:'2027-01-02',week:'2027-01-09',month:'2027-02-01'});
 assert.equal(reminderDates(new Date('2027-07-01T21:30:00Z')).today,'2027-07-02');
 assert.equal(reminderDates(new Date('2027-07-01T20:30:00Z')).today,'2027-07-01');
});
test('reminders show saved active dates, scoped to owner or explicit client, exact counts and deterministic pages',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:adapter(db),BOOTSTRAP_SECRET:'synthetic-reminder-key-12345678'},origin='https://example.invalid',password='synthetic-reminder-password-42';
 const call=async(path,method='GET',data,session='',status=200)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.57',Cookie:session,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 };
 try{
 const owner=await call('/setup','POST',{workspace:'Synthetic cabinet',name:'Test Owner',username:'remowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
 const peer=await call('/register','POST',{username:'rempeer',workspace:'Test pilot',name:'Test Peer',password,password_confirmation:password,pilot_ack:true});
 const me=(await call('/me','GET',null,owner.cookie)).user;
 const c1=(await call('/clients','POST',{name:'Demo A',cui:'12345678'},owner.cookie,201)).client,c2=(await call('/clients','POST',{name:'Demo B',cui:'23456789'},owner.cookie,201)).client,other=(await call('/clients','POST',{name:'Alt client',cui:'12345678'},peer.cookie,201)).client;
 const invite=await call('/invite','POST',{client_id:c1.id,email:'remclient@example.invalid'},owner.cookie);
 const client=await call('/invite/redeem','POST',{code:new URL(invite.link).hash.split('=')[1],username:'remclient',name:'Test client',password});
 const si=await call('/team/invite','POST',{email:'remstaff@example.invalid',client_ids:[c1.id],confirm:true},owner.cookie,201);
 const staff=await call('/team/redeem','POST',{code:new URL(si.link).hash.split('=')[1],username:'remstaff',name:'Test staff',password,password_confirmation:password});
 const {today,week,month}=reminderDates(),day=n=>{let d=new Date(today+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 const task=async(client_id,title,kind,due_date,session=owner.cookie)=>call('/tasks','POST',{client_id,title,kind,due_date,period:'2026-01',note:'Not shown'},session,201);
 const obligation=async(client_id,title,due_date,session=owner.cookie)=>call('/hub/obligations','POST',{client_id,title,category:'Altele',period:'2026-02',due_date,amount:'12.34',reference:'Not shown',confirm:true},session,201);
 await task(c1.id,'Internal task',null,day(-1));await task(c1.id,'Explicit request','z',today);await task(c1.id,'Future request','invoice',week);
 await task(c2.id,'Other company request','bank',day(8));await task(c1.id,'Without due','other',null);
 const finished=await task(c1.id,'Done','z',today);await call('/tasks/'+finished.id,'PATCH',{status:'done'},owner.cookie);
 const cancelled=await task(c1.id,'Cancelled','z',today);await call('/tasks/'+cancelled.id,'PATCH',{status:'cancelled'},owner.cookie);
 await obligation(c1.id,'Submitted obligation',month);await obligation(c2.id,'Other obligation',day(-10));
 const paid=await obligation(c1.id,'Paid',today);await call('/hub/obligations/'+paid.id+'/state','POST',{state:'paid',confirm:true},owner.cookie);
 const withdrawn=await obligation(c1.id,'Withdrawn',today);await call('/hub/obligations/'+withdrawn.id+'/state','POST',{state:'withdrawn',confirm:true},owner.cookie);
 await task(other.id,'Other workspace','z',today,peer.cookie);await obligation(other.id,'Other workspace obligation',today,peer.cookie);
 db.prepare("INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,kind,due_date,created_by) VALUES(?,?,?,?,?,?,?,?)").run(crypto.randomUUID(),me.workspace_id,c1.id,'2026-01','Malformed date','z','2027-02-30',me.id);
 const get=(q='',session=owner.cookie,status=200)=>call('/reminders'+q,'GET',null,session,status);
 const full=await get();assert.deepEqual(full.counts,{total:6,overdue:2,today:1,next_week:1,next_month:3,matching:6});assert.equal(full.reminders.length,6);
 assert.deepEqual(full.reminders.map(t=>t.due_date),[day(-10),day(-1),today,week,day(8),month]);assert(full.reminders.every(t=>!('note'in t)&&!('reference'in t)));
 const own=await get('',client.cookie);assert.equal(own.counts.total,3);assert.deepEqual(own.reminders.map(t=>t.title),['Explicit request','Future request','Submitted obligation']);assert.equal(own.reminders[2].amount_cents,1234);
 assert.equal((await get('?window=week')).counts.matching,2);assert.equal((await get('?window=month')).counts.matching,4);assert.equal((await get('?window=overdue')).counts.matching,2);assert.equal((await get('?source=obligation')).counts.total,2);assert.equal((await get('?client='+c2.id)).counts.total,2);
 await get('?client='+other.id,owner.cookie,404);await get('?client='+c2.id,client.cookie,404);await get('',staff.cookie,403);await get('','',401);await get('?page=-1',owner.cookie,400);await get('?source=unknown',owner.cookie,400);await get('?window=week&window=today',owner.cookie,400);
 await call('/reminders','POST',{},owner.cookie,405);
 assert.equal((await get('',peer.cookie)).counts.total,2);
 const add=db.prepare('INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,kind,due_date,created_by) VALUES(?,?,?,?,?,?,?,?)');
 for(let i=0;i<30;i++)add.run(crypto.randomUUID(),me.workspace_id,c1.id,'2026-03','Page '+i,'other',today,me.id);
 const first=await get('?window=today'),second=await get('?window=today&page=2'),empty=await get('?window=today&page=3');
 assert.equal(first.reminders.length,REMINDER_PAGE);assert.equal(second.reminders.length,31-REMINDER_PAGE);assert.equal(empty.reminders.length,0);assert.equal(empty.counts.matching,31);assert.equal(new Set([...first.reminders,...second.reminders].map(x=>x.id)).size,31);assert.deepEqual(first.reminders,(await get('?window=today')).reminders);
 }finally{db.close()}
});
