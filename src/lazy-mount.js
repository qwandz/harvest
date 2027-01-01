// Loads a screen's code when it is first opened. Mounts keep their contract:
// they return a cleanup function, which also cancels a load still in progress.
// Once loaded, a screen mounts at once: a refresh must not blank it to „Se deschide…”.
// Styles stay in the main bundle because their order is part of the design.
export function lazyMount(load,name){
 let ready=null;
 return (el,options)=>{
  if(!el)return ()=>{};
  let alive=true,clean=null;
  const failed=()=>{
   if(!alive||!el.isConnected)return;
   const text=document.createElement('p'),retry=document.createElement('button');text.className='error';text.setAttribute('role','alert');text.textContent='Ecranul nu s-a putut încărca. Verifică internetul; dacă aplicația tocmai a fost actualizată, reîncarcă pagina.';
   retry.type='button';retry.className='btn secondary';retry.textContent='Reîncarcă pagina';retry.onclick=()=>location.reload();el.replaceChildren(text,retry);
  };
  const start=()=>{
   if(ready&&el.isConnected){try{el.replaceChildren();clean=ready[name](el,options)}catch{failed()}return}
   const note=document.createElement('p');note.className='module-loading';note.setAttribute('role','status');note.textContent='Se deschide…';el.replaceChildren(note);
   load().then(module=>{ready=module;if(!alive||!el.isConnected)return;note.remove();clean=module[name](el,options)}).catch(failed);
  };
  start();
  return ()=>{alive=false;clean?.()};
 };
}
