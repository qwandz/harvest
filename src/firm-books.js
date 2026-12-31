import {liveOwner} from './close-studio.js';
import {readBoundedJSON} from './request-limits.js';
import {validPeriod} from './workflow.js';
export const BOOK_SYSTEMS={saga_c:'SAGA C',saga_web:'SAGA WEB',ciel:'CIEL',winmentor:'WinMENTOR',other:'Alt program'};
const LIMIT=500,uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const digits=v=>String(v??'').toUpperCase().replace(/\s/g,'').replace(/^RO/,'').replace(/^0+/,'');
const parse=t=>{try{return JSON.parse(t)}catch{return null}},cents=n=>typeof n==='number'&&Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*100))?Math.round(n*100):null;
/** The decision in force for a month: the last one saved among those that already started. */
export const booksFor=(history,period)=>history.filter(r=>r.since<=period).sort((a,b)=>b.since.localeCompare(a.since)||b.version-a.version)[0]||null;
/** Every cost once. A draft made from a document is listed under it and never added. */
export function monthCosts(documents,drafts,clientCui){
 const items=[],out=[],shown=new Set();
 for(const d of documents){
  const x=parse(d.data);if(!x)continue;
  if(d.kind==='invoice'&&digits(x.buyer?.cui)!==digits(clientCui))continue;
  const base={id:d.id,name:x.number||d.name,party:x.seller?.name||'',date:x.date};
  // Storno and special invoices need a person: they are named, never guessed.
  const special=d.kind==='invoice'&&(x.creditNote||x.invoiceTypeCode&&String(x.invoiceTypeCode)!=='380'||String(x.flags||'').includes('Tip factură special'));
  const net=cents(x.net),total=cents(x.total),value=net??total;
  if(x.currency!=='RON'||special||value===null||value<0){out.push({...base,reason:x.currency!=='RON'?'currency':special?'special':'amount'});shown.add(d.id);continue}
  shown.add(d.id);items.push({...base,source:'document',amount:value,with_vat:net===null,drafts:[]});
 }
 const byId=new Map(items.map(i=>[i.id,i]));
 for(const j of drafts){
  const lines=parse(j.lines),doc=j.source_document_id||j.legacy_source_document_id;if(!Array.isArray(lines))continue;
  const amount=lines.filter(l=>/^6/.test(String(l.code))).reduce((n,l)=>n+(l.side==='debit'?l.amount:-l.amount),0);
  if(doc&&byId.has(doc)){byId.get(doc).drafts.push({id:j.id,date:j.entry_date,amount});continue}
  if(doc){if(amount)out.push({id:j.id,name:j.description,party:'',date:j.entry_date,reason:shown.has(doc)?'draft_excluded':'draft_elsewhere'});continue}
  if(amount)items.push({id:j.id,name:j.description,party:'',date:j.entry_date,source:'draft',amount,with_vat:false,drafts:[]});
 }
 items.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 return {items,excluded:out,total:items.reduce((n,i)=>n+i.amount,0)};
}
export async function handleFirmBooks(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/firm-books')return null;await liveOwner(req,env,u,h);
 const read=async(client,period)=>{
  const c=await h.checkClient(env,u,client),s=[u.workspace_id,client];
  const history=await h.all(env,'SELECT version,system,label,since,created_at FROM firm_books WHERE workspace_id=? AND client_id=? ORDER BY version DESC',...s);
  const documents=await h.all(env,"SELECT id,name,kind,data FROM documents WHERE workspace_id=? AND client_id=? AND kind IN ('invoice','receipt') AND status IN ('approved','exported') AND CASE WHEN json_valid(data) THEN substr(json_extract(data,'$.date'),1,7) END=? ORDER BY id LIMIT "+(LIMIT+1),...s,period);
  const drafts=await h.all(env,'SELECT id,entry_date,description,lines,source_document_id,legacy_source_document_id FROM journal_drafts_source_view WHERE workspace_id=? AND client_id=? AND archived_at IS NULL AND substr(entry_date,1,7)=? ORDER BY id LIMIT 60',...s,period);
  const imports=await h.all(env,"SELECT source,period_from,period_to,state,created_at FROM historical_ledger WHERE workspace_id=? AND client_id=? AND state<>'rejected' AND substr(period_from,1,7)<=? AND substr(period_to,1,7)>=? ORDER BY created_at DESC LIMIT 20",...s,period,period);
  const taken=await h.first(env,"SELECT source,period FROM takeovers WHERE workspace_id=? AND client_id=? AND state='approved'",...s),over=documents.length>LIMIT;
  return {client,period,version:history[0]?.version||0,current:booksFor(history,period),history,imports,taken:taken||null,over_limit:over,...(over?{items:[],excluded:[],total:null}:monthCosts(documents,drafts,c.cui))};
 };
 if(req.method==='GET'){const c=url.searchParams.get('client'),p=url.searchParams.get('period');h.ok(uuid(c)&&validPeriod(p),'Alege firma și luna.');return h.json(await read(c,p))}
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'firm-books-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,2000),label=typeof b?.label==='string'?b.label.trim():'';
 h.ok(uuid(b?.client)&&validPeriod(b.period)&&validPeriod(b.since)&&Object.hasOwn(BOOK_SYSTEMS,b.system)&&Number.isInteger(b.version)&&b.confirm===true,'Alege programul și luna de început.');
 h.ok(label.length<=60&&(b.system!=='other'||label.length>=2),'Scrie numele programului.');await h.checkClient(env,u,b.client);
 try{await env.DB.batch([h.sql(env,'INSERT INTO firm_books(workspace_id,client_id,version,system,label,since,actor) VALUES(?,?,?,?,?,?,?)',u.workspace_id,b.client,b.version+1,b.system,b.system==='other'?label:'',b.since,u.id),h.audit(env,u,'firm_books.saved',b.client,b.system+' · '+b.since)])}
 catch(e){if(/firm_books_guard|UNIQUE constraint|CHECK constraint/.test(String(e.message)))throw h.err(409,'Alegerea s-a schimbat între timp. Reîncarcă.');throw e}
 return h.json(await read(b.client,b.period),201);
}
