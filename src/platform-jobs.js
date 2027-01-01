import {platformRules} from './fiscal-rules.js';
// Two bounded daily jobs over public sources. No cabinet or client data is sent.
import {releases} from './anaf-releases.js';
import {getFiscalNews} from './public-intelligence.js';
import {readBoundedBytes} from './request-limits.js';
import {refreshValidators} from './validator-versions.js';
import {refreshEuCalls} from './eu-calls.js';
import {refreshNational} from './national-calls.js';
import {scanAllFirms} from './funding-match.js';
const DAY=20*3600,HEADERS={'User-Agent':'HarvestConta/1.0'};
export const JOB_LABELS=Object.freeze({news:'Noutăți fiscale',forms:'Versiuni formulare ANAF','eu-calls':'Apeluri europene pentru firme','ro-calls-1':'Apeluri naționale, partea 1','ro-calls-2':'Apeluri naționale, partea 2','ro-calls-3':'Apeluri naționale, partea 3','funding-match':'Potrivirea firmelor cu finanțările'});
const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
/** Links to form packages on one ANAF page, in a stable order. Layout and text changes are ignored. */
export function pageArtifacts(html){
 return [...new Set(Array.from(String(html).matchAll(/href\s*=\s*["']?([^"'\s>]+\.(?:pdf|zip|xsd|xml))(?=["'\s>])/gi),m=>m[1].split('/').pop()))].sort();
}
export function watchTargets(catalog=releases){
 const byUrl=new Map();
 for(const r of catalog){if(r.withdrawn)continue;byUrl.set(r.page,{url:r.page,code:r.code,label:'Pagina '+r.code,page:true});for(const l of r.links)byUrl.set(l.href,{url:l.href,code:r.code,label:l.label+' · '+l.href.split('/').pop()})}
 return [...byUrl.values()];
}
async function observe(t,fetcher){
 const r=await fetcher(t.url,{method:t.page?'GET':'HEAD',headers:HEADERS,redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!t.page){
  if(r.status===404||r.status===410)return 'absent';
  if(!r.ok)throw Error('unavailable');
  const mark=[r.headers.get('content-length'),r.headers.get('last-modified')||r.headers.get('etag')];if(!mark.some(Boolean))throw Error('no validators');return mark.join('|');
 }
 if(!r.ok)throw Error('unavailable');
 const names=pageArtifacts(new TextDecoder().decode(await readBoundedBytes(r,2_000_000,(_,m)=>Error(m))));
 if(!names.length)throw Error('format');return hex(new TextEncoder().encode(names.join('\n')));
}
async function checkForms(env,h,fetcher){
 const targets=watchTargets(),statements=[];let failed=0;
 for(let i=0;i<targets.length;i+=6){
  const seen=await Promise.allSettled(targets.slice(i,i+6).map(t=>observe(t,fetcher)));
  seen.forEach((x,j)=>{const t=targets[i+j];if(x.status!=='fulfilled'){failed++;return}
   // The first observation is the reference; every later difference waits for a person.
   statements.push(h.sql(env,`INSERT INTO anaf_form_watch(url,code,label,reviewed,observed) VALUES(?,?,?,?,?) ON CONFLICT(url) DO UPDATE SET observed=excluded.observed,checked_at=CURRENT_TIMESTAMP,
    changed_at=CASE WHEN excluded.observed=anaf_form_watch.reviewed THEN NULL ELSE COALESCE(anaf_form_watch.changed_at,CURRENT_TIMESTAMP) END`,t.url,t.code,t.label,x.value,x.value))});
 }
 if(statements.length)await env.DB.batch(statements);
 try{await refreshValidators(env,h,fetcher)}catch{failed++}
 return {total:targets.length+1,failed};
}
async function checkNews(env,h,fetcher){const r=await getFiscalNews(env.DB,{fetcher,now:h.now()});return {total:r.sources.length,failed:r.sources.filter(s=>s.status!=='ok').length}}
const part=n=>(env,h,fetcher)=>refreshNational(env,h,fetcher,n);
/** Starts at most one due job. Claiming the row first prevents a second run the same day. */
export async function runPlatformJobs(env,h,{fetcher=fetch}={}){
 const now=h.now(),job=await h.first(env,"UPDATE platform_jobs SET started_at=?,outcome='running' WHERE name=(SELECT name FROM platform_jobs WHERE enabled=1 AND started_at<=? ORDER BY name='funding-match',started_at,name LIMIT 1) AND started_at<=? RETURNING name",now,now-DAY,now-DAY);
 if(!job)return null;
 let r=null;try{r=await {news:checkNews,forms:checkForms,'eu-calls':refreshEuCalls,'ro-calls-1':part(1),'ro-calls-2':part(2),'ro-calls-3':part(3),'funding-match':scanAllFirms}[job.name](env,h,fetcher)}catch{}
 const outcome=!r||r.failed===r.total?'failed':r.failed?'partial':'ok';
 await h.run(env,'UPDATE platform_jobs SET finished_at=?,success_at=CASE WHEN ? THEN ? ELSE success_at END,outcome=?,requests=?,detail=? WHERE name=? AND started_at=?',h.now(),outcome==='failed'?0:1,h.now(),outcome,r?.total??0,r?(r.total-r.failed)+' din '+r.total+(job.name==='funding-match'?' firme analizate':' surse citite'):'Rularea nu s-a încheiat',job.name,now);
 return {name:job.name,outcome};
}
export const changedForms=(env,h)=>h.all(env,'SELECT url,code,label,changed_at,observed FROM anaf_form_watch WHERE changed_at IS NOT NULL ORDER BY code,label');
export async function formStatus(env,h){
 const job=await h.first(env,"SELECT enabled,success_at FROM platform_jobs WHERE name='forms'");
 return {enabled:job?.enabled===1,checkedAt:job?.success_at??null,changed:(await changedForms(env,h)).map(({observed,...x})=>x)};
}
export async function handlePlatformJobs(req,env,u,h){
 const p=new URL(req.url).pathname;
 if(p==='/api/platform/jobs'&&req.method==='GET')return h.json({jobs:await h.all(env,'SELECT * FROM platform_jobs ORDER BY name'),changed:await changedForms(env,h),rules:await platformRules(env,h)});
 return null;
}
export async function changePlatformJobs(p,b,env,u,h){
 if(p==='/api/platform/jobs'){
  h.ok(Object.hasOwn(JOB_LABELS,b.name)&&typeof b.enabled==='boolean','Rulare invalidă.');
  await env.DB.batch([h.sql(env,'UPDATE platform_jobs SET enabled=? WHERE name=?',b.enabled?1:0,b.name),h.audit(env,u,'platform.job_changed',b.name,b.enabled?'on':'off')]);return h.json({ok:true});
 }
 if(p==='/api/platform/form-reviewed'){
  const r=await h.first(env,'UPDATE anaf_form_watch SET reviewed=observed,changed_at=NULL WHERE url=? AND observed=? AND changed_at IS NOT NULL RETURNING url',String(b.url??''),String(b.observed??''));
  if(!r)throw h.err(409,'Fișierul s-a modificat din nou sau a fost deja revizuit. Reîncarcă.');
  await h.audit(env,u,'platform.form_reviewed',r.url).run();return h.json({ok:true});
 }
 return null;
}
