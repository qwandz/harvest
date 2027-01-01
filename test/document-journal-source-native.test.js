import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';

test('native D1 document-linked drafts: duplicate/stale guard, source race, archive, export and manual independence',{timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'synthetic-doc-journal'},r2Buckets:{FILES:'synthetic-doc-journal-bucket'},host:'127.0.0.1',port:0}));
 try{
 const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),env={DB,FILES,BOOTSTRAP_SECRET:'synthetic-link-setup-123456789'},origin='https://example.invalid',password='Synthetic-link-test-password-42';
 const apply=async name=>DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>DB.prepare(s)));
 const migration='0110_document_journal_sources.sql';
 for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')&&n<migration).sort())await apply(n);
 // The worker reads this table on every document; it does not depend on the migration under test.
 await apply('0138_document_corrections.sql');
 let i=0;const api=async(path,{method='GET',body,cookie,code=200}={})=>{
  const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++i%250+1)};if(cookie)headers.Cookie=cookie;
  if(body!==undefined&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body);}
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r;
 };
 const json=async(path,opts)=>await(await api(path,opts)).json(),post=(path,body,cookie,code=200)=>json(path,{method:'POST',body,cookie,code}),get=(path,cookie,code=200)=>json(path,{cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0],id=()=>crypto.randomUUID();
 const owner=session(await api('/setup',{method:'POST',body:{workspace:'Synthetic cabinet',name:'Owner',username:'linkowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}}));
 const peer=session(await api('/register',{method:'POST',body:{workspace:'Synthetic peer',name:'Peer',username:'linkpeer',password,password_confirmation:password,pilot_ack:true}}));
 const firm=(await post('/clients',{name:'Synthetic firm',cui:'87654321'},owner,201)).client,other=(await post('/clients',{name:'Other firm',cui:'23456789'},owner,201)).client,foreign=(await post('/clients',{name:'Peer firm',cui:'87654321'},peer,201)).client;
 const invite=await post('/invite',{client_id:firm.id,email:'client@example.invalid'},owner),client=session(await api('/invite/redeem',{method:'POST',body:{code:new URL(invite.link).hash.split('=')[1],username:'linkclient',name:'Client',password}}));
 const me=(await get('/me',owner)).user;
 const a=(await post('/work-accounts',{client:firm.id,name:'Synthetic A',code:'A',confirm:true},owner,201)).account,b=(await post('/work-accounts',{client:firm.id,name:'Synthetic B',code:'B',confirm:true},owner,201)).account;
 const day='2026-12-15',period='2026-12',lines=(amount='26.00')=>[{account_id:a.id,account_revision:a.revision,side:'debit',amount},{account_id:b.id,account_revision:b.revision,side:'credit',amount}];
 const raw='BON FISCAL NR. 0021\nDATA: 15.12.2026\nTOTAL LEI: 26,00\nTOTAL TVA: 4,51\nCARD: 26,00';
 const upload=async (name,seq,kind='receipt',intakePeriod=period)=>{
  const f=new FormData();f.set('client_id',firm.id);f.set('kind',kind);f.set('period',intakePeriod);f.set('file',new File([kind==='invoice'?readFileSync(new URL('sample-invoice.xml',import.meta.url)):Uint8Array.of(137,80,78,71,13,10,26,10,seq)],name,{type:kind==='invoice'?'application/xml':'image/png'}));if(kind==='receipt')f.set('raw_text',raw);
  const r=await post('/documents',f,owner,201),d=(await get('/documents/'+r.id,owner)).document;
  if(kind==='invoice'){d.data.reverse='no';d.data.cashVAT='no';d.data.lines[0].account='628';}
  await post('/documents/'+r.id+'/approve',{data:d.data,confirm:true,distinct_receipt:true},owner);return r.id;
 };
 const receipt=await upload('synthetic.png',1),legacyDoc=await upload('legacy.png',2),invoice=await upload('synthetic.xml',3,'invoice'),raceDoc=await upload('race.png',4),sagaDoc=await upload('saga.png',5);
 const draftBase={client:firm.id,entry_date:day,description:'Synthetic manual',lines:lines(),confirm:true};
 const snapshot=lines().map((l,i)=>({...l,amount:2600,code:[a.code,b.code][i],name:[a.name,b.name][i]}));
 const legacy=id();
 await DB.prepare('INSERT INTO journal_drafts(id,workspace_id,client_id,created_by,entry_date,description,lines,revision) VALUES(?,?,?,?,?,?,?,?)').bind(legacy,me.workspace_id,firm.id,me.id,day,'Document Old · '+legacyDoc,JSON.stringify(snapshot),id()).run();
 await apply(migration);
 const getDrafts=()=>get('/journal-drafts?client='+firm.id,owner).then(r=>r.drafts),archive=d=>post('/journal-drafts/'+d.id+'/archive',{revision:d.revision,confirm:true},owner);
 const balance=()=>get('/draft-ledger-reports?client='+firm.id+'&period='+period+'&mode=balance',owner);
 const source=(document,who=owner,c=firm,code=200)=>get('/journal-drafts/source?client='+c.id+'&document='+document,who,code);
 const initial=(await getDrafts()).find(d=>d.id===legacy);
 assert.equal(initial.source_state,'legacy_unverified');assert.equal((await balance()).exceptions[0].reason,'legacy_source');
 assert.equal((await source(legacyDoc)).source.existing.id,legacy);
 const sourcePayload=s=>({document_id:s.document_id,revision:s.revision,digest:s.digest});
 const create=(s,patch={},code=201)=>post('/journal-drafts',{...draftBase,source:sourcePayload(s),...patch},owner,code);
 await create((await source(legacyDoc)).source,{},409);await archive(initial);
 assert.equal((await balance()).totals.debit,0);
 const s=(await source(receipt)).source;assert.equal(s.minor,2600);assert.match(s.digest,/^[a-f0-9]{64}$/);
 await source(receipt,client,firm,403);await source(receipt,peer,firm,404);await source(receipt,owner,other,404);await source(receipt,peer,foreign,404);
 await create({...s,digest:'0'.repeat(64)},{},409);await create(s,{entry_date:'2026-12-16'},400);await create(s,{lines:lines('25.99')},400);
 const d=(await create(s)).draft;assert.equal(d.source_state,'current');assert.equal(d.source_document_id,receipt);
 await create(s,{},409);assert.equal((await balance()).totals.debit,2600);
 assert.equal((await get('/current-close-evidence/preview?client='+firm.id+'&period='+period,owner)).report.totals.debit,2600);
 assert.equal((await get('/journal-drafts/'+d.id+'/history',owner)).source.digest,s.digest);
 await assert.rejects(DB.prepare('UPDATE journal_drafts SET source_document_id=?,revision=? WHERE id=?').bind(raceDoc,id(),d.id).run(),/journal_source_immutable/);
 await assert.rejects(DB.prepare('DELETE FROM documents WHERE id=?').bind(receipt).run(),/FOREIGN KEY/);
 const archPreview=await get('/document-lifecycle/'+receipt+'/preview',owner);assert.equal(archPreview.eligible,false);
 await post('/document-lifecycle/'+receipt+'/archive',{revision:archPreview.revision,reason:'test',confirm:true},owner,409);
 assert.equal((await DB.prepare('SELECT count(*) n FROM archived_documents WHERE id=?').bind(receipt).first()).n,0);
 await assert.rejects(DB.prepare("UPDATE documents SET status='exported' WHERE id=?").bind(receipt).run(),/journal_source_export_conflict/);
 const old=(await get('/documents/'+receipt,owner)).document;
 await post('/documents/'+receipt+'/approve',{data:{...old.data,total:30,net:25.49,vat:4.51,card:30,receiptItems:[]},confirm:true},owner);
 const newer=(await source(receipt)).source;assert.notEqual(newer.revision,s.revision);assert.notEqual(newer.digest,s.digest);
 assert.equal((await getDrafts()).find(x=>x.id===d.id).source_state,'stale');
 const stale=await balance();assert.equal(stale.withheld,true);assert.equal(stale.totals,null);assert.equal(stale.exceptions[0].reason,'stale_source');
 assert.equal((await get('/current-close-evidence/preview?client='+firm.id+'&period='+period,owner)).report.withheld,true);
 const month=await get('/close-studio?client='+firm.id+'&mode=month&period='+period,owner);assert.equal(month.current,null);assert.match(month.problem,/ciorne nevalide/);
 await create(newer,{lines:lines('30.00')},409);
 await json('/journal-drafts/'+d.id,{method:'PATCH',cookie:owner,body:{entry_date:day,description:'Attempt stale edit',lines:lines(),confirm:true,revision:d.revision},code:409});
 await archive(d);assert.equal((await get('/document-lifecycle/'+receipt+'/preview',owner)).eligible,false);await assert.rejects(DB.prepare('DELETE FROM documents WHERE id=?').bind(receipt).run(),/FOREIGN KEY/);
 const replacement=(await create((await source(receipt)).source,{lines:lines('30.00')})).draft;
 assert.equal((await balance()).totals.debit,3000);assert.equal((await balance()).totals.drafts,1);
 // D1 trigger detects a source change after API read but before INSERT.
 const rs=(await source(raceDoc)).source;const oldBatch=DB.batch.bind(DB);let raced=false;
 env.DB={prepare:DB.prepare.bind(DB),batch:async stmts=>{if(!raced){raced=true;await DB.prepare("UPDATE documents SET data=json_set(data,'$.total',29) WHERE id=?").bind(raceDoc).run()}return oldBatch(stmts)}};
 await create(rs,{},409);env.DB=DB;
 assert.equal((await getDrafts()).filter(x=>x.source_document_id===raceDoc).length,0);
 const inv=(await source(invoice)).source,invDraft=(await create(inv,{entry_date:inv.date,lines:lines('121.00')})).draft;
 const batch=async()=>({client_id:firm.id,period,items:(await get('/exports/preview?client='+firm.id+'&period='+period,owner)).items.map(({id,version})=>({id,version})),confirm:true});
 assert.match((await get('/exports/preview?client='+firm.id+'&period='+period,owner)).items[0].issue,/Ciornă/);
 await post('/exports',await batch(),owner,409);
 assert.equal((await get('/documents/'+invoice,owner)).document.status,'approved');
 assert.equal((await DB.prepare('SELECT count(*) n FROM exports').first()).n,0);
 await archive(invDraft);
 // Race a new valid source-linked draft into existence after export preflight;
 // the atomic export INSERT guard blocks the attempt and removes staged R2 bytes.
 const ivSource=(await source(invoice)).source,raceExportId=id(),invLines=lines('121.00').map((l,i)=>({...l,amount:12100,code:[a.code,b.code][i],name:[a.name,b.name][i]})),beforeObjects=(await FILES.list()).objects.length;
 let exportRaced=false;
 env.DB={prepare:DB.prepare.bind(DB),batch:async stmts=>{if(!exportRaced){exportRaced=true;await DB.prepare('INSERT INTO journal_drafts(id,workspace_id,client_id,created_by,entry_date,description,lines,revision,source_document_id,source_document_revision,source_document_hash,source_document_minor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(raceExportId,me.workspace_id,firm.id,me.id,ivSource.date,'Synthetic race',JSON.stringify(invLines),id(),invoice,ivSource.revision,ivSource.digest,12100).run()}return oldBatch(stmts)}};
 await post('/exports',await batch(),owner,409);env.DB=DB;
 assert.equal((await FILES.list()).objects.length,beforeObjects);assert.equal((await DB.prepare('SELECT count(*) n FROM exports').first()).n,0);
 await archive((await getDrafts()).find(x=>x.id===raceExportId));
 const out=await post('/exports',await batch(),owner);assert.equal(out.count,1);
 await source(invoice,owner,firm,409);
 // Real combined lifecycle archive/restore and both directions of the receipt-vs-draft guard.
 const unlinkedPreview=await get('/document-lifecycle/'+sagaDoc+'/preview',owner);assert(unlinkedPreview.eligible);
 await post('/document-lifecycle/'+sagaDoc+'/archive',{revision:unlinkedPreview.revision,reason:'inactive',confirm:true},owner);
 await source(sagaDoc,owner,firm,404);
 const archived=(await get('/document-lifecycle/'+sagaDoc,owner)).document;
 await post('/document-lifecycle/'+sagaDoc+'/restore',{revision:archived.revision,confirm:true},owner);
 const originReceipt=(await get('/documents/'+sagaDoc,owner)).document;
 await post('/documents/'+sagaDoc+'/approve',{data:{...originReceipt.data,number:'SAGA-001',seller:{name:'Synthetic supplier',cui:'RO23456789'},receiptBuyerCui:'',net:100,vat:21,total:121,receiptVatRate:21,card:121,receiptItems:[],flags:[]},confirm:true},owner);
 const sgSource=(await source(sagaDoc)).source,sgDraft=(await create(sgSource,{lines:lines('121.00')})).draft;const listReceipt=async()=> (await get('/saga-receipts?client='+firm.id+'&period='+period,owner)).documents.find(x=>x.id===sagaDoc);
 let sgRow=await listReceipt();assert(sgRow.issues.some(x=>x.includes('ciornă')));
 const classification={type:'B',description:'Synthetic receipt purchase',account:'628',deduction:'normal',vat_rate:21,confirm_single_rate:true,confirm_normal:true,confirm_purchase:true};
 const classify=async(row,code=200)=>post('/saga-receipts/classify',{client_id:firm.id,period,items:[{id:sagaDoc,revision:row.revision,classification}]},owner,code);
 await classify(sgRow,409);await archive(sgDraft);sgRow=await listReceipt();assert.deepEqual(sgRow.issues,[]);await classify(sgRow);
 const sgPrev=await post('/saga-receipts/preview',{client_id:firm.id,period,ids:[sagaDoc]},owner);
 const nextSg=(await source(sagaDoc)).source,nextDraft=(await create(nextSg,{lines:lines('121.00')})).draft;
 const sgConfirm=(preview,code=201)=>post('/saga-receipts/confirm',{client_id:firm.id,period,ids:preview.ids,preview_sha256:preview.preview_sha256,confirm:true},owner,code);
 await sgConfirm(sgPrev,409);await archive(nextDraft);
 const freshSg=await post('/saga-receipts/preview',{client_id:firm.id,period,ids:[sagaDoc]},owner),sgExport=await sgConfirm(freshSg);assert.equal(sgExport.count,1);
 await source(sagaDoc,owner,firm,409);
 const manual=(await post('/journal-drafts',{...draftBase,description:'Document not a UUID · ordinary manual',lines:lines('2.00')},owner,201)).draft;
 assert.equal(manual.source_state,'manual');assert.equal((await balance()).totals.debit,3200);
 assert.equal((await DB.prepare('SELECT count(*) n FROM native_ledger_events').first()).n,0);
 assert.equal((await getDrafts()).find(x=>x.id===replacement.id).source_state,'current');
 // An archived receipt cannot silently re-enter a subsequently submitted
 // period. Verify both pre-existing closure and closure racing the original read.
 const closed=await upload('closed-month.png',9,'receipt','2026-11'),closedPreview=await get('/document-lifecycle/'+closed+'/preview',owner);
 await post('/document-lifecycle/'+closed+'/archive',{revision:closedPreview.revision,reason:'inactive',confirm:true},owner);
 const closedArchive=(await get('/document-lifecycle/'+closed,owner)).document;
 const submitMonth=()=>DB.prepare("INSERT INTO monthly_packets(workspace_id,client_id,period,status,submitted_at,submitted_by) VALUES(?,?,?,'submitted',CURRENT_TIMESTAMP,?)").bind(me.workspace_id,firm.id,'2026-11',me.id).run();
 let closureRaced=false;env.DB={prepare:DB.prepare.bind(DB),batch:async stmts=>{if(!closureRaced){closureRaced=true;await submitMonth()}return oldBatch(stmts)}};
 await post('/document-lifecycle/'+closed+'/restore',{revision:closedArchive.revision,confirm:true},owner,409);env.DB=DB;
 assert(closureRaced);await source(closed,owner,firm,404);assert.equal((await get('/document-lifecycle/'+closed,owner)).document.state,'archived');
 await post('/document-lifecycle/'+closed+'/restore',{revision:closedArchive.revision,confirm:true},owner,409);
 assert.equal((await reqArchivedFile(closed)).byteLength,9);
 async function reqArchivedFile(doc){return (await api('/document-lifecycle/'+doc+'/file',{cookie:owner})).arrayBuffer();}
 // Monthly packet explicitly reopened; the archived source is still recoverable.
 await DB.prepare("UPDATE monthly_packets SET status='draft' WHERE workspace_id=? AND client_id=? AND period='2026-11'").bind(me.workspace_id,firm.id).run();
 await post('/document-lifecycle/'+closed+'/restore',{revision:closedArchive.revision,confirm:true},owner);
 assert.equal((await get('/documents/'+closed,owner)).document.status,'approved');
 // Exercise the real XML writer and D1 commit using synthetic copies with equal timestamps.
 const template=JSON.parse((await DB.prepare('SELECT data FROM documents WHERE id=?').bind(invoice).first()).data);
 async function seed(n,work,patch={},kind='invoice',status='approved'){
  const id=crypto.randomUUID(),data={...template,number:'TEST-'+n,date:work+'-05',...patch};
  await DB.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,created_at,intake_period) VALUES(?,?,?,?,'upload',?,?,'application/xml',?,?,?,?,'2027-03-01 08:00:00',?)")
   .bind(id,me.workspace_id,firm.id,me.id,kind,id+'.xml',me.workspace_id+'/'+firm.id+'/'+id,String(n).padStart(64,'0'),status,JSON.stringify(data),work).run();
 }
 const list=(period,end=period,page=0)=>get('/exports/preview?'+new URLSearchParams({client:firm.id,period,end,page}),owner);
 const payload=(period,rows)=>({client_id:firm.id,period,confirm:true,items:rows.map(({id,version})=>({id,version}))});
 for(let n=1;n<=5;n++)await seed(n,n<=2?'2026-12':'2027-01');
 const dec=await list('2026-12'),both=await list('2026-12','2027-01');
 assert.equal(dec.items.length,2);assert.equal(both.items.length,5);
 const mixed={...payload('2026-12',both.items),end:'2027-01'};
 await post('/exports',mixed,owner,409);
 await post('/exports',{...mixed,end:'2026-12',confirmRange:true},owner,409);
 assert.equal((await post('/exports',payload('2026-12',dec.items),owner)).count,2);
 assert.equal((await list('2027-01')).items.length,3);
 await seed(6,'2027-02');
 const range=await list('2027-01','2027-02');
 const multi=await post('/exports',{...payload('2027-01',range.items),end:'2027-02',confirmRange:true},owner);
 assert.equal(multi.count,4);
 assert.deepEqual(JSON.parse((await DB.prepare("SELECT detail FROM audit WHERE action='export.created' AND target=?").bind(multi.id).first()).detail).months,{'2027-01':3,'2027-02':1});
 await seed(7,'2027-03',{currency:'EUR'});
 await seed(8,'2027-03');
 await seed(9,'2027-03',{number:'TEST-8'},'receipt','exported');
 const excluded=(await list('2027-03')).items;
 assert.equal(excluded.length,2);assert(excluded.every(x=>x.issue&&x.action));
 assert(excluded.some(x=>x.issue.includes('Bon')));assert(excluded.some(x=>x.issue.includes('Valuta')));
 const storno={lines:template.lines.map(l=>({...l,quantity:-l.quantity,net:-l.net,vat:-l.vat})),net:-template.net,vat:-template.vat,total:-template.total};
 await seed(10,'2027-04',storno);
 for(let n=11;n<=110;n++)await seed(n,'2027-04');
 const firstPage=await list('2027-04'),lastPage=await list('2027-04','2027-04',1);
 assert.equal(firstPage.items.length,100);assert.equal(lastPage.items.length,1);
 assert([...firstPage.items,...lastPage.items].some(x=>x.total<0&&!x.issue));
 const once=payload('2027-04',firstPage.items);
 const exported=await post('/exports',once,owner);assert.equal(exported.count,100);
 await post('/exports',once,owner,409);
 const remaining=await list('2027-04');
 assert.deepEqual(remaining.items,lastPage.items);
 assert.equal((await post('/exports',payload('2027-04',remaining.items),owner)).count,1);
 }finally{await mf.dispose()}
});
