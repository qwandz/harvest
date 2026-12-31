// Presentation only. Monthly values are from the scoped checklist response,
// never inferred from a truncated list or an unsuccessful request.
export function clientPortalMetrics(packet){
 const integer=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 const total=integer(packet?.total),received=integer(packet?.received),verified=integer(packet?.verified),correction=integer(packet?.correction),unavailable=integer(packet?.unavailable);
 return {total,received,verified,attention:correction===null||unavailable===null?null:correction+unavailable};
}
/** What the accountant asked for, by name, so the client knows before opening anything. */
export function clientRequestNames(requests){
 const open=(Array.isArray(requests)?requests:[]).filter(r=>['waiting','correction','unavailable'].includes(r.state)).map(r=>String(r.title||'').trim()).filter(Boolean);
 return open.length?open.slice(0,2).join(', ')+(open.length>2?' și încă '+(open.length-2):''):'';
}
export function clientRequestAttention(counts){
 const keys=['waiting','correction','unavailable'];
 return keys.every(k=>Number.isSafeInteger(counts?.[k])&&counts[k]>=0)?keys.reduce((s,k)=>s+counts[k],0):null;
}
// Changing the type for the batch fills the unassigned/default rows. A
// document whose type was manually changed retains its individual type.
export function updateClientBatchKind(rows,previous,next){
 for(const row of rows)if(!row.kind||row.kind===previous&&!row.kindExplicit)row.kind=next;
}
export function preferredName(value){
 if(typeof value!=='string'||value.length>60||/[\p{C}<>]/u.test(value))return null;
 const name=value.trim().replace(/ +/g,' ');
 return !name||/^[\p{L}][\p{L}\p{M} ’'.-]*$/u.test(name)?name:null;
}
export function greeting(preference){
 const name=preferredName(preference);
 return name?'Bună, '+name+'!':'Bună!';
}
export function uploadSummary({sent,duplicates,total,month}){
 return sent+' din '+total+' documente primite pentru '+month+'.'+(duplicates?' Deja în dosar: '+duplicates+'.':'')+
  (total>sent+duplicates?' Reîncearcă '+(total-sent-duplicates)+'.':'');
}

// Only metadata for the current form. Never persist file names or previews.
export function batchReceipt(rows,pending,monthName,esc){
 const groups=[rows.filter(x=>!x.duplicate),rows.filter(x=>x.duplicate)];
 const months=new Set([...rows,...pending].map(x=>x.period));
 const month=months.size===1?monthName([...months][0]):'lunile selectate';
 const summary=uploadSummary({sent:groups[0].length,duplicates:groups[1].length,total:rows.length+pending.length,month});
 const list=(items,label)=>items.length?'<details><summary>'+label+' · '+items.length+'</summary><ul>'+
  items.map(x=>'<li>'+esc(x.name)+' · '+esc(monthName(x.period))+(x.manual?' · Citire manuală':'')+(x.unlinked?' · Asociere la solicitare neconfirmată':'')+(x.error?' · '+esc(x.error):'')+'</li>').join('')+'</ul></details>':'';
 const html='<section class="client-compact-card" style="overflow-wrap:anywhere"><h3>Rezultatul trimiterii</h3><p role="status">'+esc(summary)+'</p>'+
 (rows.length?'<p class="mini">Primirea nu confirmă verificarea de către contabil.</p>':'')+
 list(groups[0],'Primite')+list(groups[1],'Deja în dosar')+list(pending,'Netrimise la ultima încercare')+'</section>';
 return {summary,html};
}
