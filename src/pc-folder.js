// A folder on the accountant's own computer, chosen once in Chrome or Edge. The browser keeps the permission; Harvest's server never sees the folder.
const open=()=>new Promise((ok,no)=>{const r=indexedDB.open('harvest-folder',1);r.onupgradeneeded=()=>r.result.createObjectStore('folders');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
async function store(mode,fn){const db=await open();try{return await new Promise((ok,no)=>{const t=db.transaction('folders',mode),r=fn(t.objectStore('folders'));t.oncomplete=()=>ok(r.result);t.onerror=t.onabort=()=>no(t.error)})}finally{db.close()}}
export const folderSupported=()=>typeof window!=='undefined'&&'showDirectoryPicker'in window&&'indexedDB'in window;
export const savedFolder=owner=>store('readonly',s=>s.get(owner)).catch(()=>null);
export async function chooseFolder(owner){const h=await window.showDirectoryPicker({id:'harvest-saga',mode:'readwrite'});await store('readwrite',s=>s.put(h,owner));return h}
/** Must start from a click: the browser may ask again after a restart. */
export async function allowFolder(h){const o={mode:'readwrite'};return !h.queryPermission||await h.queryPermission(o)==='granted'||await h.requestPermission(o)==='granted'}
export const safeName=s=>String(s??'').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,80).replace(/[. ]+$/,'')||'fisier';
/** Writes one file into the firm's own subfolder and reads it back. An existing file is never replaced. */
export async function putFile(h,firm,name,blob){
 const dir=await h.getDirectoryHandle(safeName(firm.cui+' '+firm.name),{create:true}),dot=safeName(name).lastIndexOf('.'),full=safeName(name),stem=dot>0?full.slice(0,dot):full,ext=dot>0?full.slice(dot):'';
 for(let i=0;i<50;i++){
  const n=stem+(i?' ('+(i+1)+')':'')+ext;let taken=true;try{await dir.getFileHandle(n)}catch(e){if(e.name!=='NotFoundError')throw e;taken=false}if(taken)continue;
  const file=await dir.getFileHandle(n,{create:true}),w=await file.createWritable();try{await w.write(blob);await w.close()}catch(e){await w.abort?.().catch(()=>{});await dir.removeEntry(n).catch(()=>{});throw e}
  const back=new Uint8Array(await (await file.getFile()).arrayBuffer()),sent=new Uint8Array(await blob.arrayBuffer());if(back.length!==sent.length||back.some((b,k)=>b!==sent[k]))throw Error('Fișierul nu a fost scris complet.');
  return dir.name+'/'+n;
 }
 throw Error('Prea multe fișiere cu același nume.');
}
