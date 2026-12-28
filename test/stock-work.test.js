import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {quantityMilli,stockProjection} from '../src/stock-work.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('stock quantity uses exact thousandths and rejects invalid input',()=>{
 assert.equal(quantityMilli('12,003'),12003);assert.equal(quantityMilli('0.001'),1);assert.equal(quantityMilli('0'),0);
 for(const v of ['-1','1e3','0.0001','1000000','100,000.0','1\n','1\r','1.2\n',' 1','1 ',3])assert.throws(()=>quantityMilli(v));
});
test('stock register: firm isolation, exact levels, guarded transfers, stale revisions and immutable corrections',async()=>{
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
 const base='/stock-work',query=base+'?client=c1';
 const call=async(path,method='GET',data=null,status=200,who='a',orig=origin)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:orig,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 const product={client:'c1',name:'Synthetic product',sku:'ABC',unit:'kg',minimum:'2',confirm:true};
 await call(base+'/product','POST',{...product,confirm:false},400);await call(base+'/product','POST',{...product,client:'c3'},404);await call(base+'/product','POST',product,403,'b');
 const p=(await call(base+'/product','POST',product,201)).id;
 await call(base+'/product','POST',{...product,sku:' abc '},409);
 const loc=async(name,client='c1')=>(await call(base+'/location','POST',{client,name,confirm:true},201)).id;
 const a=await loc('Depot A'),b=await loc('Depot B'),other=await loc('Other firm','c2');
 let st=await call(query);assert.equal(st.items[0].quantity,0);assert.equal(st.items[0].low,true);
 const entry={client:'c1',revision:st.revision,product_id:p,from_location:'',to_location:a,quantity:'5.001',description:'Opening stock',confirm:true};
 const first=(await call(base+'/move','POST',entry,201)).id;
 await call(base+'/move','POST',entry,409);st=await call(query);assert.equal(st.items[0].quantity,5001);
 await call(base+'/move','POST',{...entry,revision:st.revision,from_location:a,to_location:b,quantity:'5.002'},409);
 await call(base+'/move','POST',{...entry,revision:st.revision,from_location:a,to_location:other,quantity:'1'},409);
 const transfer=(await call(base+'/move','POST',{...entry,revision:st.revision,from_location:a,to_location:b,quantity:'3.001',description:'Transfer'},201)).id;
 st=await call(query);assert.equal(st.items[0].quantity,5001);assert.deepEqual(st.items[0].levels.map(l=>l.quantity),[2000,3001]);
 const out=(await call(base+'/move','POST',{...entry,revision:st.revision,from_location:b,to_location:'',quantity:'3',description:'Issue'},201)).id;
 st=await call(query);assert.equal(st.items[0].quantity,2001);assert.equal(st.items[0].low,false);
 const reverse=async(id,status=201)=>call(base+'/reverse','POST',{client:'c1',revision:st.revision,entry:id,reason:'Synthetic correction',confirm:true},status);
 await reverse(transfer,409);await reverse(first,409);
 await reverse(out);st=await call(query);assert.equal(st.items[0].quantity,5001);assert.equal(st.moves.find(x=>x.id===out).state,'reversed');
 await reverse(out,409);await reverse(transfer);st=await call(query);assert.deepEqual(st.items[0].levels.map(l=>l.quantity),[5001,0]);
 await reverse(first);st=await call(query);assert.equal(st.items[0].quantity,0);assert.equal(st.items[0].low,true);
 await call(query,'GET',null,403,'b');await call(query,'GET',null,403,'c');await call(query,'GET',null,401,'');await call(query,'GET',null,404,'d');
 assert.throws(()=>db.prepare("UPDATE stock_moves SET quantity=1 WHERE id=?").run(first),/stock_immutable/);
 assert.throws(()=>db.prepare("DELETE FROM stock_moves WHERE id=?").run(first),/stock_immutable/);
 assert.equal(db.prepare("SELECT count(*) n FROM documents").get().n,0);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action LIKE 'stock.%'").get().n,10);
 }finally{db.close()}
});
