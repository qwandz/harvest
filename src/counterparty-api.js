import {counterpartyRange,COUNTERPARTY_LIMIT,summarizeCounterparties} from './counterparty-register.js';
const eligible="WITH eligible AS (SELECT d.id,d.name,d.status,d.data,CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END AS issue_date FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status IN ('approved','exported')) ";
const validDate="typeof(issue_date)='text' AND issue_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(issue_date,'+0 days')=issue_date";
const read=(path,as)=>"CASE WHEN json_valid(data) THEN json_extract(data,'"+path+"') END AS "+as;
export async function handleCounterparty(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/counterparties')return null;
 h.accountant(u);if(req.method!=='GET')return h.json({error:'Metodă neacceptată.'},405);
 const q=url.searchParams,client=q.get('client'),range=counterpartyRange(q.get('from'),q.get('to'));
 h.ok(typeof client==='string'&&/^[a-f0-9-]{1,80}$/.test(client)&&range,'Alege o firmă și un interval calendaristic de maximum 31 de zile.');
 const c=await h.checkClient(env,u,client),args=[u.workspace_id,c.id];await h.limit(req,env,'counterparty-register-'+u.workspace_id);
 const counts=await h.first(env,eligible+"SELECT coalesce(sum(CASE WHEN "+validDate+" AND issue_date BETWEEN ? AND ? THEN 1 ELSE 0 END),0) AS matched,coalesce(sum(CASE WHEN coalesce(("+validDate+"),0)=0 THEN 1 ELSE 0 END),0) AS invalid_dates FROM eligible",...args,range.from,range.to);
 const meta={client:{id:c.id,name:c.name,cui:c.cui},range,matched:Number(counts.matched),invalid_dates:Number(counts.invalid_dates),source_limit:COUNTERPARTY_LIMIT};
 // Do not calculate or present misleading partial aggregates. Narrow the
 // date range before producing a register larger than the source limit.
 if(meta.matched>COUNTERPARTY_LIMIT)return h.json({...meta,over_limit:true,groups:[],excluded:[],totals:[]});
 const cols=['id','name','status','issue_date',read('$.number','number'),read('$.seller.name','seller_name'),read('$.seller.cui','seller_cui'),read('$.seller.country','seller_country'),read('$.buyer.name','buyer_name'),read('$.buyer.cui','buyer_cui'),read('$.buyer.country','buyer_country'),read('$.total','total'),read('$.currency','currency'),read('$.creditNote','credit_note'),read('$.invoiceTypeCode','invoice_type')].join(',');
 const rows=await h.all(env,eligible+"SELECT "+cols+" FROM eligible WHERE "+validDate+" AND issue_date BETWEEN ? AND ? ORDER BY issue_date DESC,id DESC LIMIT ?",...args,range.from,range.to,COUNTERPARTY_LIMIT+1);
 if(rows.length!==meta.matched)throw h.err(409,'Documentele s-au modificat. Reîncarcă registrul.');
 let summary;try{summary=summarizeCounterparties(rows,c.cui)}catch(e){throw h.err(400,e.message)}
 return h.json({...meta,over_limit:false,...summary});
}
