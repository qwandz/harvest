import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';

export async function invoiceOrigins(req,env,u,{accountant,checkDoc,first,err,json,sha,decodeInvoiceZip}){
 const match=new URL(req.url).pathname.match(/^\/api\/invoice-origins\/([a-f0-9-]+)(\/xml)?$/);
 if(!match)return null;
 accountant(u);
 if(req.method!=='GET')throw err(405,'Metodă nepermisă.');
 const d=await checkDoc(env,u,match[1]);
 if(d.kind!=='invoice')throw err(404,'Factura nu este disponibilă.');
 const origin=await first(env,`SELECT o.document_id,o.direction,o.download_id,o.upload_id,o.xml_sha256,p.mail_id
  FROM anaf_invoice_origins o LEFT JOIN invoice_origin_pairs p ON p.document_id=o.document_id
  WHERE o.workspace_id=? AND o.client_id=? AND (o.document_id=? OR p.mail_id=?) ORDER BY o.document_id LIMIT 1`,
  u.workspace_id,d.client_id,d.id,d.id);
 if(!match[2]){
  if(!origin)return json({origin:d.source==='anaf'&&d.anaf_id?{document_id:d.id,download_id:d.anaf_id}:null});
  const {xml_sha256,...publicFields}=origin;
  return json({origin:publicFields});
 }
 const key=canonicalRecoveryObjectKey('document',d);
 if(d.source!=='anaf'||!d.anaf_id||d.mime!=='application/zip'||!key||d.object_key!==key)throw err(404,'Original ANAF indisponibil.');
 const file=await env.FILES.get(key);
 if(!file||file.size>10000000)throw err(409,'Originalul ANAF nu poate fi verificat.');
 const zip=new Uint8Array(await file.arrayBuffer());
 if(zip.length>10000000||await sha(zip)!==d.sha256)throw err(409,'Verifică integritatea arhivei originale.');
 let member;
 try{member=await decodeInvoiceZip(zip,true)}catch{throw err(409,'Arhiva nu conține un XML de factură verificabil.')}
 if(origin&&await sha(member.bytes)!==origin.xml_sha256)throw err(409,'XML diferit de cel înregistrat la preluare.');
 return new Response(member.bytes,{headers:{'Content-Type':'application/xml','Content-Disposition':'attachment; filename="factura.xml"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
