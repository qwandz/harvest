import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, generateKeyPairSync } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { retainAssets } from './retain-assets.mjs';
const DB_NAME='harvest-db', BUCKET='harvest-documents',COPY_BUCKET='harvest-documents-copy', WORKER='harvest';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const EU={'cf-r2-jurisdiction':'eu'};
export async function resolveAccountId({accountId,token,fetcher=fetch}){
 if(accountId){if(!/^[a-f0-9]{32}$/i.test(accountId))throw Error('CLOUDFLARE_ACCOUNT_ID nu este valid.');return accountId;}
 if(!token)throw Error('Adăugați CLOUDFLARE_API_TOKEN în GitHub Secrets.');
 const r=await fetcher('https://api.cloudflare.com/client/v4/accounts?per_page=50&page=1',{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)});
 let j;try{j=await r.json()}catch{throw Error('Nu am putut determina contul Cloudflare. Adăugați CLOUDFLARE_ACCOUNT_ID.');}
 if(!r.ok||j.success!==true||!Array.isArray(j.result)||j.result.length!==1||Number(j.result_info?.total_count??j.result.length)!==1||!/^[a-f0-9]{32}$/i.test(j.result[0]?.id??''))throw Error('Nu există un singur cont Cloudflare verificabil. Adăugați CLOUDFLARE_ACCOUNT_ID în GitHub Secrets; nu alegem automat dintre mai multe conturi.');
 return j.result[0].id;
}
export async function cloudflareAPI({accountId,token,fetcher=fetch}){
 if(!/^[a-f0-9]{32}$/i.test(accountId??'')||!token)throw Error('Configurați CLOUDFLARE_ACCOUNT_ID și CLOUDFLARE_API_TOKEN în GitHub Secrets.');
 return async function call(path,{method='GET',body,headers={},allow404=false}={}){
  const r=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+accountId+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(30000)});
  if(allow404&&r.status===404)return null;
  let j;try{j=await r.json()}catch{throw Error('Răspuns Cloudflare invalid pentru resursa solicitată (HTTP '+r.status+').')}
  if(!r.ok||j.success!==true){const codes=(j.errors??[]).map(e=>Number(e.code)).filter(Number.isFinite).join(', ');throw Error('Cloudflare a refuzat operațiunea (HTTP '+r.status+(codes?', cod '+codes:'')+'). Verificați permisiunile și activarea R2; nu se activează facturarea automat.')}
  return j.result;
 };
}
export async function provision(call,config){
 // API query filters results by requested name, then exact-match the response.
 let list=await call('/d1/database?name='+DB_NAME+'&per_page=100');
 if(!Array.isArray(list))throw Error('Lista D1 nu poate fi verificată.');
 let matches=list.filter(d=>d.name===DB_NAME);
 if(matches.length>1)throw Error('Mai multe baze D1 cu același nume. Oprire.');
 let db=matches[0];
 if(!db)db=await call('/d1/database',{method:'POST',body:{name:DB_NAME,jurisdiction:'eu'}});
 if(db.name!==DB_NAME||db.jurisdiction!=='eu'||!UUID.test(db.uuid??''))throw Error('D1 nu are jurisdicție UE confirmată. Nu se reutilizează și nu se modifică baza existentă.');
 // The documents and their second copy follow the same rules: EU, Standard, never public.
 for(const name of [BUCKET,COPY_BUCKET]){
 let bucket=await call('/r2/buckets/'+name,{headers:EU,allow404:true});
 if(!bucket)bucket=await call('/r2/buckets',{method:'POST',headers:EU,body:{name,storageClass:'Standard'}});
 if(bucket.name!==name||bucket.jurisdiction!=='eu'||bucket.storage_class!=='Standard')throw Error('Bucket R2 UE Standard nu este confirmat. Oprire.');
 // Do not disable unrelated routes automatically; refuse any bucket with public access.
 const managed=await call('/r2/buckets/'+name+'/domains/managed',{headers:EU});
 const custom=await call('/r2/buckets/'+name+'/domains/custom',{headers:EU});
 const domains=Array.isArray(custom)?custom:custom?.domains;
 if(managed?.enabled!==false||!Array.isArray(domains)||domains.length!==0)throw Error('Bucket-ul R2 nu este confirmat privat. Verificați setările fără a șterge date.');
 }
 // A same-name Worker may belong to another application. Only update a matching Harvest Worker.
 const existing=await call('/workers/scripts/'+WORKER+'/settings',{allow404:true});
 if(existing){const bindings=existing.bindings??[];const d=bindings.find(b=>b.name==='DB'&&b.type==='d1');const f=bindings.find(b=>b.name==='FILES'&&b.type==='r2_bucket');if((d?.id??d?.database_id)!==db.uuid||f?.bucket_name!==BUCKET)throw Error('Există un Worker harvest cu alte resurse. Nu va fi suprascris.')}
 const sub=await call('/workers/subdomain',{allow404:true});
 if(!sub?.subdomain||!/^[a-z0-9-]+$/.test(sub.subdomain))throw Error('Configurați mai întâi subdomeniul gratuit workers.dev din Cloudflare.');
 const out=structuredClone(config);out.d1_databases[0].database_id=db.uuid;out.workers_dev=true;out.preview_urls=false;out.keep_vars=true;out.vars={...out.vars,...(/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA??'')?{HARVEST_REVISION:process.env.GITHUB_SHA}:{}),...(/^\d+$/.test(process.env.GITHUB_RUN_ID??'')?{HARVEST_TEST_RUN:process.env.GITHUB_RUN_ID}:{})};
 return {config:out,url:'https://'+WORKER+'.'+sub.subdomain+'.workers.dev',existing:!!existing};
}
// The secrets-list API can briefly lag a successful deployment. Retry read-only
// metadata checks; never replace a binding that existed before deployment.
export async function verifySecretContinuity(call,before,{attempts=6,wait=()=>new Promise(r=>setTimeout(r,3000))}={}){
 for(let i=0;i<attempts;i++){
  const after=await call('/workers/scripts/'+WORKER+'/secrets');
  if(!Array.isArray(after))throw Error('Secretele Worker nu pot fi verificate după publicare.');
  const names=new Set(after.map(s=>s.name));
  if(before.every(s=>names.has(s.name)))return names;
  if(i+1<attempts)await wait();
 }
 throw Error('Un secret existent lipsește după publicare. Nu se generează înlocuitori.');
}
const wrangler=(args,input)=>{const {HARVEST_BOOTSTRAP_SECRET:_unused,...childEnv}=process.env;const r=spawnSync('node',['node_modules/wrangler/bin/wrangler.js',...args],{stdio:input===undefined?'inherit':['pipe','inherit','inherit'],input,env:{...childEnv,WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('Wrangler a eșuat la operațiunea '+args[0]+'.');};
async function readSetup(url){for(let i=0;i<10;i++){try{const r=await fetch(url+'/api/setup',{signal:AbortSignal.timeout(10000)});if(r.ok){const j=await r.json();if(typeof j.needsSetup==='boolean')return j}}catch{}await new Promise(r=>setTimeout(r,3000))}throw Error('Verificarea configurării a eșuat.')}
async function verify(url){for(let i=0;i<8;i++){try{const h=await fetch(url+'/api/health',{signal:AbortSignal.timeout(10000)});const s=await fetch(url+'/api/setup',{signal:AbortSignal.timeout(10000)});if(h.ok&&s.ok&&(await h.json()).status==='ok'){let state=await s.json();if(state.needsSetup===false||state.configured===true)return state;}}catch{}await new Promise(r=>setTimeout(r,3000))}throw Error('Worker-ul a fost publicat, dar verificarea de configurare nu a reușit. Verificați URL-ul din Cloudflare.');}
async function main(){
 const {CLOUDFLARE_API_TOKEN:token,HARVEST_BOOTSTRAP_SECRET:bootstrap}=process.env;
 if(typeof bootstrap!=='string'||bootstrap.length<32||bootstrap.length>128||bootstrap.includes('\n'))throw Error('Adăugați HARVEST_BOOTSTRAP_SECRET (32–128 caractere aleatorii) în GitHub Secrets înainte de lansare.');
 const accountId=await resolveAccountId({accountId:process.env.CLOUDFLARE_ACCOUNT_ID,token});process.env.CLOUDFLARE_ACCOUNT_ID=accountId;const call=await cloudflareAPI({accountId,token});
 const config=JSON.parse(readFileSync('wrangler.jsonc','utf8')), p=await provision(call,config);
 writeFileSync('.harvest-deploy.json',JSON.stringify(p.config,null,2),{mode:0o600});
 const args=['--config','.harvest-deploy.json'];
 // Migration applies only to the previously checked EU database. No delete or replace operations.
 wrangler(['d1','migrations','apply','DB','--remote',...args]);
 // Existing secret bindings must survive updates. Explicitly capture the list before deploy.
 const before=p.existing?await call('/workers/scripts/'+WORKER+'/secrets'):[];
 if(!Array.isArray(before))throw Error('Secretele Worker nu pot fi verificate.');
 // Tabs opened before this release still ask for the files of the live one. Keep them for a while.
 let kept='';
 if(p.existing)try{kept=(await retainAssets({origin:p.url}))+' fișiere din versiunile anterioare rămân disponibile.'}catch(e){kept='Atenție: fișierele versiunii anterioare nu au fost păstrate; paginile deja deschise cer reîncărcare. '+e.message}
 if(kept)console.log(kept);
 // Upload build. Account-level billing is never enabled by this script.
 wrangler(['deploy',...args]);
 const names=await verifySecretContinuity(call,before);
 const newSecrets={};
 if(!names.has('TOKEN_ENCRYPTION_KEY'))newSecrets.TOKEN_ENCRYPTION_KEY=randomBytes(48).toString('base64url');
 // Generate the relay signing key in the secret-bearing deployment runner.
 // Never print or commit the private key. The public key can be fetched by Sorted.
 if(!names.has('HARVEST_RELAY_PRIVATE_KEY')&&!names.has('HARVEST_RELAY_PUBLIC_KEY')){
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  newSecrets.HARVEST_RELAY_PRIVATE_KEY=privateKey.export({format:'der',type:'pkcs8'}).toString('base64');
  newSecrets.HARVEST_RELAY_PUBLIC_KEY=publicKey.export({format:'der',type:'spki'}).toString('base64');
 } else if(!names.has('HARVEST_RELAY_PRIVATE_KEY')||!names.has('HARVEST_RELAY_PUBLIC_KEY'))throw Error('Perechea de semnare Harvest este incompletă. Nu se rotește automat.');
 // Do not re-add a removed bootstrap secret on an already configured instance.
 const setup=await readSetup(p.url);
 if(setup.needsSetup===true&&!names.has('BOOTSTRAP_SECRET'))newSecrets.BOOTSTRAP_SECRET=bootstrap;
 if(Object.keys(newSecrets).length)wrangler(['secret','bulk',...args],JSON.stringify(newSecrets));
 const state=await verify(p.url);
 const msg='Harvest este disponibil la '+p.url+'\n'+(state.needsSetup?'Configurați primul cont de contabil folosind cheia inițială.':'Contul inițial este deja configurat.');
 console.log(msg);if(process.env.GITHUB_STEP_SUMMARY)writeFileSync(process.env.GITHUB_STEP_SUMMARY,'## 🌾 Harvest publicat\n\n'+msg+(kept?'\n\n'+kept:'')+'\n\nMediu pilot: folosiți doar date sintetice sau anonimizate.\n',{flag:'a'});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1});
