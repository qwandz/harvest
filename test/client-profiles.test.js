import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';import {validateProfile,LEGAL_FORMS} from '../src/client-profiles.js';import {parseProfileCSV,PROFILE_HEADER} from '../src/client-profiles-ui.js';
test('exact legal form, field bounds, no CNP or IBAN, no tax conclusions',()=>{
 assert.ok(LEGAL_FORMS.srl&&LEGAL_FORMS.pfa&&LEGAL_FORMS.ong);
 assert.deepEqual(validateProfile({legal_form:'pfa',activity:'Taxi',caen:'4932',vat_id:'RO12345678',phone:'+40 700 000 000'}),{legal_form:'pfa',activity:'Taxi',caen:'4932',registration:'',vat_id:'RO12345678',phone:'+40 700 000 000',address:''});
 assert.throws(()=>validateProfile({legal_form:'fiction'}));assert.throws(()=>validateProfile({legal_form:'srl',caen:'Taxi'}));assert.throws(()=>validateProfile({legal_form:'srl',address:'1234567890123'}));assert.throws(()=>validateProfile({legal_form:'srl',address:'RO12 AAAA 1234 1234 1234 1234'}));assert.throws(()=>validateProfile({legal_form:'srl',cnp:'123'}));assert.throws(()=>validateProfile({legal_form:'srl',phone:'123456789'},true));
});
test('local CSV exact identity, no duplicate, malformed, overwrites or changed names',()=>{
 const header=PROFILE_HEADER.join(';')+'\n',row='Firma A;12345678;pfa;Taxi;4932;;;+40 700 000 000;';
 const c=[{id:'one',name:'Firma A',cui:'12345678'}];
 const x=parseProfileCSV(header+row,c,[]);assert.equal(x[0].profile.legal_form,'pfa');
 assert.throws(()=>parseProfileCSV(header+row+'\n'+row,c,[]));assert.throws(()=>parseProfileCSV(header+row,[{...c[0],name:'Changed'}],[]));assert.throws(()=>parseProfileCSV(header+row,c,[{client_id:'one'}]));assert.throws(()=>parseProfileCSV(header+row,c,[],true));
});
test('native private profiles: atomic exact identity, owner isolation, guarded edits, no exposed private fields',{timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'client-profile-test'},r2Buckets:{FILES:'client-profile-test'},host:'127.0.0.1',port:0}));
 try{
 const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),origin='http://127.0.0.1:8184',secret='synthetic-client-profile-12345',password='Synthetic-profile-456',env={DB,FILES,BOOTSTRAP_SECRET:secret};
 for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8')).map(q=>DB.prepare(q)));
 let i=0;const call=async(path,{cookie,body,code=200}={})=>{const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++i)};if(cookie)headers.Cookie=cookie;if(body)headers['Content-Type']='application/json';const r=await worker.fetch(new Request(origin+'/api'+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r;};
 const j=async(path,p)=>(await call(path,p)).json(),session=r=>r.headers.get('set-cookie').split(';')[0];
 const owner=session(await call('/setup',{body:{workspace:'Demo',name:'Owner Demo',username:'profile-owner',email:'profile@example.invalid',secret,password}}));const peer=session(await call('/register',{body:{username:'profile-peer',workspace:'Other',name:'Other',password,password_confirmation:password,pilot_ack:true}}));
 const a=(await j('/clients',{cookie:owner,body:{name:'Firma A',cui:'12345678'},code:201})).client,b=(await j('/clients',{cookie:owner,body:{name:'Firma B',cui:'12345679'},code:201})).client,c=(await j('/clients',{cookie:peer,body:{name:'Firma C',cui:'12345680'},code:201})).client;
 const r=(c,profile)=>({name:c.name,cui:c.cui,profile});
 const batch={confirm:true,rows:[r(a,{legal_form:'pfa',caen:'4932',phone:'+40 700 000 000'}),r(b,{legal_form:'ong',activity:'Asociație'})]};
 await call('/client-profiles/import',{cookie:owner,body:{...batch,rows:[batch.rows[0],r(c,{legal_form:'srl'})]},code:409});assert.deepEqual((await j('/client-profiles',{cookie:owner})).profiles,[]);
 assert.equal((await j('/client-profiles/import',{cookie:owner,body:batch,code:201})).imported,2);
 await call('/client-profiles/import',{cookie:owner,body:batch,code:409});
 const list=(await j('/client-profiles',{cookie:owner})).profiles;assert.equal(list.length,2);assert.equal(list[0].phone,'+40 700 000 000');assert.deepEqual((await j('/client-profiles',{cookie:peer})).profiles,[]);
 assert.doesNotMatch(JSON.stringify(await j('/clients',{cookie:owner})),/700 000 000/);
 await call('/client-profiles/edit',{cookie:peer,body:{confirm:true,client_id:a.id,revision:null,profile:{legal_form:'srl'}},code:404});
 await call('/client-profiles/edit',{cookie:owner,body:{confirm:true,client_id:a.id,revision:'stale',profile:{legal_form:'srl'}},code:409});
 await j('/client-profiles/edit',{cookie:owner,body:{confirm:true,client_id:a.id,revision:list[0].revision,profile:{legal_form:'srl',activity:'Nou'}}});
 assert.equal((await j('/client-profiles',{cookie:owner})).profiles[0].legal_form,'srl');
 await call('/client-profiles',{code:401});
 }finally{await mf.dispose()}
});
test('client workspace flattens every former intermediate topic and preserves direct tool access',async()=>{
 const {canonicalEverydayRoute,clientWorkspaceItems,everydayNav}=await import('../src/everyday-navigation.js');
 for(const route of ['focus-clients','topic-portfolio','topic-documents','topic-communication'])assert.equal(canonicalEverydayRoute(route),'clients');
 for(const preset of ['accountant','law','business']){
  assert.ok(everydayNav(preset).some(([r,,l])=>r==='clients'&&l==='Clienți și documente'));
  assert.deepEqual(clientWorkspaceItems(preset).map(i=>i[0]),['harvest-ai','prospect-intake','document-intake','documents','mail-inbox','archive','hub','private-client-digest']);
 }
 const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
 assert.match(app,/presetMobileNav=\(\)=>\[\['home','home','Acasă'\],\['clients','users','Clienți'\]/);
 assert.match(app,/async function nav\(p,\{client=''\}=\{\}\)\{p=canonicalEverydayRoute\(p\)/);
});
