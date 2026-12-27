import test from 'node:test';import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFileSync,readdirSync} from 'node:fs';import {createHash} from 'node:crypto';
import {unstable_splitSqlQuery} from 'wrangler';import worker from '../src/worker.js';
test('authenticated partner aging entry point on native D1, actual manual payment, bank allocation and owner isolation',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'aging-native-db'},host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'synthetic-aging-secret-12345678'},origin='http://127.0.0.1:8129',password='Synthetic-aging-password-42';
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 const api=async(path,{method='GET',body,cookie,code=200}={})=>{const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.55'};if(cookie)headers.Cookie=cookie;if(body){headers['Content-Type']='application/json';body=JSON.stringify(body)}const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r};
 const post=(path,body,cookie,code=200)=>api(path,{method:'POST',body,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0];
 const owner=session(await post('/setup',{workspace:'Synthetic aging',name:'Test Owner',username:'agingowner',email:'aging@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
 const other=session(await post('/register',{workspace:'Synthetic other',name:'Other owner',username:'agingother',password,password_confirmation:password,pilot_ack:true}));
 const u=(await (await api('/me',{cookie:owner})).json()).user,c=(await(await post('/clients',{name:'Synthetic firma',cui:'12345678'},owner,201)).json()).client;
 const dir='incoming',basis='total',date='2025-01-01',due='2025-02-01',currency='RON';
 const insert=async number=>{const id=crypto.randomUUID(),data=JSON.stringify({number,date,due,currency,total:'100.25',seller:{name:'Synthetic firma',cui:c.cui,country:'RO'},buyer:{name:'Synthetic buyer',cui:'23456789',country:'RO'}});await db.prepare('INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,u.workspace_id,c.id,u.id,'upload','invoice',number+'.pdf','application/pdf',id,id,'approved',data,'2025-01').run();return {id,data}};
 const a=await insert('A'),b=await insert('B'),both=await insert('C'),unknown=await insert('D');
 const track=doc=>post('/invoice-tracker',{confirm:true,document_id:doc.id,client_id:c.id,direction:dir,basis,amount_cents:10025,currency,due_date:due},owner,201);
 await track(a);await track(both);
 const payment_id=crypto.randomUUID();await post('/invoice-tracker/payments',{confirm:true,document_id:a.id,client_id:c.id,amount_cents:25,currency,paid_on:'2025-02-02',payment_id},owner,201);
 const alloc=async doc=>{const statement=crypto.randomUUID(),rev=(await db.prepare('SELECT bank_revision FROM documents WHERE id=?').bind(doc.id).first()).bank_revision;await db.prepare('INSERT INTO bank_statements(id,workspace_id,client_id,user_id,account,name,format,signature,source,rows,row_count,date_from,date_to,credit,debit) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(statement,u.workspace_id,c.id,u.id,'Test','Test','csv',statement,'synthetic',JSON.stringify([{date:'2025-02-02',cents:5000}]),1,'2025-02-02','2025-02-02',5000,0).run();await db.prepare('INSERT INTO bank_allocations(id,statement_id,row_index,document_id,workspace_id,client_id,user_id,direction,row_cents,amount_cents,invoice_cents,basis,source_hash,source_revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),statement,0,doc.id,u.workspace_id,c.id,u.id,dir,5000,5000,10025,basis,createHash('sha256').update(doc.data).digest('hex'),rev).run()};
 await alloc(b);await alloc(both);
 const path='/partner-aging?client='+c.id;const get=async()=>await (await api(path,{cookie:owner})).json();let r=await get();
 assert.equal(r.matched,4);assert.equal(r.totals.find(t=>t.source==='manual').remaining_cents,10000);assert.equal(r.totals.find(t=>t.source==='bank').remaining_cents,5025);assert.deepEqual(r.excluded.map(x=>x.reason).sort(),['overlap','untracked']);
 await post('/invoice-tracker/reverse',{confirm:true,client_id:c.id,document_id:a.id,payment_id,reason:'Synthetic reversal'},owner,201);r=await get();assert.equal(r.totals.find(t=>t.source==='manual').remaining_cents,10025);
 await api(path,{cookie:other,code:404});await api(path,{code:401});await api(path,{method:'POST',body:{},cookie:owner,code:405});
 const inv=await(await post('/invite',{client_id:c.id,email:'client@example.invalid'},owner)).json();const cli=session(await post('/invite/redeem',{code:new URL(inv.link).hash.split('=')[1],username:'agingclient',name:'Test client',password}));await api(path,{cookie:cli,code:403});
 assert.equal((await db.prepare('SELECT count(*) AS n FROM invoice_tracking').first()).n,2);assert.equal((await db.prepare('SELECT count(*) AS n FROM bank_allocations').first()).n,2);
 }finally{await mf.dispose()}
});
