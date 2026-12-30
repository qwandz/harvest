import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleDailyAlerts} from '../src/daily-alerts.js';
import {handleMonthlyReadiness} from '../src/monthly-readiness.js';
import {allReadiness,readinessHTML,readinessIssues} from '../src/monthly-readiness-ui.js';
import {boardHTML} from '../src/today-board-ui.js';
test('owner today list covers 501 firms and 251 filings with stable 16-row navigation',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
 for(const w of ['w','other']){
  db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
  db.prepare("INSERT INTO users(id,workspace_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,'accountant','unused')").run(w,w,w+'@example.invalid','Owner','owner-'+w);
 }
 const get=async(q='',role='accountant')=>handleDailyAlerts(new Request('https://example.invalid/api/daily-alerts?mode=board'+q),db,{workspace_id:'w',role},{
  accountant:u=>assert.equal(u.role,'accountant'),ok:v=>assert.ok(v),json:r=>r,all:(db,sql,...args)=>db.prepare(sql).all(...args)
 });
 for(let i=0;i<502;i++){
  const id='c'+i,w=i===501?'other':'w';
  db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'<Company>',String(i+10000000));
  db.prepare("INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,due_date,created_by) VALUES(?,?,?,'2020-01','Task','2020-01-30',?)").run('t'+i,w,id,w);
  if(i<251)db.prepare("INSERT INTO declaration_work(id,workspace_id,client_id,form_code,title,report_period,variant,work_month,due_date,state,note,revision,created_by) VALUES(?,'w',?,'D100','Tax','2020-01','initial','2020-01','2020-01-30','planned','Synthetic',?,'w')").run('r'+i,id,'v'+i);
 }
 for(const id of ['xml','receipt'])db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256) VALUES(?,'w','c0','w','upload','other','Doc','application/pdf',?,?)").run(id,id,id);
 db.exec(`UPDATE declaration_work SET state='prepared',declaration_doc='xml',revision='prepared' WHERE id='r0';
 UPDATE declaration_work SET state='submitted',index_ref='idx',revision='submitted' WHERE id='r0'`);
 assert.equal((await get('&filter=waiting')).counts.late,751);
 db.exec("UPDATE declaration_work SET state='rejected',receipt_doc='receipt',revision='rejected' WHERE id='r0'");
 const first=await get(),second=await get('&page=1'),last=await get('&page=46');
 assert.equal(first.counts.all,752);assert.equal(first.counts.correction,1);
 assert.equal(first.rows[0].id,'r0');assert.equal(first.rows.length,16);
 assert.equal(last.rows.length,16);assert.equal(new Set([...first.rows,...second.rows,...last.rows].map(x=>x.id)).size,48);
 assert.equal((await get('&filter=waiting')).rows.length,0);
 assert.equal((await get('&filter=correction')).rows.length,1);
 const api=path=>handleMonthlyReadiness(new Request('https://example.invalid/api'+path),db,{workspace_id:'w'},{accountant:()=>{},ok:v=>assert.ok(v),json:r=>r,all:(db,sql,...args)=>db.prepare(sql).all(...args)});
 const month=await allReadiness(api,'2020-01','',()=>true);
 assert.equal(month.rows.length,501);assert.equal(month.rows[0].decl_rejected,1);
 assert.equal(month.rows[0].priority,'correction');
 assert.ok(readinessIssues(month.rows[0]).length>=3);
 assert.match(readinessHTML(month,{page:20,period:month.period}),/Pagina 21 din 21/);
 assert.equal(new Set(month.rows.map(x=>x.id)).size,501);
 assert.doesNotMatch(boardHTML(first),/<Company>/);
 await assert.rejects(()=>get('&page=-1'));await assert.rejects(()=>get('','client'));
});
