import {validateGrantPackPreview,buildGrantPack} from './grant-pack-report.js';
const BASE='/grant-studio';
const checkedPreview=p=>validateGrantPackPreview(p);
export async function loadGrantPackPreview(api,{client,review,revision}){
 const q=new URLSearchParams({client,review,revision});
 return checkedPreview(await api(BASE+'/pack-preview?'+q));
}
export function equalGrantPackPreview(a,b){
 // Both are server-generated deterministic projections of the same immutable revision.
 return JSON.stringify(checkedPreview(a))===JSON.stringify(checkedPreview(b));
}
async function boundedBytes(response,expected,signal){
 if(!response.ok){let msg;try{msg=(await response.json()).error}catch{}throw Error(msg||'Originalul nu a putut fi verificat.');}
 const length=response.headers.get('content-length');
 if(length!==null&&Number(length)!==expected)throw Error('Dimensiunea originalului s-a modificat.');
 if(!response.body?.getReader)throw Error('Browserul nu poate verifica originalul.');
 const reader=response.body.getReader(),out=new Uint8Array(expected);let used=0;
 try{
  while(true){
   if(signal?.aborted)throw Error('Descărcare anulată.');
   const {done,value}=await reader.read();if(done)break;
   if(!(value instanceof Uint8Array)||used+value.length>expected)throw Error('Originalul depășește dimensiunea confirmată.');
   out.set(value,used);used+=value.length;
  }
  if(used!==expected)throw Error('Original incomplet.');
  return out;
 }catch(e){try{await reader.cancel()}catch{}throw e;}finally{reader.releaseLock();}
}
export async function prepareGrantPack({api,scope,preview,confirm,fetcher=fetch,signal,onProgress=()=>{}}){
 if(confirm!==true)throw Error('Confirmă explicit conținutul pachetului privat.');
 const p=checkedPreview(preview);if(p.revision!==scope.revision||p.firm.id!==scope.client||p.manifest.review.id!==scope.review)throw Error('Previzualizarea nu corespunde reviziei.');
 if(signal?.aborted)throw Error('Descărcare anulată.');
 const first=await loadGrantPackPreview(api,scope);
 if(!equalGrantPackPreview(p,first))throw Error('Datele pachetului s-au modificat. Reîncarcă previzualizarea.');
 const originals=new Map();
 for(const [i,f] of p.files.entries()){
  if(signal?.aborted)throw Error('Descărcare anulată.');
  onProgress(i,p.files.length);
  const response=await fetcher('/api/grant-studio/pack-file',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},signal,
   body:JSON.stringify({...scope,document_id:f.document_id,etag:f.etag,size:f.size,confirm:true})});
  originals.set(f.document_id,await boundedBytes(response,f.size,signal));
 }
 const final=await loadGrantPackPreview(api,scope);
 if(!equalGrantPackPreview(p,final))throw Error('Sursele s-au modificat în timpul verificării. Pachetul nu a fost creat.');
 if(signal?.aborted)throw Error('Descărcare anulată.');
 onProgress(p.files.length,p.files.length);
 const zip=await buildGrantPack(p,originals);
 // No partial archive is returned, and no download is started by this helper.
 if(signal?.aborted)throw Error('Descărcare anulată.');
 return zip;
}
