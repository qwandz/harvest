import {AGING_LIMIT,agingToday,summarizeAging} from './partner-aging.js';
export async function handlePartnerAging(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/partner-aging')return null;
 h.accountant(u);if(req.method!=='GET')return h.json({error:'Metodă neacceptată.'},405);
 const client=url.searchParams.get('client');h.ok(typeof client==='string'&&/^[a-f0-9-]{1,80}$/.test(client),'Alege o firmă.');
 const c=await h.checkClient(env,u,client);await h.limit(req,env,'partner-aging-'+u.workspace_id);
 const today=agingToday();
 // A single SQL statement reads all evidence from one snapshot. Never sum
 // manual and bank sources. Legacy links have no reliable amount snapshot.
 const rows=await h.all(env,`SELECT d.id,d.name,d.status,d.data,t.direction,t.basis,t.amount_cents,t.currency,t.due_date,t.source_hash,t.revision,
 COALESCE((SELECT SUM(p.amount_cents) FROM invoice_tracking_payments p WHERE p.workspace_id=d.workspace_id AND p.client_id=d.client_id AND p.document_id=d.id),0) AS paid_cents,
 EXISTS(SELECT 1 FROM invoice_tracking_payments p WHERE p.workspace_id=d.workspace_id AND p.client_id=d.client_id AND p.document_id=d.id AND (p.currency<>t.currency OR p.paid_on>? OR date(p.paid_on,'+0 days') IS NOT p.paid_on)) AS payment_bad,
 (SELECT count(*) FROM bank_links l WHERE l.document_id=d.id) AS legacy_count,
 COALESCE(a.alloc_count,0) AS alloc_count,a.bank_cents,a.bank_invoice_cents,a.bank_basis,a.bank_direction,a.bank_hash,a.bank_bad
 FROM documents d LEFT JOIN invoice_tracking t ON t.workspace_id=d.workspace_id AND t.client_id=d.client_id AND t.document_id=d.id
 LEFT JOIN (SELECT a.document_id,a.workspace_id,a.client_id,count(*) AS alloc_count,sum(a.amount_cents) AS bank_cents,min(a.invoice_cents) AS bank_invoice_cents,min(a.basis) AS bank_basis,min(a.direction) AS bank_direction,min(a.source_hash) AS bank_hash,
 (min(a.invoice_cents)<>max(a.invoice_cents) OR min(a.basis)<>max(a.basis) OR min(a.direction)<>max(a.direction) OR min(a.source_hash)<>max(a.source_hash) OR max(CASE WHEN d.bank_revision<>a.source_revision OR s.id IS NULL OR NOT json_valid(s.rows) THEN 1 WHEN json_extract(s.rows,'$['||a.row_index||'].cents') IS NOT a.row_cents OR typeof(json_extract(s.rows,'$['||a.row_index||'].date'))<>'text' OR json_extract(s.rows,'$['||a.row_index||'].date') NOT GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' OR json_extract(s.rows,'$['||a.row_index||'].date')>? OR date(json_extract(s.rows,'$['||a.row_index||'].date'),'+0 days') IS NOT json_extract(s.rows,'$['||a.row_index||'].date') THEN 1 ELSE 0 END)=1) AS bank_bad
 FROM bank_allocations a JOIN documents d ON d.id=a.document_id AND d.workspace_id=a.workspace_id AND d.client_id=a.client_id
 LEFT JOIN bank_statements s ON s.id=a.statement_id AND s.workspace_id=a.workspace_id AND s.client_id=a.client_id WHERE a.workspace_id=? AND a.client_id=? GROUP BY a.document_id,a.workspace_id,a.client_id) a
 ON a.document_id=d.id AND a.workspace_id=d.workspace_id AND a.client_id=d.client_id
 WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND (d.status IN ('approved','exported') OR t.document_id IS NOT NULL OR a.alloc_count>0) ORDER BY d.id LIMIT ${AGING_LIMIT+1}`,today,today,u.workspace_id,c.id,u.workspace_id,c.id);
 const meta={client:{id:c.id,name:c.name},today,source_limit:AGING_LIMIT};
 if(rows.length>AGING_LIMIT)return h.json({...meta,over_limit:true,groups:[],excluded:[],totals:[]});
 let summary;try{summary=await summarizeAging(rows,c.cui,today)}catch(e){throw h.err(400,'Datele nu permit o situație exactă. Verifică identificatorul firmei și documentele.');}
 return h.json({...meta,over_limit:false,...summary});
}
