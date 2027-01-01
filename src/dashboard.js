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
/** Greeting and date by the clock in Romania, wherever the phone is. */
export function dayGreeting(now=new Date()){
 const part=o=>new Intl.DateTimeFormat('ro-RO',{timeZone:'Europe/Bucharest',...o}).format(now),hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Bucharest',hour:'2-digit',hourCycle:'h23'}).format(now)),date=part({weekday:'long',day:'numeric',month:'long',year:'numeric'});
 return {hello:hour>=5&&hour<12?'Bună dimineața':hour>=12&&hour<18?'Bună ziua':'Bună seara',date:date[0].toUpperCase()+date.slice(1)};
}
export function greetingName(fullName){const parts=String(fullName||'').trim().split(/\s+/).filter(Boolean);return parts[1]||parts[0]||'contabil';}

// A single next step, based on the actual document snapshot and saved task dates.
// These are reminders and draft workflow actions, never fiscal determinations.
export function dashboardFocus(summary,activeTasks=[],periodTasks=[],today){
 const active=activeTasks.filter(t=>['open','submitted'].includes(t.status));
 const overdue=active.filter(t=>typeof t.due_date==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(t.due_date)&&t.due_date<today).length;
 const submitted=periodTasks.filter(t=>t.status==='submitted').length;
 const open=periodTasks.filter(t=>t.status==='open'&&!t.kind).length;
 const waiting=periodTasks.filter(t=>t.status==='open'&&t.kind).length;
 let next;
 if(!summary.clients)next={action:'nav:harvest-ai',title:'Construiește portofoliul tău',text:'Importă lista de clienți dintr-un fișier sau adaugă prima firmă manual.',label:'Importă portofoliul',icon:'users',tone:'sage'};
 else if(summary.invalid)next={action:'filter:invalid',title:'Verifică datele indisponibile',text:(summary.invalid===1?'Un document are date indisponibile.':summary.invalid+' documente au date indisponibile.')+' Consultă originalele înainte de aprobare.',label:'Consultă documentele',icon:'shield',tone:'gold'};
 else if(overdue)next={action:'reminders-open:overdue',title:'Ai termene de urmărit',text:(overdue===1?'O sarcină activă are termenul salvat depășit.':overdue+' sarcini active au termenul salvat depășit.')+' Consultă calendarul.',label:'Vezi termenele',icon:'clock',tone:'gold'};
 else if(summary.review)next={action:'filter:review',title:'Documentele sunt pregătite pentru verificare',text:summary.review===1?'Un document din listă așteaptă confirmarea datelor.':summary.review+' documente din listă așteaptă confirmarea datelor.',label:'Verifică documentele',icon:'doc',tone:'gold'};
 else if(submitted)next={action:'nav:work',title:'Verifică solicitările din luna curentă',text:submitted===1?'O solicitare are documente primite; verifică dosarul și starea ei.':submitted+' solicitări au documente primite; verifică dosarele și starea lor.',label:'Deschide luna',icon:'calendar',tone:'blue'};
 else if(summary.rejected)next={action:'filter:rejected',title:'Urmărește corecturile',text:summary.rejected===1?'Un document din listă necesită corecturi.':summary.rejected+' documente din listă necesită corecturi.',label:'Vezi corecturile',icon:'message',tone:'gold'};
 else if(summary.ready)next={action:'nav:exports',title:'Pregătește datele pentru SAGA',text:(summary.ready===1?'O factură RON aprobată în listă.':summary.ready+' facturi RON aprobate în listă.')+' Verifică eligibilitatea și previzualizarea XML.',label:'Pregătește export',icon:'download',tone:'sage'};
 else if(open||waiting)next={action:'nav:work',title:'Continuă dosarul lunar',text:(open===1?'O sarcină internă':open+' sarcini interne')+' și '+(waiting===1?'o solicitare deschisă':waiting+' solicitări deschise')+' în luna curentă.',label:'Deschide luna',icon:'calendar',tone:'blue'};
 else next={action:'upload',title:'Colectează următoarele acte',text:'Nu există o acțiune urgentă în datele afișate. Poți adăuga documente sau urmări dosarul lunar.',label:'Adaugă document',icon:'camera',tone:'sage'};
 return {next,overdue,submitted,open,waiting};
}
