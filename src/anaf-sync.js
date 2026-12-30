// ANAF lists are refreshed before every manual batch. Never accept download
// identifiers from the browser unless they also appear in the authorized list.
export async function syncInvoices({messages,existing,previous={},retry,download}){
 const queue=new Map(),failed=new Set(previous.failed||[]),done=new Set(previous.done||[]);
 const selected=retry?new Set(retry):null;
 const directions={received:0,sent:0};
 const breakdown=Object.fromEntries(['received','sent'].map(k=>[k,{total:0,skipped:0,imported:0,errors:0,remaining:0}]));
 let invalid=0,duplicates=0;
 for(const x of messages){
  const type=String(x?.tip||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if(!['FACTURA PRIMITA','FACTURA TRIMISA'].includes(type))continue;
  const id=String(x.id??x.id_descarcare??'');
  if(!/^\d{1,40}$/.test(id)){invalid++;continue}
  if(queue.has(id)){duplicates++;continue}
  const direction=type==='FACTURA PRIMITA'?'received':'sent';
  directions[direction]++;breakdown[direction].total++;
  queue.set(id,{x,direction});
 }
 const result={total:queue.size,directions,breakdown,duplicates,invalid,done:[],failed:[],remaining:0,existing:0,attempted:0,imported:0,limit:20};
 for(const [id,{x:item,direction}] of queue){
  const line=breakdown[direction];
  if(existing.has(id)){result.existing++;line.skipped++;continue}
  if(done.has(id)){result.done.push(id);line.skipped++;continue}
  const error=failed.has(id);
  if(result.attempted===20||(selected?(!error||!selected.has(id)):error)){
   if(error){result.failed.push(id);line.errors++}else{result.remaining++;line.remaining++}
   continue;
  }
  result.attempted++;
  try{
   const saved=await download(id,item,direction);
   if(saved.duplicate){result.done.push(id);line.skipped++}else{result.imported++;line.imported++}
  }catch(e){
   if(e.anafAuthReason||e.accessChanged||[401,403].includes(e.httpStatus||e.status))throw e;line.errors++;
   result.failed.push(id);
  }
 }
 result.complete=!result.failed.length&&!result.remaining&&!invalid;
 return result;
}
export function reportView({done,failed,...r}){
 return {...r,skipped:r.existing+done.length,failures:failed.length,errors:failed.slice(0,100)};
}

// The requested window is rolling. A successful response covers the returned list only.
export function windowReview(previous,days,now){
 const last=Date.parse(previous?.lastComplete),start=Date.parse(now)-days*86400000;
 return Number.isFinite(last)&&last<start?{from:new Date(last).toISOString(),to:new Date(start).toISOString()}:null;
}
