// Bound bytes actually received, not only an optional Content-Length header.
// Read after authorization/rate checks. Buffers grow geometrically, not one
// retained JS object per incoming chunk, then decode/parse the bounded bytes.
export const REQUEST_LIMITS=Object.freeze({auth:16_384,json:64_000,documentEdit:1_250_000,documentUpload:10_500_000,rawText:100_000,file:10_000_000});
export async function readBoundedBytes(input,limit,err){
 const claimed=input.headers.get('Content-Length');
 if(claimed!==null&&(!/^\d+$/.test(claimed)||Number(claimed)>limit))throw err(413,'Cererea sau fișierul este prea mare.');
 const reader=input.body?.getReader();if(!reader)throw err(400,'Cerere fără conținut.');
 let bytes=new Uint8Array(Math.min(limit,65_536)),size=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   if(!(value instanceof Uint8Array))throw err(400,'Flux de date invalid.');
   if(value.byteLength>limit-size){try{await reader.cancel()}catch{}throw err(413,'Cererea sau fișierul este prea mare.')}
   if(size+value.length>bytes.length){const next=new Uint8Array(Math.min(limit,Math.max(size+value.length,bytes.length*2)));next.set(bytes.subarray(0,size));bytes=next;}
   bytes.set(value,size);size+=value.length;
  }
 }catch(e){if(e.status)throw e;throw err(400,'Flux de date invalid.')}finally{reader.releaseLock()}
 return bytes.subarray(0,size);
}
export async function readBoundedJSON(req,err,limit=REQUEST_LIMITS.json){
 if((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw err(415,'Cerere JSON necesară.');
 const bytes=await readBoundedBytes(req,limit,err);
 let parsed;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw err(400,'Cerere JSON invalidă.')}
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw err(400,'Cerere invalidă.');
 return parsed;
}
export async function readDocumentUpload(req,err){
 const contentType=req.headers.get('Content-Type')||'';
 if(!/^multipart\/form-data(?:;|$)/i.test(contentType)||contentType.length>512)throw err(415,'Formular multipart necesar.');
 const bytes=await readBoundedBytes(req,REQUEST_LIMITS.documentUpload,err);
 let form;try{form=await new Response(bytes,{headers:{'Content-Type':contentType}}).formData()}catch{throw err(400,'Formular invalid.')}
 const allowed=new Set(['file','client_id','kind','period','task_id','raw_text']),seen=new Set();
 for(const [name,value] of form.entries()){
  if(!allowed.has(name)||seen.has(name))throw err(400,'Câmp multipart necunoscut sau repetat.');
  seen.add(name);
  if(name==='file'){
   if(!(value instanceof File)||value.size<1)throw err(400,'Fișier necesar.');
   if(value.size>REQUEST_LIMITS.file)throw err(413,'Fișierul trebuie să aibă maximum 10 MB.');
  }else{
   if(typeof value!=='string')throw err(400,'Câmp multipart invalid.');
   if(name==='raw_text'&&value.length>REQUEST_LIMITS.rawText)throw err(413,'Textul extras depășește 100.000 de caractere.');
   if(name!=='raw_text'&&value.length>160)throw err(400,'Câmp multipart prea lung.');
  }
 }
 if(!seen.has('file')||!seen.has('kind'))throw err(400,'Fișierul și tipul sunt obligatorii.');
 return form;
}
