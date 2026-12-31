// One open camera for a pile of papers: tap, next paper, tap. Photos stay on the device until the batch is sent.
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
export const liveCamera=()=>typeof navigator!=='undefined'&&!!navigator.mediaDevices?.getUserMedia&&typeof HTMLDialogElement!=='undefined';
export const photoName=(date,n)=>'poza-'+date.toISOString().slice(0,19).replace(/[-:]/g,'').replace('T','-')+'-'+String(n).padStart(2,'0')+'.jpg';
export const countText=n=>n===1?'1 act fotografiat':n+(n===0||n%100>0&&n%100<20?' acte fotografiate':' de acte fotografiate');
/** onPhoto returns false when the batch is full. onNative opens the phone's own camera instead. */
export async function openCamera({title,kinds,kind,room,live=()=>true,onPhoto,onUndo,onNative}){
 const box=make('dialog',undefined,'cam'),video=make('video'),head=make('header'),count=make('strong'),note=make('p',undefined,'cam-note'),tabs=make('div',undefined,'cam-kinds'),bar=make('footer'),undo=make('button','Șterge ultima'),shoot=make('button',undefined,'cam-shoot'),done=make('button','Gata','cam-done'),light=make('button','Lumină'),phone=make('button','Folosește camera telefonului'),last=make('img');
 box.setAttribute('aria-label','Fotografiază actele');count.setAttribute('aria-live','polite');note.setAttribute('role','status');video.muted=true;video.autoplay=true;video.playsInline=true;last.alt='Ultima poză';last.hidden=true;shoot.setAttribute('aria-label','Fotografiază actul');shoot.disabled=true;light.hidden=true;
 for(const b of [undo,shoot,done,light,phone])b.type='button';
 const info=make('div');info.append(make('span',title),count);head.append(info,last,light);bar.append(undo,shoot,done);box.append(head,video,note,tabs,phone,bar);
 let stream=null,taken=0,busy=false,closed=false,lit=false,url='';
 const say=()=>{count.textContent=countText(taken);undo.disabled=!taken||busy;shoot.disabled=busy||!stream||taken>=room;if(taken>=room)note.textContent='Lotul este plin. Apasă Gata și trimite-l, apoi continuă.'};
 const stop=()=>{if(closed)return;closed=true;stream?.getTracks().forEach(t=>t.stop());stream=null;if(url)URL.revokeObjectURL(url);box.close?.();box.remove()};
 for(const [k,label] of kinds){const b=make('button',label);b.type='button';b.setAttribute('aria-pressed',k===kind);b.onclick=()=>{kind=k;for(const x of tabs.children)x.setAttribute('aria-pressed',x===b)};tabs.append(b)}
 undo.onclick=()=>{if(!taken||busy)return;onUndo();taken--;last.hidden=true;note.textContent='Ultima poză a fost ștearsă.';say()};
 done.onclick=stop;box.addEventListener('close',stop);box.addEventListener('cancel',e=>{e.preventDefault();stop()});phone.onclick=()=>{stop();onNative()};
 light.onclick=async()=>{try{await stream.getVideoTracks()[0].applyConstraints({advanced:[{torch:!lit}]});lit=!lit;light.setAttribute('aria-pressed',lit)}catch{light.hidden=true}};
 shoot.onclick=async()=>{
  if(busy||!stream||!live())return;busy=true;say();
  try{
   const c=document.createElement('canvas');c.width=video.videoWidth;c.height=video.videoHeight;c.getContext('2d').drawImage(video,0,0);
   const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));if(closed)return;if(!blob?.size)throw Error();
   if(onPhoto(new File([blob],photoName(new Date(),taken+1),{type:'image/jpeg'}),kind)===false)throw Error();
   taken++;if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blob);last.src=url;last.hidden=false;navigator.vibrate?.(30);note.textContent='Salvată în lot. Pune următorul act.';
  }catch{note.textContent='Poza nu a fost păstrată. Încearcă din nou.'}
  finally{busy=false;if(!closed){say();shoot.focus({preventScroll:true})}}
 };
 document.body.append(box);box.showModal();note.textContent='Se deschide camera…';say();
 try{
  const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:3840},height:{ideal:2160}}});
  if(closed||!live()){s.getTracks().forEach(t=>t.stop());stop();return}
  stream=s;video.srcObject=s;const track=s.getVideoTracks()[0];track.addEventListener('ended',()=>{if(!closed){stream=null;note.textContent='Camera s-a oprit. Pozele făcute sunt în lot. Apasă Gata.';say()}});
  await video.play().catch(()=>{});light.hidden=!track.getCapabilities?.().torch;
  note.textContent=Math.max(video.videoWidth,video.videoHeight)<1200?'Camera are rezoluție mică. Pentru bonuri cu scris mărunt folosește camera telefonului.':'Un act per poză, întins și cu lumină bună.';
 }catch(e){if(!closed)note.textContent=e?.name==='NotAllowedError'?'Permite accesul la cameră din browser sau folosește camera telefonului.':'Camera nu poate fi deschisă aici. Folosește camera telefonului sau alege fișiere.'}
 if(!closed)say();
}
