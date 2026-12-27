import Papa from 'papaparse';import {csvCell,romanianMinor,reviewedInvoiceCSV} from '../src/reviewed-invoice-csv.js';
import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import {REPORT_LIMIT,managementSummary} from '../src/management-report.js';import worker from '../src/worker.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{for(const s of statements)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('portable CSV quotes and neutralizes formulas including leading whitespace, invisibles and control characters; cents are exact',()=>{
 assert.equal(romanianMinor(0),'0,00');assert.equal(romanianMinor(1),'0,01');assert.equal(romanianMinor(999999999999),'9999999999,99');
 assert.throws(()=>romanianMinor(1.001));assert.throws(()=>romanianMinor(-1));
 for(const v of ['=SUM(1;2)',' +cmd','\u200b-10','\t@foo','\uFEFF＝formula','\r\n=1','\u2028+1'])assert.match(csvCell(v),/^"'/);
 assert.equal(csvCell('A;"B"\nC'),'"A;""B"" C"');assert.equal(csvCell('Plain'),'\"Plain\"');
 assert.throws(()=>reviewedInvoiceCSV({matched:1},{documents:[],excluded:[],other_currency_documents:[]},[],{}),/integral/);
});
test('management report flags duplicates, special/credit/missing totals and keeps currency and direction separate',()=>{
 const base={status:'approved',issue_date:'2026-12-01',seller_cui:'12345678',seller_name:'Demo',seller_country:'RO',buyer_cui:'87654321',buyer_name:'Buyer',buyer_country:'RO',currency:'RON',total:0.1};
 const r=managementSummary([
 {...base,id:'1',number:'A'},{...base,id:'2',number:'B',total:0.2},{...base,id:'3',number:'C',currency:'EUR',total:20},
 {...base,id:'4',number:'D',seller_cui:'87654321',seller_name:'Buyer',buyer_cui:'12345678',buyer_name:'Demo',total:'12,34'},
 {...base,id:'5',number:'E',total:-10},{...base,id:'6',number:'F',total:null},
 {...base,id:'7',number:'G',special_type:1},{...base,id:'8',number:'H',invoice_type:'381'},{...base,id:'9',number:'I',credit_note:'true'},
 {...base,id:'10',number:'J'},{...base,id:'11',number:'j ',seller_cui:'RO012345678'},{...base,id:'12',number:''},
 {...base,id:'13',number:'K',buyer_cui:''},{...base,id:'14',number:'L',total:0},{...base,id:'15',number:'M',currency:'JPY'}
 ],'12345678','RON');
 assert.deepEqual(r.totals,{customer:{cents:30,count:3},supplier:{cents:1234,count:1}});assert.equal(r.other_currency_count,1);assert.equal(r.documents.length,4);assert.equal(r.excluded.length,10);
 assert.equal(r.excluded.filter(x=>x.reason==='duplicate').length,2);assert.equal(r.excluded.filter(x=>x.reason==='special').length,3);assert(r.excluded.some(x=>x.reason==='number'));assert(r.excluded.some(x=>x.reason==='counterparty'));
 assert.deepEqual(r.days,[{date:'2026-12-01',customer_cents:30,supplier_cents:1234,customer_count:3,supplier_count:1}]);
});
test('management report API separates dossier lifecycle and issue dates, scopes roles, refuses incomplete aggregates',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:adapter(db),BOOTSTRAP_SECRET:'synthetic-report-key-12345678'},origin='https://example.invalid',password='synthetic-management-password';
 const call=async(path,method='GET',data,session='',status=200)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.100',Cookie:session,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 };
 try{
 const owner=await call('/setup','POST',{workspace:'Synthetic cabinet',name:'Test Owner',username:'reportowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
 const pilot=await call('/register','POST',{username:'reportpeer',workspace:'Test pilot',name:'Test Pilot',password,password_confirmation:password,pilot_ack:true});
 const om=(await call('/me','GET',null,owner.cookie)).user,pm=(await call('/me','GET',null,pilot.cookie)).user;
 const c1=(await call('/clients','POST',{name:'Selected firm',cui:'12345678'},owner.cookie,201)).client,c2=(await call('/clients','POST',{name:'Other firm',cui:'23456789'},owner.cookie,201)).client,c3=(await call('/clients','POST',{name:'Other tenant',cui:'12345678'},pilot.cookie,201)).client;
 const base={number:'F1',date:'2026-12-03',seller:{cui:c1.cui,name:'Selected firm',country:'RO'},buyer:{cui:'34567890',name:'Demo buyer',country:'RO'},total:100.25,currency:'RON'};
 const insert=(client,user,data,status='approved',kind='invoice',period='2026-12')=>{const id=crypto.randomUUID();db.prepare('INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,user.workspace_id,client.id,user.id,'upload',kind,id+'.pdf','application/pdf',user.workspace_id+'/'+client.id+'/'+id,id,status,typeof data==='string'?data:JSON.stringify(data),period);return id};
 const good=insert(c1,om,base),exported=insert(c1,om,{...base,number:'F2',date:'2026-12-31',total:0.3},'exported','invoice','2027-01');
 const received=insert(c1,om,{...base,number:'F3',seller:base.buyer,buyer:base.seller,total:5});
 insert(c1,om,{...base,number:'F4',currency:'EUR',total:'2.30'},'approved','invoice',null);
 insert(c1,om,{...base,number:'F5',date:'2026-11-30'});insert(c1,om,{...base,number:'F6',date:'2027-01-01'},'approved','invoice','2027-01');
 insert(c1,om,{...base,number:'Review'},'review');insert(c1,om,{...base,number:'Rejected'},'rejected');insert(c1,om,base,'approved','z');
 insert(c1,om,{...base,number:'Invalid',date:'2026-12-32'});insert(c1,om,'{malformed','approved','invoice',null);
 insert(c1,om,{...base,number:'Credit',total:-10});insert(c1,om,{...base,number:'Special',flags:['Tip factură special: verificați manual.']});insert(c1,om,{...base,number:'Boolean',total:true});
 insert(c2,om,base);insert(c3,pm,base);
 const path=(c,patch={})=>'/management-report?'+new URLSearchParams({client:c.id,period:'2026-12',from:'2026-12-01',to:'2026-12-31',currency:'RON',...patch});
 const get=(patch={},session=owner.cookie,status=200,c=c1)=>call(path(c,patch),'GET',null,session,status);
 const r=await get();assert.equal(r.matched,7);assert.equal(r.invalid_dates,2);assert.equal(r.unassigned,2);assert.equal(r.lifecycle_total,10);assert.equal(r.other_currency_count,1);assert.equal(r.excluded.length,3);assert.equal(r.documents.length,3);
 assert.deepEqual(r.totals,{customer:{cents:10055,count:2},supplier:{cents:500,count:1}});assert(r.documents.some(x=>x.id===good));assert(r.documents.some(x=>x.id===exported));assert(r.documents.some(x=>x.id===received));assert(r.excluded.some(x=>x.reason==='missing'));
 const csvCall=async(c,patch={},revision=r.export_revision,session=owner.cookie,status=200,confirm=true)=>{
  const csvPath=path(c,patch).replace('/management-report?','/management-report/csv?');
  const response=await worker.fetch(new Request(origin+'/api'+csvPath,{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.100',Cookie:session,'Content-Type':'application/json'},body:JSON.stringify({confirm,revision})}),env);
  assert.equal(response.status,status,csvPath+' '+(response.status===status?'':await response.clone().text()));return response;
 };
 assert.match(r.export_revision,/^[a-f0-9]{64}$/);
 await csvCall(c1,{},r.export_revision,owner.cookie,400,false);
 await csvCall(c1,{},'0'.repeat(64),owner.cookie,409);
 const csv=await csvCall(c1);assert.equal(csv.headers.get('x-harvest-rows'),'7');assert.equal(csv.headers.get('x-harvest-included'),'3');assert.equal(csv.headers.get('x-harvest-excluded'),'3');assert.equal(csv.headers.get('x-harvest-other-currency'),'1');assert.equal(csv.headers.get('cache-control'),'private, no-store');assert.match(csv.headers.get('content-disposition'),/^attachment/);
 const bytes=new Uint8Array(await csv.arrayBuffer());assert.deepEqual(Array.from(bytes.slice(0,3)),[239,187,191]);
 const parsed=Papa.parse(new TextDecoder().decode(bytes),{header:true,delimiter:';',skipEmptyLines:true});assert.deepEqual(parsed.errors,[]);assert.equal(parsed.data.length,7);
 const rows=parsed.data,inc=rows.filter(x=>x.Rezultat==='INCLUS'),excluded=rows.filter(x=>x.Rezultat==='EXCLUS'),otherRows=rows.filter(x=>x.Rezultat==='ALTĂ_MONEDĂ');
 assert.equal(inc.reduce((n,x)=>n+Number(x['Total brut eligibil (unități minore)']),0),10555);
 assert.equal(inc.find(x=>x['ID document Harvest']===good)['Total brut eligibil (format RO)'],'100,25');
 assert.equal(inc.find(x=>x['ID document Harvest']===exported)['Stare sursă (cod)'],'exported');
 assert.equal(inc.find(x=>x['ID document Harvest']===received).Sens,'Primită');
 assert.equal(excluded.length,3);assert(excluded.every(x=>x['Total brut eligibil (unități minore)']===''&&x.Motiv));
 assert.equal(otherRows.length,1);assert.equal(otherRows[0]['Monedă document'],'EUR');assert.equal(otherRows[0]['Total brut eligibil (format RO)'],'');
 assert(rows.every(x=>x['ID firmă Harvest']===c1.id&&x['Fără dată validă în firmă, toate perioadele (total repetat)']==='2'));
 // Changed source requires a fresh preview; formula-looking names/numbers
 // are literalized and the original document status remains unchanged.
 db.prepare('UPDATE documents SET data=? WHERE id=?').run(JSON.stringify({...base,number:' \u200b=SUM(1;2)',buyer:{...base.buyer,name:'\t@demo'},total:100.26}),good);
 await csvCall(c1,{},r.export_revision,owner.cookie,409);
 const fresh=await get();assert.notEqual(fresh.export_revision,r.export_revision);
 const text2=await(await csvCall(c1,{},fresh.export_revision)).text(),rows2=Papa.parse(text2,{header:true,delimiter:';',skipEmptyLines:true}).data;
 const modified=rows2.find(x=>x['ID document Harvest']===good);assert.match(modified['Număr document (max. 240 caractere)'],/^'/);assert.match(modified['Partener documentat'],/^'/);assert.equal(modified['Total brut eligibil (format RO)'],'100,26');
 assert.equal(db.prepare('SELECT status FROM documents WHERE id=?').get(good).status,'approved');
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='report.reviewed_csv'").get().n,2);
 const empty=await get({from:'2026-12-10',to:'2026-12-10'});assert.equal(empty.export_revision,null);
 await csvCall(c1,{from:'2026-12-10',to:'2026-12-10'},'0'.repeat(64),owner.cookie,409);
 await csvCall(c3,{},r.export_revision,owner.cookie,404);await csvCall(c1,{},r.export_revision,pilot.cookie,404);
 assert.equal((await get({currency:'EUR'})).totals.customer.cents,230);assert.equal((await get({from:'2026-12-31',to:'2026-12-31'})).matched,1);
 assert.equal((await get({from:'2026-12-31',to:'2026-12-31'})).lifecycle_total,r.lifecycle_total);
 await get({from:'2026-11-30'},owner.cookie,400);await get({currency:'JPY'},owner.cookie,400);await get({},owner.cookie,404,c3);await get({},pilot.cookie,404);
 const ci=await call('/invite','POST',{client_id:c1.id,email:'client@example.invalid'},owner.cookie),client=await call('/invite/redeem','POST',{code:new URL(ci.link).hash.split('=')[1],username:'reportclient',name:'Test client',password});
 await get({},client.cookie,403);const si=await call('/team/invite','POST',{email:'staff@example.invalid',client_ids:[c1.id],confirm:true},owner.cookie,201),staff=await call('/team/redeem','POST',{code:new URL(si.link).hash.split('=')[1],username:'reportstaff',name:'Test staff',password,password_confirmation:password});
 await get({},staff.cookie,403);await csvCall(c1,{},fresh.export_revision,client.cookie,403);await csvCall(c1,{},fresh.export_revision,staff.cookie,403);await csvCall(c1,{},fresh.export_revision,'',401);await call(path(c1),'POST',{},owner.cookie,405);await get({},'',401);
 const big=(await call('/clients','POST',{name:'Large synthetic firm',cui:'45678901'},owner.cookie,201)).client;
 for(let k=0;k<REPORT_LIMIT;k++)insert(big,om,{...base,seller:{cui:big.cui,name:'Large firm',country:'RO'},number:'L'+k,total:0.01});
 const full=await get({},owner.cookie,200,big);assert.equal(full.matched,REPORT_LIMIT);assert.equal(full.totals.customer.cents,500);
 insert(big,om,{...base,seller:{cui:big.cui,name:'Large firm',country:'RO'},number:'Lmore'});
 const capped=await get({},owner.cookie,200,big);assert.equal(capped.matched,501);assert.equal(capped.over_limit,true);assert.equal(capped.totals,null);assert.equal(capped.lifecycle_total,501);assert.deepEqual(capped.documents,[]);assert.equal(capped.export_revision,null);await csvCall(big,{},full.export_revision,owner.cookie,413);
 assert.equal(db.prepare("SELECT count(*) AS n FROM invoice_tracking").get().n,0);
 }finally{db.close()}
});
