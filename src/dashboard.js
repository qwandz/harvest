export function dashboardSummary(docs,clients){
 const counts={review:0,approved:0,exported:0,rejected:0};let ready=0,invalid=0;
 for(const doc of docs){if(doc.data_issue){invalid++;continue}if(Object.hasOwn(counts,doc.status))counts[doc.status]++;
  if(doc.status==='approved'&&doc.kind==='invoice'&&String(doc.data?.currency||'').toUpperCase()==='RON')ready++;
 }
 const total=docs.length;
 return {...counts,invalid,ready,total,clients:clients.length,completed:counts.approved+counts.exported,completion:total?Math.round((counts.approved+counts.exported)/total*100):0,capped:total>=300};
}
export function workflowNext(s){
 if(!s.clients)return {action:'client-add',label:'Adaugă primul client',description:'Caută firma după CUI, salveaz-o și trimite-i invitația.'};
 if(s.invalid)return {action:'filter:invalid',label:'Consultă documentele cu date indisponibile',description:'Originalele sunt păstrate. Nu aproba și nu exporta aceste documente până la recuperarea datelor.'};
 if(s.review)return {action:'filter:review',label:'Verifică documentele primite',description:'Deschide documentele în așteptare și confirmă datele extrase.'};
 if(s.ready)return {action:'nav:exports',label:'Pregătește exportul SAGA',description:'Alege clientul și generează XML pentru facturile RON aprobate.'};
 if(s.rejected)return {action:'filter:rejected',label:'Urmărește corecturile',description:'Verifică documentele pentru care ai solicitat corecturi.'};
 return {action:'upload',label:'Colectează documente',description:'Încarcă documente sau invită clienții să le trimită direct.'};
}

// Romanian account names are entered as family name followed by given names.
export function greetingName(fullName){const parts=String(fullName||'').trim().split(/\s+/).filter(Boolean);return parts[1]||parts[0]||'contabil';}
