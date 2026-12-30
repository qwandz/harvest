import {controlDocumentPeriod} from './control-centre.js';
import {receiptCollisionSQL} from './saga-receipt.js';
import {documentData} from './document-integrity.js';
import {validPeriod} from './workflow.js';

export function selectionMap(items){
 if(!Array.isArray(items)||!items.length||items.length>100)return null;
 const map=new Map();
 for(const x of items){
  if(typeof x?.id!=='string'||!x.id||x.id.length>80||map.has(x.id)||typeof x.version!=='string'||!/^[a-f0-9]{64}$/.test(x.version))return null;
  map.set(x.id,x.version);
 }
 return map;
}
export function invoiceQuery(workspace,client,period,ids=null,page=0,end=period){
 if(!validPeriod(period)||!validPeriod(end)||end<period||!Number.isSafeInteger(page)||page<0||page>100000)throw Error('Alege luna și pagina lotului.');
 return [`SELECT d.id,d.data,d.name,d.updated_at,d.intake_period,
  ${controlDocumentPeriod('d')} AS work_period,
  ${receiptCollisionSQL('d',{exportedReceiptsOnly:true})} AS receipt_collision,
  EXISTS(SELECT 1 FROM journal_drafts_source_view j WHERE j.workspace_id=d.workspace_id AND j.client_id=d.client_id
  AND j.archived_at IS NULL AND (j.source_document_id=d.id OR j.legacy_source_document_id=d.id)) AS draft
  FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status='approved'
  AND (${controlDocumentPeriod('d')}) BETWEEN ? AND ? ${ids?'AND d.id IN (SELECT value FROM json_each(?))':''}
  ORDER BY d.created_at,d.id LIMIT 101 OFFSET ?`,workspace,client,period,end,...(ids?[JSON.stringify(ids)]:[]),page*100];
}
export async function invoicePreview(rows,company,period,{sha,validateInvoice,cui}){
 return Promise.all(rows.map(async row=>{
  const d=documentData(row.data);
  const version=await sha(JSON.stringify([company.id,company.cui,period,row.id,row.updated_at,row.intake_period,row.data]));
  let issue='';
  try{
   if(!d)issue='Date indisponibile';
   else if(row.draft)issue='Ciornă contabilă activă';
   else if(row.receipt_collision)issue='Bon deja exportat';
   else issue=validateInvoice(d,company)[0]||'';
  }catch{issue='Date de verificat'}
  const partner=cui(d?.seller?.cui)===cui(company.cui)?d?.buyer:d?.seller;
  const action=!issue?'':row.draft?'Verifică sursa în jurnal înainte de un export separat.':row.receipt_collision?'Compară factura cu bonul din istoricul SAGA.':d?.currency&&d.currency!=='RON'?'Procesează separat factura în valută.':'Verifică originalul în Documente.';
  return {id:row.id,period:row.work_period,version,issue,action,number:String(d?.number||row.name),partner:String(partner?.name||'—'),
   date:d?.date,net:d?.net,vat:d?.vat,total:d?.total,currency:d?.currency};
 }));
}
