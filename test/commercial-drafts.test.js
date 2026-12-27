import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {decimalBani} from '../src/commercial-drafts.js';import {commercialPrintHTML} from '../src/commercial-print.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}

test('commercial decimal input exact, explicit and bounded',()=>{
 assert.equal(decimalBani('0'),0);assert.equal(decimalBani('0,01'),1);assert.equal(decimalBani('99999999.99'),9999999999);assert.equal(decimalBani('12.3'),1230);
 for(const v of [0,'','-1','1e3','1.001','1,000','100000000',' 1','01','NaN','Infinity'])assert.throws(()=>decimalBani(v));
});
test('printable commercial preview escapes all text, exact minor units, print layout and malformed source rejection',()=>{
 const text='<img src=x onerror=alert(1)> & "quote" </style>',lines=Array.from({length:20},()=>({description:text,net:10,tax:2}));
 const html=commercialPrintHTML({title:text,recipient:text,client_name:text,lines:JSON.stringify(lines),archived_at:null});
 assert(!html.includes(text));assert(html.includes('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;quote&quot; &lt;/style&gt;'));assert(!html.includes('<img'));assert(!html.includes('<script'));assert(!html.includes('window.print'));
 assert.equal((html.match(/class="description"/g)||[]).length,20);assert(html.includes('2,40 RON'));assert(html.includes('CIORNĂ NON-FISCALĂ'));assert(html.includes('@page{size:A4 portrait'));assert(html.includes('display:table-header-group'));assert(html.includes('@bottom-center'));assert(html.includes('summary-mark'));assert(!html.includes('position:fixed'));
 assert.throws(()=>commercialPrintHTML({title:'Draft',recipient:'Recipient',client_name:'Firm',lines:JSON.stringify([{description:'Bad',net:1.5,tax:0}])}));assert.throws(()=>commercialPrintHTML({title:'Draft',recipient:'Recipient',client_name:'Firm',lines:JSON.stringify([{description:'Bad',net:-1,tax:0}])}));
});
test('private drafts support exact preview amounts, owner scope, CAS, audit, archive and lifetime cap',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const origin='https://example.invalid',env={DB:adapter(db)};
 try{
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','23456789'],['c3','other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic '+id,cui);
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 db.exec("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic'); INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c1')");
 const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api/commercial-drafts'+path,{method,headers:{Origin:origin,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 const input={title:'Synthetic estimate',recipient:'Synthetic recipient',lines:[{description:'Private test',net:'0,10',tax:'0,02'},{description:'Second',net:'0.20',tax:'0'}],confirm:true};
 const d=(await call('','POST',{...input,client:'c1'},201)).draft;assert.deepEqual(d.totals,{net:30,tax:2,gross:32});assert.equal(d.lines[0].net,10);
 const other=(await call('','POST',{...input,client:'c3'},201,'d')).draft;
 const print=async(who='a',id=d.id,method='GET',suffix='')=>worker.fetch(new Request(origin+'/api/commercial-drafts/'+id+'/print'+suffix,{method,headers:{Origin:origin,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{})}}),env);
 const printRes=await print();assert.equal(printRes.status,200);assert.equal(printRes.headers.get('Content-Type'),'text/html; charset=utf-8');assert.equal(printRes.headers.get('Cache-Control'),'private, no-store');assert.match(printRes.headers.get('Content-Security-Policy'),/default-src 'none'/);assert.equal(printRes.headers.get('X-Frame-Options'),'DENY');assert.match(await printRes.text(),/0,32 RON/);
 assert.equal((await print('')).status,401);assert.equal((await print('b')).status,403);assert.equal((await print('c')).status,403);assert.equal((await print('d')).status,404);assert.equal((await print('a',other.id)).status,404);assert.equal((await print('a',d.id,'POST')).status,405);assert.equal((await print('a',d.id,'GET','?x=1')).status,400);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE target=?").get(d.id).n,1);
 assert.equal((await call('?client=c1')).drafts.length,1);assert.equal((await call('?client=c2')).drafts.length,0);
 await call('?client=c3','GET',null,404);await call('?client=c1','GET',null,403,'b');await call('?client=c1','GET',null,403,'c');await call('?client=c1','GET',null,401,'');
 await call('/'+d.id,'PATCH',{...input,revision:d.revision},404,'d');await call('/'+other.id,'PATCH',{...input,revision:other.revision},404);
 await call('','POST',{...input,client:'c1',confirm:false},400);await call('','POST',{...input,client:'c1',lines:Array(21).fill(input.lines[0])},400);await call('','POST',{...input,client:'c1',number:'FISCAL'},400);
 await call('/'+d.id,'PATCH',{...input,client:'c2',revision:d.revision},400);
 const edited=(await call('/'+d.id,'PATCH',{...input,title:'Edited',revision:d.revision})).draft;assert.notEqual(edited.revision,d.revision);await call('/'+d.id,'PATCH',{...input,revision:d.revision},409);
 const archived=(await call('/'+d.id+'/archive','POST',{revision:edited.revision,confirm:true})).draft;assert(archived.archived_at);assert.match(await (await print()).text(),/Arhivată/);await call('/'+d.id,'PATCH',{...input,revision:archived.revision},409);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE target=? AND action LIKE 'commercial.%'").get(d.id).n,3);assert.equal(db.prepare("SELECT count(*) n FROM documents").get().n,0);
 for(let i=1;i<50;i++)db.prepare("INSERT INTO commercial_drafts(id,workspace_id,client_id,created_by,title,recipient,lines,revision) VALUES(?,?,?,?,?,?,?,?)").run(crypto.randomUUID(),'w','c1','owner','Synthetic','Synthetic',JSON.stringify(d.lines),crypto.randomUUID());
 assert.equal((await call('?client=c1')).drafts.length,50);await call('','POST',{...input,client:'c1'},409);
 assert.throws(()=>db.prepare("UPDATE commercial_drafts SET title='Changed',revision=? WHERE id=?").run(crypto.randomUUID(),d.id),/commercial_draft_immutable/);
 }finally{db.close()}
});
