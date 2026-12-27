export const CUSTOM_PROFILE_LIMIT=30,CUSTOM_ACTIVE_LIMIT=10,CUSTOM_TASK_LIMIT=12;
export const isCustomProfile=id=>typeof id==='string'&&/^custom_[a-f0-9-]{36}$/.test(id);
const kinds=new Set(['invoice','receipt','bank','z','other']);
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f]/.test(x)?x.trim():null;
export function makeCabinetProfile(b,previous,uuid){
 if(!b||Array.isArray(b)||typeof b!=='object'||!Object.keys(b).every(k=>['label','tasks','replace_id','confirm'].includes(k))||b.confirm!==true)throw Error('Confirmă salvarea profilului.');
 const label=clean(b.label,80);if(!label)throw Error('Numele profilului trebuie să aibă 1–80 de caractere.');
 if(!Array.isArray(b.tasks)||b.tasks.length<1||b.tasks.length>CUSTOM_TASK_LIMIT)throw Error('Adaugă între 1 și 12 sarcini.');
 const seen=new Set(),titles=new Set();
 const tasks=b.tasks.map(t=>{
  if(!t||Array.isArray(t)||typeof t!=='object'||!Object.keys(t).every(k=>['key','title','kind'].includes(k)))throw Error('Sarcină invalidă.');
  const title=clean(t.title,160),kind=t.kind===''||t.kind==null?null:t.kind;
  if(!title||(kind!==null&&!kinds.has(kind)))throw Error('Completează titlul și categoria fiecărei sarcini.');
  const normalized=title.normalize('NFKC').toLocaleLowerCase('ro');if(titles.has(normalized))throw Error('Titlurile trebuie să fie distincte.');titles.add(normalized);
  let key;
  if(t.key!=null&&t.key!==''){
   if(!previous?.tasks.some(p=>p.key===t.key)||seen.has(t.key))throw Error('Identificator de sarcină invalid.');
   key=t.key;
  }else key='custom_task_'+uuid();
  seen.add(key);return {key,title,kind,...(kind?{optional:true}:{})};
 });
 return {label,tasks};
}
export function profileFromRow(row){
 return row?{id:row.id,label:row.label,description:'Profil propriu · sarcinile existente păstrează starea și detaliile inițiale.',tasks:JSON.parse(row.tasks),archived_at:row.archived_at,previous_id:row.previous_id,created_at:row.created_at}:null;
}
