import {zipSync,strToU8} from 'fflate';
import {validPeriod} from './workflow.js';

// Exports are intentionally bounded and stored without compression: most original
// PDF, image and ANAF ZIP formats are already compressed. Never return a silently
// truncated or partial accounting archive.
export const MONTH_ARCHIVE_LIMITS=Object.freeze({count:100,bytes:20_000_000,fileBytes:10_000_000});
const suffixes={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','application/xml':'xml','application/zip':'zip','text/csv':'csv'};
const kinds={invoice:'Factură',receipt:'Bon fiscal',z:'Raport Z',bank:'Extras bancar',other:'Alt document'};
const statuses={review:'De verificat',approved:'Aprobat',exported:'Exportat',rejected:'Respins'};
const sources={upload:'Încărcare',anaf:'ANAF'};
const normalizeName=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,90)||'document';
function archivePath(row,index){
 const original=String(row.name||'').split(/[\\/]/).pop()||'document';
 const stem=normalizeName(original.replace(/\.[^.]+$/,''));
 const suffix=Object.hasOwn(suffixes,row.mime)?suffixes[row.mime]:'bin';
 return 'documente/'+String(index+1).padStart(3,'0')+'-'+stem+'.'+suffix;
}
function csvCell(value){
 // Quote every field and neutralize formula prefixes even after whitespace or
 // invisible leading characters. Remove control characters so values cannot
 // introduce extra records or delimiters in spreadsheet previews.
 let s=String(value??'').replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').slice(0,1000);
 if(/^[\s\p{Cf}]*[=+@-]/u.test(s))s="'"+s;
 return '"'+s.replaceAll('"','""')+'"';
}
function manifest(c,period,rows){
 const header=['Client','CUI / CIF','Luna dosarului','ID document','Tip','Stare','Sursă','Nume original','Fișier în arhivă','Data primirii','Data documentului','Număr document','Total extras (neverificat)','Monedă','Dimensiune (octeți)','SHA-256','Integritatea metadatelor'];
 return '\uFEFF'+[header,...rows.map(({row,path,size})=>[c.name,c.cui,period,row.id,kinds[row.kind]||row.kind,statuses[row.status]||row.status,sources[row.source]||row.source,row.name,path,row.created_at,row.document_date,row.number,row.total,row.currency,size,row.sha256,row.invalid_data?'Date indisponibile':'JSON lizibil'])].map(x=>x.map(csvCell).join(';')).join('\r\n')+'\r\n';
}
async function boundedBody(req,max,err){
 if(!req.body||Number(req.headers.get('Content-Length')||0)>max)throw err(400,'Cererea de arhivă este invalidă.');
 const reader=req.body.getReader(),bytes=new Uint8Array(max);let offset=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(value.byteLength>max-offset)throw err(400,'Cererea de arhivă este prea mare.');bytes.set(value,offset);offset+=value.byteLength}}
 catch(e){await reader.cancel().catch(()=>{});throw e}
 finally{reader.releaseLock()}
 return bytes.subarray(0,offset);
}
async function original(env,row,remaining,h){
 // addDoc stores originals under this exact tenant/client/document key. No
 // arbitrary object paths, URLs or report/export keys can enter this route.
 const key=row.workspace_id+'/'+row.client_id+'/'+row.id;
 if(row.object_key!==key)throw h.err(409,'Un document are o referință de stocare invalidă. Arhiva nu a fost creată.');
 const obj=await env.FILES.get(key);
 if(!obj)throw h.err(409,'Un document original lipsește. Arhiva nu a fost creată.');
 if(!Number.isSafeInteger(obj.size)||obj.size<=0||obj.size>MONTH_ARCHIVE_LIMITS.fileBytes||obj.size>remaining){
  await obj.body?.cancel().catch(()=>{});
  throw h.err(413,'Arhiva depășește limita de 20 MB sau include un document mai mare de 10 MB.');
 }
 const reader=obj.body.getReader(),bytes=new Uint8Array(obj.size);let offset=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(value.byteLength>bytes.length-offset)throw h.err(409,'Dimensiunea originalului este inconsistentă. Arhiva nu a fost creată.');bytes.set(value,offset);offset+=value.byteLength}}
 catch(e){await reader.cancel().catch(()=>{});throw e}
 finally{reader.releaseLock()}
 if(offset!==obj.size||await h.sha(bytes)!==row.sha256)throw h.err(409,'Integritatea unui document original nu a putut fi verificată. Arhiva nu a fost creată.');
 return bytes;
}
export async function handleMonthArchive(req,env,u,h){
 if(new URL(req.url).pathname!=='/api/paperwork/archive'||req.method!=='POST')return null;
 h.accountant(u);
 h.ok((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()==='application/json','Cerere JSON necesară.');
 let b;try{b=JSON.parse(new TextDecoder().decode(await boundedBody(req,4096,h.err)));}catch(e){if(e.status)throw e;throw h.err(400,'Cerere JSON invalidă.');}
 h.ok(b&&typeof b.client_id==='string'&&b.client_id.length>0&&b.client_id.length<=200&&validPeriod(b.period)&&b.confirm===true,'Alege clientul și luna, apoi confirmă descărcarea.');
 const c=await h.checkClient(env,u,b.client_id),p=b.period;
 await h.limit(req,env,'monthly-archive|'+u.workspace_id);
 // Match the monthly dossier exactly; an explicit intake month takes priority
 // over OCR date, with the same fallback for historical unassigned documents.
 const rows=await h.all(env,`SELECT d.id,d.workspace_id,d.client_id,d.kind,d.status,d.source,d.name,d.mime,d.object_key,d.sha256,d.created_at,
 substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,1,24) AS document_date,substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.number') END,1,240) AS number,
 substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.total') END,1,40) AS total,substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.currency') END,1,16) AS currency,CASE WHEN json_valid(d.data) THEN json_type(d.data)<>'object' ELSE 1 END AS invalid_data
 FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id
 WHERE d.workspace_id=? AND d.client_id=? AND (d.intake_period=? OR (d.intake_period IS NULL AND substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,1,7)=?))
 ORDER BY COALESCE(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,''),d.created_at,d.id LIMIT ?`,u.workspace_id,c.id,p,p,MONTH_ARCHIVE_LIMITS.count+1);
 if(!rows.length)throw h.err(404,'Nu există documente în dosarul selectat.');
 if(rows.length>MONTH_ARCHIVE_LIMITS.count)throw h.err(413,'Dosarul conține peste 100 de documente. Descarcă originalele individual.');
 const entries=Object.create(null),inventory=[];let total=0;
 for(let i=0;i<rows.length;i++){
  const row=rows[i],path=archivePath(row,i),bytes=await original(env,row,MONTH_ARCHIVE_LIMITS.bytes-total,h);
  entries[path]=bytes;total+=bytes.byteLength;inventory.push({row,path,size:bytes.byteLength});
 }
 entries['manifest.csv']=strToU8(manifest(c,p,inventory));
 const zip=zipSync(entries,{level:0});
 const result=new Response(zip,{headers:{
  'Content-Type':'application/zip',
  'Content-Disposition':'attachment; filename="Dosar-'+normalizeName(c.cui)+'-'+p+'.zip"',
  'Content-Length':String(zip.byteLength),
  'Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':'sandbox',
 }});
 // Record archive generation before releasing any data. No status transitions,
 // permanent exported objects, or external accounting-system transfers.
 await h.audit(env,u,'paperwork.archive.download',c.id,p+' · '+rows.length+' documente · '+total+' octeți').run();
 return result;
}
