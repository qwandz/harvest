const fold=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const filters=[
 ['pfa','PFA',/\bpfa\b|persoan[ae] fizic[ae] autorizat/],
 ['taxi','Taxi',/\btaxi\b|taximetr|transport alternativ/],
 ['tva','TVA',/\b(tva|vat)\b|valoarea adaugata/],
 ['pay','Salarii',/salari|angajator|contributii sociale|\bd\s?112\b/],
 ['invoice','e-Factura',/\be[\s-]?factur|e-invoic/],
 ['saft','SAF-T',/\bsaf[\s-]?t\b|\bd\s?406\b/]
];
export function matchesFocus(item,focus){
 const rule=filters.find(([id])=>id===focus);
 return !rule||rule[2].test(fold(item.title));
}
export function focusButtons(selected){
 return '<div class="flex briefing-focus" role="group" aria-label="Filtrează titlurile fiscale">'+[['','Toate'],...filters].map(([id,title])=>
  '<button type="button" class="btn small '+(selected===id?'':'secondary')+'" data-briefing="focus" data-focus="'+id+'" aria-pressed="'+(selected===id)+'">'+title+'</button>').join('')+'</div>';
}
export function freshness(s,now){
 const age=+new Date(now)-Date.parse(s.successAt);
 if(!Number.isFinite(age)||age<0)return 'RSS · vechime neconfirmată';
 const minutes=Math.floor(age/60000);
 return 'RSS · ultima preluare acum '+(minutes<60?minutes+' min':minutes<1440?Math.floor(minutes/60)+' h':Math.floor(minutes/1440)+' zile');
}
export function reviewLabel(i){
 const title=fold(i.title);
 if(i.type==='proposal'||/\b(proiect|propunere|draft|proposal)\b/.test(title))return 'Proiect · verifică stadiul înainte de orice modificare';
 if(i.sourceId==='ghiduri'||i.type==='guidance')return 'Îndrumare';
 if(i.sourceId==='comunicate'||/comunicat de presa/.test(title))return 'Comunicat';
 if(/\b(opinie|editorial)\b/.test(title))return 'Opinie profesională';
 return 'Statut juridic neconfirmat';
}

// Group only exact normalized legal headlines with an act, number, year
// and substantive text. A changed heading stays a separate review item.
export function groupHeadlines(items){
 const grouped=new Map(),out=[];
 for(const item of items){
  const title=fold(item.title).replace(/\s+/g,' ').trim();
  const legal=/^(legea|ordonanta de urgenta a guvernului|oug|hotararea guvernului|hg|ordinul (?:anaf|mf|presedintelui anaf))\s+(?:nr\.?\s*)?\d+\s*\/\s*20\d\d\s+.{10,}$/;
  if(item.topic==='funding'||item.type==='proposal'||!legal.test(title)){out.push(item);continue}
  const key=item.topic+'|'+title;
  const prior=grouped.get(key);
  if(!prior){
   const first={...item,related:[]};out.push(first);grouped.set(key,first);
  }else prior.related.push(item);
 }
 return out;
}
