// A release replaces every hashed file, but an open tab keeps asking for the names it was built with. Before
// publishing, copy the live release's files that the new build no longer has, and keep them for two weeks.
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const DAYS=14,LIMIT=3000,LIST='retained.json';
const HASHED=/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.(?:mjs|js|css|woff2?)(?![A-Za-z0-9])/g,NAME=/^[A-Za-z0-9_][A-Za-z0-9_.-]*-[A-Za-z0-9_-]{8}\.(?:mjs|js|css|woff2?)$/;
const TYPES={js:/javascript/,mjs:/javascript/,css:/^text\/css/,woff:/font/,woff2:/font/};
async function pool(list,run,size=8){const queue=[...list];await Promise.all(Array.from({length:size},async()=>{while(queue.length)await run(queue.shift())}))}
export async function retainAssets({origin,dir='dist/assets',fetcher=fetch,now=Date.now()}){
 const get=path=>fetcher(origin+path,{redirect:'error',signal:AbortSignal.timeout(30000)});
 // Null for a name that is not served; anything else unexpected stops the copy, never the release.
 const asset=async name=>{const r=await get('/assets/'+name);if(r.status===404)return null;if(!r.ok||!TYPES[name.split('.').at(-1)].test(r.headers.get('content-type')||''))throw Error('Răspuns neașteptat pentru '+name+'.');return Buffer.from(await r.arrayBuffer())};
 const page=await get('/');if(!page.ok)throw Error('Versiunea publicată nu răspunde.');
 const live=new Map(),seen=new Set();
 let next=(await page.text()).match(HASHED)||[];
 if(!next.length)throw Error('Versiunea publicată nu indică niciun fișier.');
 while(next.length){
  const batch=[...new Set(next)].filter(n=>NAME.test(n)&&!seen.has(n));next=[];
  await pool(batch,async name=>{seen.add(name);const bytes=await asset(name);if(!bytes)return;live.set(name,bytes);if(!/woff2?$/.test(name))next.push(...(bytes.toString('utf8').match(HASHED)||[]))});
 }
 const listed=await get('/assets/'+LIST),old=listed.ok?await listed.json().catch(()=>[]):[];
 const keep=new Map((Array.isArray(old)?old:[]).filter(x=>NAME.test(x?.name)&&Number.isFinite(x.until)&&x.until>now).map(x=>[x.name,x.until]));
 for(const name of live.keys())keep.set(name,now+DAYS*864e5);
 const rows=[...keep].filter(([name])=>!existsSync(join(dir,name))).sort((a,b)=>b[1]-a[1]).slice(0,LIMIT),kept=[];
 await mkdir(dir,{recursive:true});
 await pool(rows,async([name,until])=>{const bytes=live.get(name)||await asset(name);if(!bytes)return;await writeFile(join(dir,name),bytes);kept.push({name,until})});
 await writeFile(join(dir,LIST),JSON.stringify(kept.sort((a,b)=>a.name<b.name?-1:1)));
 return kept.length;
}
