import {counterpartyRange,summarizeCounterparties,COUNTERPARTY_LIMIT} from './counterparty-register.js';
import {validPeriod} from './workflow.js';
export const REPORT_CURRENCIES=['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN'];
export const REPORT_LIMIT=COUNTERPARTY_LIMIT;
export const REPORT_REASONS={number:'Număr de factură lipsă',duplicate:'Identitate de factură repetată — verifică originalele',special:'Tip special / notă de credit — verificare separată'};
const validDate="typeof(issue_date)='text' AND issue_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(issue_date,'+0 days')=issue_date";
const read=(path,as)=>"CASE WHEN json_valid(data) THEN json_extract(data,'"+path+"') END AS "+as;
const txt=x=>typeof x==='string'?x.trim():'';
function duplicateIdentity(row){
 const number=txt(row.number).normalize('NFKC').toUpperCase(),raw=txt(row.seller_cui).toUpperCase().replace(/\s+/g,''),country=txt(row.seller_country).toUpperCase();
 if(!number||!raw)return null;
 const local=raw.replace(/^RO/,'').replace(/^0+/,'');
 const seller=(!country||country==='RO')&&/^\d{2,10}$/.test(local)?'RO:'+local:(country||'?')+':'+raw;
 return JSON.stringify([seller,number,row.issue_date]);
}
export function managementSummary(rows,clientCui,currency){
 if(!REPORT_CURRENCIES.includes(currency)||rows.length>REPORT_LIMIT)throw Error('Date neeligibile pentru raport.');
 const group=summarizeCounterparties(rows,clientCui),duplicates=new Map(),byId=new Map(rows.map(r=>[r.id,r]));
 for(const row of rows){const key=duplicateIdentity(row);if(key)duplicates.set(key,(duplicates.get(key)||0)+1)}
 const excluded=group.excluded.map(r=>({...r,scope:'identity'})),documents=[],otherCurrencies={},daily=new Map(),totals={customer:{cents:0,count:0},supplier:{cents:0,count:0}};
 for(const g of group.groups)for(const d of g.documents){
  const r=byId.get(d.id),key=duplicateIdentity(r);
  // Legacy UBL stores the special-type warning; explicit type codes and
  // credit markers also block totals. We never net credits against gross.
  const special=!!r.special_type||(r.credit_note!=null&&![0,'0',false,'false',''].includes(r.credit_note))||(r.invoice_type!=null&&txt(String(r.invoice_type))!==''&&String(r.invoice_type).trim()!=='380');
  const issue=!txt(r.number)?'number':duplicates.get(key)>1?'duplicate':special?'special':d.amount_issue;
  if(issue){excluded.push({...d,role:g.role,scope:['number','duplicate','special'].includes(issue)?'source':'amount',reason:issue});continue}
  if(d.currency!==currency){otherCurrencies[d.currency]=(otherCurrencies[d.currency]||0)+1;continue}
  const t=totals[g.role];t.cents+=d.cents;t.count++;
  if(!Number.isSafeInteger(t.cents))throw Error('Total prea mare pentru calcul exact.');
  const day=daily.get(d.date)||{date:d.date,customer_cents:0,supplier_cents:0,customer_count:0,supplier_count:0};
  day[g.role+'_cents']+=d.cents;day[g.role+'_count']++;daily.set(d.date,day);
  documents.push({...d,role:g.role,party:txt(g.role==='customer'?r.buyer_name:r.seller_name).slice(0,240)});
 }
 documents.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));excluded.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 return {totals,days:[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date)),documents,excluded,other_currencies:otherCurrencies,other_currency_count:Object.values(otherCurrencies).reduce((a,b)=>a+b,0)};
}
export async function handleManagementReport(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/management-report')return null;
 h.accountant(u);if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,client=q.get('client'),period=q.get('period'),currency=q.get('currency'),range=counterpartyRange(q.get('from'),q.get('to'));
 h.ok([...q.keys()].every(k=>['client','period','currency','from','to'].includes(k)&&q.getAll(k).length===1)&&typeof client==='string'&&/^[a-f0-9-]{1,80}$/.test(client)&&validPeriod(period)&&REPORT_CURRENCIES.includes(currency)&&range&&range.from.startsWith(period+'-')&&range.to.startsWith(period+'-'),'Selectează o firmă, o lună, un interval din acea lună și o monedă.');
 const c=await h.checkClient(env,u,client);await h.limit(req,env,'management-report-'+u.workspace_id);
 const cols=['id','name','status','issue_date',read('$.number','number'),read('$.seller.name','seller_name'),read('$.seller.cui','seller_cui'),read('$.seller.country','seller_country'),read('$.buyer.name','buyer_name'),read('$.buyer.cui','buyer_cui'),read('$.buyer.country','buyer_country'),"CASE WHEN json_valid(data) THEN CASE WHEN json_type(data,'$.total') IN ('integer','real','text') THEN json_extract(data,'$.total') END END AS total",read('$.currency','currency'),read('$.creditNote','credit_note'),read('$.invoiceTypeCode','invoice_type'),"CASE WHEN json_valid(data) THEN instr(coalesce(json_extract(data,'$.flags'),''),'Tip factură special')>0 ELSE 0 END AS special_type"].join(',');
 // Independent date semantics, one snapshot. Lifecycle counts only explicit
 // dossier assignment; invoice totals use issue date regardless of dossier.
 const rows=await h.all(env,`WITH scoped AS (SELECT id,name,status,kind,intake_period,data,CASE WHEN json_valid(data) THEN json_extract(data,'$.date') END AS issue_date FROM documents WHERE workspace_id=? AND client_id=?),
 lifecycle AS (SELECT kind,status,count(*) AS n FROM scoped WHERE intake_period=? GROUP BY kind,status),
 life AS (SELECT coalesce(json_group_array(json_object('kind',kind,'status',status,'count',n)),'[]') AS lifecycle FROM lifecycle),
 unassigned AS (SELECT count(*) AS unassigned FROM scoped WHERE intake_period IS NULL OR NOT (intake_period GLOB '20[0-9][0-9]-[0-9][0-9]' AND substr(intake_period,6,2) BETWEEN '01' AND '12')),
 eligible AS (SELECT * FROM scoped WHERE kind='invoice' AND status IN ('approved','exported')),
 matched AS (SELECT * FROM eligible WHERE ${validDate} AND issue_date BETWEEN ? AND ?),
 counts AS (SELECT (SELECT count(*) FROM matched) AS matched,(SELECT count(*) FROM eligible WHERE coalesce((${validDate}),0)=0) AS invalid_dates),
 visible AS (SELECT ${cols} FROM matched WHERE (SELECT matched FROM counts)<=? ORDER BY issue_date,id LIMIT ?)
 SELECT visible.*,counts.*,life.*,unassigned.* FROM counts CROSS JOIN life CROSS JOIN unassigned LEFT JOIN visible ON 1=1 ORDER BY visible.issue_date,visible.id`,u.workspace_id,c.id,period,range.from,range.to,REPORT_LIMIT,REPORT_LIMIT);
 const {matched,invalid_dates,lifecycle,unassigned}=rows[0],life=JSON.parse(lifecycle),meta={client:{id:c.id,name:c.name,cui:c.cui},period,range,currency,matched,invalid_dates,unassigned,lifecycle:life,lifecycle_total:life.reduce((n,r)=>n+r.count,0),source_limit:REPORT_LIMIT};
 if(matched>REPORT_LIMIT)return h.json({...meta,over_limit:true,totals:null,days:[],documents:[],excluded:[],other_currencies:{},other_currency_count:null});
 const input=rows.filter(r=>r.id!=null).map(({matched,invalid_dates,lifecycle,unassigned,...r})=>r);
 if(input.length!==matched)throw h.err(409,'Documentele s-au modificat. Reîncarcă raportul.');
 let summary;try{summary=managementSummary(input,c.cui,currency)}catch(e){throw h.err(400,e.message)}
 return h.json({...meta,over_limit:false,...summary});
}
