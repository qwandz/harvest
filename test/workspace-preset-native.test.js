import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {workspacePresetInput,WORKSPACE_PRESETS} from '../src/workspace-preset.js';

test('workspace preset is a strict optional presentation choice',()=>{
 const h={ok:(valid,message)=>{if(!valid)throw Error(message)}};
 assert.equal(workspacePresetInput({},h),'accountant');
 for(const preset of WORKSPACE_PRESETS)assert.equal(workspacePresetInput({workspace_preset:preset},h),preset);
 for(const preset of [null,false,1,'Business','law ','',[],{},'admin'])assert.throws(()=>workspacePresetInput({workspace_preset:preset},h));
});

test('native D1 workspace preset migration, signup defaults, owner CAS, tenant and portal permissions',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'preset-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'synthetic-bootstrap-preset-1234567890'},origin='http://127.0.0.1:8148',password='Synthetic-preset-password-42';
  const migrations=readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort();
  const apply=async name=>db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  for(const name of migrations.filter(n=>n<'0050_workspace_preset.sql'))await apply(name);
  // Simulate a legacy workspace immediately before the additive migration.
  await db.prepare("INSERT INTO workspaces(id,name) VALUES('legacy','Legacy office')").run();
  await apply('0050_workspace_preset.sql');
  const legacy=await db.prepare("SELECT presentation_preset,presentation_revision FROM workspaces WHERE id='legacy'").first();
  assert.deepEqual(legacy,{presentation_preset:'accountant',presentation_revision:''});
  await assert.rejects(db.prepare("UPDATE workspaces SET presentation_preset='admin' WHERE id='legacy'").run(),/CHECK/);
  await db.prepare("DELETE FROM workspaces WHERE id='legacy'").run();
  for(const name of migrations.filter(n=>n>'0050_workspace_preset.sql'))await apply(name);
  let n=0;
  const call=async(path,{method='GET',body,cookie,code=200,requestOrigin=origin}={})=>{
   const headers={Origin:requestOrigin,'CF-Connecting-IP':'192.0.2.'+(++n)};if(cookie)headers.Cookie=cookie;
   if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body);}
   const res=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);
   if(code!==null)assert.equal(res.status,code,path+' '+(res.status===code?'':await res.clone().text()));
   return res;
  };
  const post=(path,body,cookie,code=200)=>call(path,{method:'POST',body,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0];
  const setup={workspace:'Synthetic office',name:'Owner',username:'presetowner',email:'preset-owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password};
  await post('/setup',{...setup,workspace_preset:'admin'},undefined,400);
  assert.equal((await db.prepare('SELECT count(*) n FROM workspaces').first()).n,0);
  const owner=session(await post('/setup',setup));
  const me=async cookie=>(await(await call('/me',{cookie})).json());
  const get=async(cookie,code=200)=>(await(await call('/workspace-preset',{cookie,code})).json());
  let r=await get(owner);assert.deepEqual(r,{preset:'accountant',revision:'',choices:['accountant','law','business']});
  const oldOwner=await me(owner);assert.equal(oldOwner.workspace.preset,'accountant');assert.equal(oldOwner.workspace.preset_revision,'');
  const registration={workspace:'Synthetic practice',name:'Pilot owner',username:'presetpilot',password,password_confirmation:password,pilot_ack:true};
  for(const bad of [null,false,'admin','Law',{}])await post('/register',{...registration,workspace_preset:bad},undefined,400);
  assert.equal((await db.prepare("SELECT count(*) n FROM workspaces WHERE access_mode='pilot'").first()).n,0);
  const peer=session(await post('/register',{...registration,workspace_preset:'law'}));
  const business=session(await post('/register',{...registration,username:'presetbusiness',workspace_preset:'business'}));
  const omitted=session(await post('/register',{...registration,username:'presetdefault'}));
  assert.equal((await get(peer)).preset,'law');assert.equal((await get(business)).preset,'business');assert.equal((await get(omitted)).preset,'accountant');
  assert.equal((await me(peer)).workspace.access_mode,'pilot');
  const a=(await(await post('/clients',{name:'Firm A',cui:'12345678'},owner,201)).json()).client;
  const invite=(await(await post('/invite',{client_id:a.id,email:'preset-client@example.invalid'},owner)).json());
  const client=session(await post('/invite/redeem',{code:new URL(invite.link).hash.split('=')[1],username:'presetclient',name:'Synthetic client',password}));
  const team=(await(await post('/team/invite',{email:'preset-staff@example.invalid',client_ids:[a.id],confirm:true},owner,201)).json());
  const staff=session(await post('/team/redeem',{code:new URL(team.link).hash.split('=')[1],username:'presetstaff',name:'Synthetic staff',password,password_confirmation:password}));
  const oldClient=await me(client),oldStaff=await me(staff);
  assert(!Object.hasOwn(oldClient.workspace,'preset'));assert(!Object.hasOwn(oldStaff.workspace,'preset'));
  const set=(cookie,preset,revision,code=200)=>post('/workspace-preset',{preset,revision,confirm:true},cookie,code);
  await get(client,403);await get(staff,403);await get(undefined,401);
  await set(client,'business','',403);await set(staff,'law','',403);
  await call('/workspace-preset?workspace_id=other',{cookie:owner,code:400});
  await call('/workspace-preset',{method:'POST',cookie:owner,body:{preset:'law',revision:'',confirm:true},requestOrigin:'https://example.invalid',code:403});
  for(const b of [{preset:'law',revision:'',confirm:false},{preset:'admin',revision:'',confirm:true},{preset:'law',revision:0,confirm:true},{preset:'law',revision:'',confirm:true,workspace_id:'other'},{preset:'law',confirm:true}]){
   await post('/workspace-preset',b,owner,400);
  }
  const guardedTables=['users','team_members','team_grants','clients','documents','invoice_tracking','journal_drafts','exports'];
  const snapshot=async()=>Object.fromEntries(await Promise.all(guardedTables.map(async t=>[t,JSON.stringify((await db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()).results)])));
  const before=await snapshot(),pilotUsage=await db.prepare('SELECT action_count FROM pilot_usage WHERE workspace_id=?').bind((await me(peer)).user.workspace_id).first();
  const [one,two]=await Promise.all([set(owner,'law','',null),set(owner,'business','',null)]);
  assert.deepEqual([one.status,two.status].sort(),[200,409]);
  const switched=await(one.status===200?one:two).json();
  assert.notEqual(switched.revision,'');assert.notEqual(switched.preset,'accountant');
  assert.equal((await me(owner)).workspace.preset,switched.preset);
  await set(owner,'accountant','',409);
  const noOp=await(await set(owner,switched.preset,switched.revision)).json();assert.deepEqual(noOp,switched);
  const restored=await(await set(owner,'accountant',switched.revision)).json();assert.equal(restored.preset,'accountant');assert.notEqual(restored.revision,switched.revision);
  const peerChanged=await(await set(peer,'business','')).json();assert.equal(peerChanged.preset,'business');
  assert.equal((await get(owner)).preset,'accountant');assert.equal((await get(omitted)).preset,'accountant');
  assert.deepEqual(await db.prepare('SELECT action_count FROM pilot_usage WHERE workspace_id=?').bind((await me(peer)).user.workspace_id).first(),pilotUsage);
  assert.deepEqual(await snapshot(),before);
  const afterOwner=await me(owner);assert.deepEqual(afterOwner.user,oldOwner.user);assert.equal(afterOwner.workspace.access_mode,oldOwner.workspace.access_mode);
  assert.deepEqual(await me(client),oldClient);assert.deepEqual(await me(staff),oldStaff);
  assert.equal((await(await call('/clients',{cookie:owner})).json()).clients.length,1);
  const audit=(await db.prepare("SELECT action,target,detail FROM audit WHERE action='workspace.preset_changed'").all()).results;
  assert.equal(audit.length,3);assert(audit.every(x=>x.detail===''));assert.equal(audit.filter(x=>x.target===oldOwner.user.workspace_id).length,2);
  await post('/logout',{},owner);await set(owner,'law',restored.revision,401);
 }finally{await mf.dispose()}
});
