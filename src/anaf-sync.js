// ANAF lists are refreshed before every manual batch. Never accept download
// identifiers from the browser unless they also appear in the authorized list.
export async function syncInvoices({messages,existing,previous={},retry,download}){
 const queue=new Map(),failed=new Set(previous.failed||[]),done=new Set(previous.done||[]);
 const selected=retry?new Set(retry):null;
 const directions={received:0,sent:0};
 let invalid=0,duplicates=0;
 for(const x of messages){
  const type=String(x?.tip||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if(!['FACTURA PRIMITA','FACTURA TRIMISA'].includes(type))continue;
  const id=String(x.id??x.id_descarcare??'');
  if(!/^\d{1,40}$/.test(id)){invalid++;continue}
  if(queue.has(id)){duplicates++;continue}
  directions[type==='FACTURA PRIMITA'?'received':'sent']++;
  queue.set(id,x);
 }
 const result={total:queue.size,directions,duplicates,invalid,done:[],failed:[],remaining:0,existing:0,attempted:0,imported:0,limit:20};
 for(const [id,item] of queue){
  if(existing.has(id)){result.existing++;continue}
  if(done.has(id)){result.done.push(id);continue}
  const error=failed.has(id);
  if(result.attempted===20||(selected?(!error||!selected.has(id)):error)){
   if(error)result.failed.push(id);else result.remaining++;
   continue;
  }
  result.attempted++;
  try{
   const saved=await download(id,item);
   if(saved.duplicate)result.done.push(id);else result.imported++;
  }catch(e){
   if([401,403].includes(e.httpStatus||e.status))throw e;
   result.failed.push(id);
  }
 }
 result.complete=!result.failed.length&&!result.remaining&&!invalid;
 return result;
}
export function reportView({done,failed,...r}){
 return {...r,skipped:r.existing+done.length,failures:failed.length,errors:failed.slice(0,100)};
}
