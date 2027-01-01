import {OcrLoadError} from './ocr-load.js';
// One background reader per signed-in cabinet tab. Recognition stays local;
// only the bounded text suggestion is persisted in the existing private API.
export function startOcrPrequeue({post,fetchOriginal,makeReader,live,canStart=()=>true,schedule=setTimeout,cancel=clearTimeout,interval=15000}){
 let stopped=false,timer=null,reader=null,claiming=null,job=null,current=null;
 const active=()=>!stopped&&live();
 const closeReader=async()=>{const r=reader;reader=null;try{await r?.close()}catch{}};
 const later=ms=>{if(active()){timer=schedule(()=>{timer=null;void tick()},ms)}};
 async function work(next){
  let state='unreadable',text,file,missing=false;
  try{file=await fetchOriginal(next);reader??=await makeReader()}catch(e){state='retry';missing=e instanceof OcrLoadError}
  if(!active())return;
  try{
   if(state!=='retry'){const read=await reader.read(file,()=>{},{kind:next.kind,enhanced:true});
   if(typeof read==='string'&&read.trim()&&read.length<=100000){state='ready';text=read}}
  }catch(e){await closeReader();/* Explicit unreadable result prevents an endless retry loop. A reader that could not load has not seen the photo. */if(e instanceof OcrLoadError){state='retry';missing=true}}
  if(!active())return;
  try{await post('/accountant/ocr-previews/result',{document_id:next.id,lease:next.lease,state,...(state==='ready'?{text}:{})})}catch{/* Lease expiry allows a future authenticated worker to retry. */}
  // Do not use up the attempts of every waiting document: this tab reads again after it is reloaded.
  if(missing){stopped=true;await closeReader()}
 }
 async function tick(){
  if(!active()){await closeReader();return}
  if(!canStart()){await closeReader();later(interval);return}
  let next=null;try{claiming=post('/accountant/ocr-previews/claim',{});next=(await claiming)?.job}catch{}finally{claiming=null}
  if(!active()){await closeReader();return}
  if(!next||typeof next.id!=='string'||typeof next.lease!=='string'||!['receipt','invoice','z'].includes(next.kind)||typeof next.name!=='string'){await closeReader();later(interval);return}
  job=next;current=work(next);try{await current}finally{job=null;current=null;if(active())later(500);else await closeReader()}
 }
 later(1000);
 return {
  async waitFor(id){if(claiming)try{await claiming}catch{};if(job?.id===id&&current)await current;},
  stop(){stopped=true;if(timer!==null)cancel(timer);timer=null;if(!current&&!claiming)void closeReader()},
 };
}
