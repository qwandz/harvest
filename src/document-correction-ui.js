// The accountant marks the unreadable part; the client sees the same mark and answers with a new photo.
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
const place=(box,a)=>{box.hidden=!a;if(a)Object.assign(box.style,{left:a.x*100+'%',top:a.y*100+'%',width:a.width*100+'%',height:a.height*100+'%'})};
async function photo(root,id){
 const r=await fetch('/api/documents/'+encodeURIComponent(id)+'/file'),blob=r.ok?await r.blob():null;
 if(!blob?.type.startsWith('image/')||!root.isConnected)return null;
 const frame=make('div','','correction-photo'),img=make('img'),mark=make('span','','correction-mark'),url=URL.createObjectURL(blob);
 img.alt='Documentul trimis';img.draggable=false;mark.hidden=true;frame.append(img,mark);root.append(frame);
 try{img.src=url;await img.decode()}catch{frame.remove();return null}finally{URL.revokeObjectURL(url)}
 return {frame,mark};
}
export async function mountAreaPicker(root,id){
 const state={area:null},view=await photo(root,id);if(!view)return state;
 const set=a=>{state.area=a;place(view.mark,a);status.textContent=a?'Zona marcată va fi văzută de client.':'Nicio zonă marcată.'};
 const row=make('div','','flex'),status=make('p','Trage peste partea ilizibilă sau alege o zonă.','mini');status.setAttribute('role','status');
 for(const [label,area] of [['Partea de sus',{x:0,y:0,width:1,height:.34}],['Mijloc',{x:0,y:.33,width:1,height:.34}],['Partea de jos',{x:0,y:.66,width:1,height:.34}],['Fără marcaj',null]]){const b=make('button',label,'btn secondary small');b.type='button';b.onclick=()=>set(area);row.append(b)}
 root.append(status,row);let start=null;
 const at=e=>{const r=view.frame.getBoundingClientRect(),f=(v,o,s)=>Math.max(0,Math.min(1,(v-o)/s));return {x:f(e.clientX,r.left,r.width),y:f(e.clientY,r.top,r.height)}};
 view.frame.onpointerdown=e=>{start=at(e);view.frame.setPointerCapture(e.pointerId)};
 view.frame.onpointermove=e=>{if(!start)return;const p=at(e),a={x:Math.min(p.x,start.x),y:Math.min(p.y,start.y),width:Math.abs(p.x-start.x),height:Math.abs(p.y-start.y)};if(a.width>=.03&&a.height>=.03)set(a)};
 view.frame.onpointerup=view.frame.onpointercancel=()=>{start=null};
 return state;
}
export async function mountAreaView(root,id,area){const view=await photo(root,id);if(view)place(view.mark,area)}
