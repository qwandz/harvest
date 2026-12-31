import {readBoundedJSON} from './request-limits.js';
import {documentData} from './document-integrity.js';
import {batchInvoice,compareBatch,parseTable,validColumns} from './saga-compare.js';
export async function handleSagaCompare(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/saga-compare')return null;h.accountant(u);
 const load=async id=>{
  const e=typeof id==='string'&&id.length<=80?await h.first(env,'SELECT e.id,e.document_ids,e.created_at,c.name firm,c.cui FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id WHERE e.id=? AND e.workspace_id=?',id,u.workspace_id):null;if(!e)throw h.err(404,'Lotul nu mai este disponibil.');
  const docs=await h.all(env,"SELECT d.id,d.kind,d.data FROM documents d WHERE d.workspace_id=? AND d.id IN (SELECT value FROM json_each(?)) ORDER BY d.id",u.workspace_id,e.document_ids),read=docs.map(d=>({...d,data:documentData(d.data)}));
  if(read.length!==JSON.parse(e.document_ids).length||read.some(d=>!d.data))throw h.err(409,'Un document al lotului nu mai poate fi citit. Verifică lotul în istoric.');
  h.ok(read.every(d=>d.kind==='invoice'),'Compararea automată este pentru loturile de facturi. Bonurile se verifică din „Consemnează rezultatul importului”.');
  return {e,invoices:read.map(d=>batchInvoice(d,e.cui))};
 };
 if(req.method==='GET'){
  const {e,invoices}=await load(url.searchParams.get('export')),reports=await h.all(env,'SELECT s.id,s.edition,s.place,s.differences,s.created_at,x.name author FROM saga_comparisons s JOIN users x ON x.id=s.created_by WHERE s.workspace_id=? AND s.export_id=? ORDER BY s.created_at DESC,s.rowid DESC LIMIT 20',u.workspace_id,e.id);
  return h.json({firm:e.firm,created_at:e.created_at,invoices,reports});
 }
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,1048576);h.ok(b.confirm===true&&['C','PS','WEB'].includes(b.edition)&&['test','real'].includes(b.place)&&typeof b.table==='string','Alege ediția SAGA și firma în care ai importat, apoi confirmă.');
 const {e,invoices}=await load(b.export_id);let rows;try{rows=parseTable(b.table)}catch(x){throw h.err(400,x.message)}
 h.ok(validColumns(b.columns,Math.max(...rows.map(r=>r.length))),'Alege coloanele pentru numărul facturii și total. O coloană se folosește o singură dată.');
 const report=compareBatch(invoices,rows,b.columns),differences=report.invoices-report.matched;
 await env.DB.batch([h.sql(env,'INSERT INTO saga_comparisons(id,workspace_id,export_id,edition,place,differences,report,created_by) VALUES(?,?,?,?,?,?,?,?)',h.uuid(),u.workspace_id,e.id,b.edition,b.place,differences,JSON.stringify(report),u.id),h.audit(env,u,'saga.compared',e.id,differences+' diferențe din '+report.invoices)]);
 return h.json({report,differences},201);
}
