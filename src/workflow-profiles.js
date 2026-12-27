import {workflowTemplate,validPeriod,validDueDate} from './workflow.js';
export const BULK_FIRMS=20;
const standard=workflowTemplate.map(([key,title])=>({key,title,kind:null}));
const request=(key,title,kind)=>({key,title,kind,optional:true});
const commonRequests=[
 request('request_invoice','Trimite facturile de vânzare și achiziție pentru verificare','invoice'),
 request('request_receipt','Trimite bonurile și documentele de cheltuieli','receipt'),
 request('request_bank','Trimite extrasele bancare ale perioadei, dacă se aplică','bank')
];
export const WORKFLOW_PROFILES=[
 {id:'standard',label:'Standard · orice firmă',description:'Pași generali pentru pregătirea și verificarea lunii.',tasks:[...standard,...commonRequests]},
 {id:'taxi',label:'Taxi / transport',description:'Verificări orientative pentru încasări, rapoarte Z și documente de activitate.',tasks:[...standard,
  {key:'taxi_z_review',title:'Verifică rapoartele Z primite, numerotarea și eventualele lipsuri',kind:null},
  {key:'taxi_cash_review',title:'Compară încasările zilnice, numerarul și deconturile disponibile',kind:null},
  {key:'taxi_amef_review',title:'Verifică dacă se aplică transmiterea datelor AMEF și formularele A4202 / F4109; nu deduce neutilizarea din lipsa Z',kind:null},
  {key:'taxi_vehicle_review',title:'Verifică termenele confirmate ale vehiculului, autorizațiilor și taximetrului, dacă se aplică',kind:null},
  request('request_z','Trimite fotografiile sau fișierele rapoartelor Z ale perioadei','z'),
  ...commonRequests,request('request_vehicle_taxi','Trimite actele vehiculului și termenele confirmate, dacă sunt solicitate','other'),request('request_amef_taxi','Trimite fișierele XML originale AMEF și dovezile disponibile, dacă sunt aplicabile','other'),request('request_other_taxi','Trimite alte documente de activitate cerute pentru verificare','other')]},
 {id:'pfa',label:'PFA · servicii',description:'Verificări orientative privind veniturile, cheltuielile și documentele justificative.',tasks:[...standard,
  {key:'pfa_evidence_review',title:'Verifică documentele justificative și evidențele de activitate disponibile',kind:null},
  {key:'pfa_income_review',title:'Verifică încasările și cheltuielile aferente activității',kind:null},
  ...commonRequests]},
 {id:'srl',label:'SRL · general',description:'Verificări orientative pentru solduri, documente comerciale și situații interne.',tasks:[...standard,
  {key:'srl_balances_review',title:'Verifică soldurile clienților și furnizorilor pe documentele aprobate',kind:null},
  {key:'srl_other_review',title:'Verifică documentele de gestiune sau personal, numai dacă sunt aplicabile',kind:null},
  ...commonRequests,request('request_other_srl','Trimite alte documente de gestiune aplicabile cerute pentru verificare','other')]}
];
export function selectedBulkProfile(b,custom=null){
 if(!b||typeof b!=='object'||Array.isArray(b)||!Object.keys(b).every(k=>['profile','client_ids','task_keys','period','due_date','confirm'].includes(k)))throw Error('Cerere invalidă.');
 const profile=WORKFLOW_PROFILES.find(p=>p.id===b.profile)||(custom?.id===b.profile&&!custom.archived_at?custom:null);
 if(!profile)throw Error('Alege un profil orientativ disponibil.');
 if(!validPeriod(b.period))throw Error('Perioadă contabilă invalidă.');
 const due_date=b.due_date==null||b.due_date===''?null:b.due_date;
 if(due_date!==null&&!validDueDate(due_date))throw Error('Termen invalid.');
 if(!Array.isArray(b.client_ids)||b.client_ids.length<1||b.client_ids.length>BULK_FIRMS||new Set(b.client_ids).size!==b.client_ids.length||!b.client_ids.every(x=>typeof x==='string'&&/^[a-f0-9-]{1,80}$/.test(x)))throw Error('Selectează între 1 și '+BULK_FIRMS+' firme distincte.');
 if(!Array.isArray(b.task_keys)||b.task_keys.length<1||b.task_keys.length>profile.tasks.length||new Set(b.task_keys).size!==b.task_keys.length||!b.task_keys.every(k=>typeof k==='string'&&profile.tasks.some(t=>t.key===k)))throw Error('Selectează sarcinile profilului, fără dubluri.');
 return {profile:profile.id,period:b.period,due_date,client_ids:b.client_ids,tasks:profile.tasks.filter(t=>b.task_keys.includes(t.key))};
}
