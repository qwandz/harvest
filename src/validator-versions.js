// ANAF's own update catalogue names the current validator of every form.
import {readBoundedBytes} from './request-limits.js';
export const VALIDATOR_CATALOG='https://static.anaf.ro/static/10/Anaf/update5/versiuni.xml';
const CODE=/^(?:D\d{3}[A-Z]?|S\d{4})$/;
export function readCatalog(xml){
 const out=new Map();for(const m of String(xml).replace(/<!--[\s\S]*?-->/g,'').matchAll(/<([A-Z]\w{3,6})>\s*<versiuneJ>\s*(J\d{1,3}(?:\.\d{1,3}){1,3})\s*<\/versiuneJ>/g))if(CODE.test(m[1]))out.set(m[1],m[2]);
 if(out.size<20)throw Error('format');return out;
}
export async function refreshValidators(env,h,fetcher){
 const r=await fetcher(VALIDATOR_CATALOG,{headers:{'User-Agent':'HarvestConta/1.0'},redirect:'error',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('unavailable');
 const found=readCatalog(new TextDecoder('iso-8859-1').decode(await readBoundedBytes(r,1_000_000,(_,m)=>Error(m))));
 await env.DB.batch([...found].map(([c,v])=>h.sql(env,`INSERT INTO anaf_validators(code,version) VALUES(?,?) ON CONFLICT(code) DO UPDATE SET
  previous=CASE WHEN version<>excluded.version THEN version ELSE previous END,changed_at=CASE WHEN version<>excluded.version THEN CURRENT_TIMESTAMP ELSE changed_at END,version=excluded.version,checked_at=CURRENT_TIMESTAMP`,c,v)));
}
export const currentValidators=async(env,h)=>Object.fromEntries((await h.all(env,'SELECT code,version FROM anaf_validators')).map(r=>[r.code,r.version]));
/** True only when both versions can be read and they differ. */
export function outdated(used,current){const n=v=>/\d+(?:\.\d+)+/.exec(String(v??''))?.[0],a=n(used),b=n(current);return !!a&&!!b&&a!==b}
