import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {countQuantityMilli} from '../src/stock-counts.js';
import {stockCountCSV} from '../src/stock-counts-ui.js';

test('physical count uses exact nonnegative thousandths and protects CSV',()=>{
 assert.equal(countQuantityMilli('12,003'),12003);assert.equal(countQuantityMilli('0'),0);
 assert.equal(countQuantityMilli('999999999.999'),999999999999);
 for(const v of ['-1','1e3','0.0001','1000000000','1,000.0','1\n',3])assert.throws(()=>countQuantityMilli(v));
 const csv=stockCountCSV({client_name:'=formula',location_name:'x',state:'draft',created_at:'x',lines:[{sku:'@bad',name:'Quoted "name"',unit:'kg',expected_milli:100,actual_milli:0,difference_milli:-100}]});
 assert(csv.includes("'=formula"));assert(csv.includes("'@bad"));assert(csv.includes('"Quoted ""name"""'));assert(csv.includes('"-100"'));
});
test('native D1 physical count snapshots through actual Worker; no stock movements or official records',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'stock-count-synthetic'},host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),env={DB:db},origin='https://example.invalid';
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 for(const w of ['w','other'])await db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(w,w).run();
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','23456789'],['c3','other','12345678']])await db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(id,w,'Synthetic '+id,cui).run();
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  await db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused').run();
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');await db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,id,Math.floor(Date.now()/1000)+3600).run();
 }
 await db.batch([db.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')"),db.prepare("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c1')")]);
 let n=0;const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++n),...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  if(status!==null)assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {status:r.status,...await r.json()};
 };
 const stock='/stock-work',base='/stock-counts',query=base+'?client=c1';
 const product=async(client,sku,unit='kg')=>(await call(stock+'/product','POST',{client,name:'Synthetic '+sku,sku,unit,minimum:'0',confirm:true},201)).id;
 const loc=async(client,name)=>(await call(stock+'/location','POST',{client,name,confirm:true},201)).id;
 const p=await product('c1','A'),q=await product('c1','B','buc'),foreignProduct=await product('c2','C'),a=await loc('c1','Depot A'),b=await loc('c1','Depot B'),other=await loc('c2','Foreign depot');
 const work=()=>call(stock+'?client=c1');
 const move=async(quantity,to_location,product_id=p,from_location='')=>call(stock+'/move','POST',{client:'c1',revision:(await work()).revision,product_id,from_location,to_location,quantity,description:'Synthetic',confirm:true},201);
 await move('5.125',a);await move('2',b);
 const create={client:'c1',location_id:a,product_ids:[p,q],confirm:true};
 for(const bad of [{product_ids:[]},{product_ids:[p,p]},{confirm:false}])await call(base,'POST',{...create,...bad},400);
 for(const bad of [{product_ids:[p,foreignProduct]},{location_id:other}])await call(base,'POST',{...create,...bad},409);
 await call(base,'POST',{...create,client:'c3'},404);
 await call(base,'POST',create,403,'b');await call(base,'POST',create,403,'c');
 const item=(await call(base,'POST',create,201)).session,id=item.id,path=base+'/'+id;
 assert.equal(item.location_name,'Depot A');assert.equal(item.lines.find(x=>x.product_id===p).expected_milli,5125);assert.equal(item.lines.find(x=>x.product_id===q).expected_milli,0);assert(item.lines.every(x=>x.actual_milli===null));
 const countMoves=async()=>Number((await db.prepare('SELECT count(*) n FROM stock_moves').first()).n);
 await move('1',a);const moveTotal=await countMoves();
 const current=(await call(path)).session;assert.equal(current.stock_changed,true);assert.equal(current.lines.find(x=>x.product_id===p).expected_milli,5125);
 await call(path,'GET',null,404,'d');await call(query,'GET',null,403,'b');await call(query,'GET',null,403,'c');await call(query,'GET',null,401,'');await call(query,'GET',null,404,'d');await call(path+'/history','GET',null,404,'d');
 const finish=(suffix,revision,status=200)=>call(path+'/'+suffix,'POST',{revision,reason:'Private verification',confirm:true},status);
 await finish('review',item.revision,409);
 const save={revision:item.revision,actual:[{product_id:p,quantity:'4.000'},{product_id:q,quantity:null}],reason:'Private count',confirm:true};
 for(const bad of [{actual:[{product_id:p,quantity:'4'}]},{actual:[{product_id:p,quantity:'4'},{product_id:p,quantity:'0'}]},{actual:[{product_id:p,quantity:'-1'},{product_id:q,quantity:null}]}])await call(path,'PATCH',{...save,...bad},400);
 const partial=(await call(path,'PATCH',save)).session;
 assert.equal(partial.lines.find(x=>x.product_id===p).difference_milli,-1125);assert.equal(partial.lines.find(x=>x.product_id===q).difference_milli,null);
 await call(path,'PATCH',save,409);await finish('review',partial.revision,409);
 const complete={...save,revision:partial.revision,actual:[{product_id:p,quantity:'4.000'},{product_id:q,quantity:'0'}]};
 const attempts=await Promise.all([call(path,'PATCH',complete,null),call(path,'PATCH',complete,null)]);
 assert.deepEqual(attempts.map(x=>x.status).sort(),[200,409]);
 const full=attempts.find(x=>x.status===200).session;assert.equal(full.lines.find(x=>x.product_id===q).difference_milli,0);
 const reviewed=(await finish('review',full.revision)).session;assert.equal(reviewed.state,'reviewed');await finish('cancel',reviewed.revision,409);
 await call(path,'PATCH',{...complete,revision:reviewed.revision},409);
 const versions=(await call(path+'/history')).versions;assert.deepEqual(versions.map(x=>x.state),['reviewed','draft','draft','draft']);assert.equal(versions[0].actual[q],0);assert.equal(versions[3].actual[p],undefined);
 const second=(await call(base,'POST',create,201)).session;assert.equal(second.lines.find(x=>x.product_id===p).expected_milli,6125);
 const cancelled=(await call(base+'/'+second.id+'/cancel','POST',{revision:second.revision,reason:'Private cancel',confirm:true})).session;assert.equal(cancelled.state,'cancelled');
 const list=await call(query+'&state=reviewed');assert.equal(list.sessions.length,1);assert.equal(list.sessions[0].id,id);assert.equal(list.sessions[0].counted,2);
 await assert.rejects(db.prepare("UPDATE stock_counts SET snapshot='[]' WHERE id=?").bind(id).run(),/stock_count_guard|CHECK/);
 await assert.rejects(db.prepare('DELETE FROM stock_counts WHERE id=?').bind(id).run(),/stock_count_immutable/);
 await assert.rejects(db.prepare("UPDATE stock_count_versions SET reason='tamper' WHERE count_id=?").bind(id).run(),/stock_count_immutable/);
 const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'stock_count.%'").all()).results;
 assert.equal(audit.length,6);assert(audit.every(x=>x.detail===''));
 assert.equal(await countMoves(),moveTotal);
 for(const t of ['documents','exports','journal_drafts','invoice_tracking','invoice_tracking_payments','bank_allocations'])assert.equal((await db.prepare('SELECT count(*) n FROM '+t).first()).n,0);
 }finally{await mf.dispose()}
});
