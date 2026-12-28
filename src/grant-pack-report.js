import {zipSync,strToU8} from 'fflate';
import {GRANT_PACK_MAX_FILES,GRANT_PACK_MAX_BYTES,grantPackUUID,grantPackHash,grantPackPath,grantPackSize,grantPackEtag} from './grant-pack-common.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const missing='Necunoscut';
const text=v=>v===null||v===undefined||v===''?missing:String(v);
const money=v=>Number.isSafeInteger(v)?(v<0?'-':'')+String(Math.floor(Math.abs(v)/100))+'.'+String(Math.abs(v)%100).padStart(2,'0'):missing;
const refs=v=>Array.isArray(v)&&v.length?v.join(' | '):'—';
const labels={title:'Titlu',need:'Necesitate',objective:'Obiectiv',activities:'Activități',outcomes:'Rezultate',delivery:'Implementare',risks:'Riscuri',milestones:'Etape',outputs:'Livrabile',kpis:'Indicatori',timeline:'Calendar',owners:'Responsabili',assumptions:'Ipoteze'};
const statuses={missing:'Lipsește',pending:'De verificat',confirmed:'Confirmat manual',not_applicable:'Neaplicabil declarat',eligible:'Eligibil declarat',ineligible:'Neeligibil declarat',unknown:'Necunoscut',met:'Îndeplinit declarat',not_met:'Neîndeplinit declarat'};
const state=v=>statuses[v]||text(v);
const cell=v=>'<td>'+esc(text(v))+'</td>';
const table=(head,rows)=>'<table><thead><tr>'+head.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(cell).join('')+'</tr>').join('')+'</tbody></table>';
const list=entries=>'<dl>'+entries.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(text(v))+'</dd>').join('')+'</dl>';
// Treat every user-controlled spreadsheet field as text. Formula-like values
// (including leading whitespace/control and unicode BOM) are apostrophe-prefixed.
export function grantPackCSVCell(value){
 let s=String(value??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g,'');
 if(!/^-?\d+\.\d{2}$/.test(s)&&(/^[\s\uFEFF\u200B-\u200F\u202A-\u202E\u2060-\u206F]*[=+\-@]/u.test(s)||/^[\t\r\n]/.test(s)))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
const csv=(head,rows)=>'\uFEFF'+[head,...rows].map(row=>row.map(grantPackCSVCell).join(',')).join('\r\n')+'\r\n';
export function validateGrantPackPreview(p){
 if(!p||p.schema!==1||!grantPackUUID(p.revision)||p.manifest?.frozen_revision!==p.revision||
    !grantPackUUID(p.manifest?.review?.id)||!p.firm||typeof p.firm.id!=='string'||!p.firm.id||p.firm.id.length>128||typeof p.firm.name!=='string'||p.firm.name.length>240||typeof p.firm.cui!=='string'||p.firm.cui.length>40||
    !p.manifest?.readiness?.readyToFreeze||!['EUR','RON'].includes(p.manifest?.data?.currency)||
    !Array.isArray(p.files)||!p.files.length||p.files.length>GRANT_PACK_MAX_FILES||!Array.isArray(p.manifest.evidence)||
    p.manifest.evidence.length!==p.files.length||!Array.isArray(p.match?.criteria)||!p.legacy_checklist||
    p.max_bytes!==GRANT_PACK_MAX_BYTES||p.max_files!==GRANT_PACK_MAX_FILES)throw Error('Previzualizare pachet nevalidă.');
 const ids=new Set(),paths=new Set();let total=0;
 for(const f of p.files){
  if(!grantPackUUID(f.document_id)||!grantPackHash(f.source_hash)||!grantPackHash(f.source_version)||
     !grantPackSize(f.size)||!grantPackEtag(f.etag)||f.path!==grantPackPath(f.document_id,f.mime)||
     typeof f.mime!=='string'||f.mime.length>200||typeof f.name!=='string'||f.name.length>240||ids.has(f.document_id)||paths.has(f.path)||
     !p.manifest.evidence.some(x=>x.document_id===f.document_id&&x.source_hash===f.source_hash&&x.source_version===f.source_version))
   throw Error('Original sigilat nevalid în previzualizare.');
  ids.add(f.document_id);paths.add(f.path);total+=f.size;
 }
 if(total!==p.total_bytes||total>GRANT_PACK_MAX_BYTES)throw Error('Dimensiunea pachetului este nevalidă.');
 return p;
}
function rows(preview){
 const p=validateGrantPackPreview(preview),m=p.manifest,d=m.data,g=d.budget.guide,r=m.readiness;
 const requirements=d.checklist.map(x=>[x.label,state(x.status),x.reference,x.rationale,refs(x.evidenceReferences)]);
 const budget=d.budget.lines.map(x=>[x.label,d.currency,money(x.netCents),money(x.vatCents),state(x.eligibility),x.reference,refs(x.evidenceReferences),money(g.rateBps),g.rateReference,money(g.capCents),g.capReference,state(g.vatRule),g.vatReference]);
 const forecast=(r.forecast.months||[]).flatMap(x=>[['De bază',x.base],['Sensibilitate',x.sensitivity]].map(([scenario,y])=>[x.month,scenario,d.currency,money(y.revenueCents),money(y.costCents),money(y.profitCents),money(y.cashInCents),money(y.cashOutCents),money(y.closingCashCents),money(d.forecast.openingCashCents),d.forecast.assumptions,...(scenario==='De bază'?['0.00','0.00','0.00','0.00']:[d.forecast.revenueChangeBps,d.forecast.costChangeBps,d.forecast.cashInChangeBps,d.forecast.cashOutChangeBps].map(money))]));
 const criteria=p.match.criteria.map(x=>[x.category,x.criterion,x.rule_reference,state(x.status),x.evidence,x.evidence_reviewed_on,x.reason]);
 return {p,m,d,g,r,requirements,budget,forecast,criteria};
}
const reqHead=['Cerință','Stare declarată','Referință în ghid','Motiv','ID dovezi'];
const budgetHead=['Cheltuială','Monedă','Net','TVA','Clasificare declarată','Referință','ID dovezi','Rată declarată (%)','Referință rată','Plafon declarat','Referință plafon','Regula TVA','Referință TVA'];
const forecastHead=['Luna','Scenariu','Monedă','Venituri','Costuri','Rezultat','Încasări','Plăți','Numerar final','Numerar inițial al perioadei','Ipoteze','Modificare venituri (%)','Modificare costuri (%)','Modificare încasări (%)','Modificare plăți (%)'];
const critHead=['Categorie','Criteriu','Referință','Stare','Dovadă declarată','Verificat la','Motiv'];
const budgetLabels={totalNetCents:'Net total',totalVatCents:'TVA total',totalGrossCents:'Brut total',eligibleCents:'Eligibil conform regulii declarate',grantCents:'Sprijin estimat',eligibleOwnContributionCents:'Contribuție eligibilă',ownContributionCents:'Contribuție totală estimată'};
const forecastLabels={revenueCents:'Venituri',costCents:'Costuri',profitCents:'Rezultat',cashInCents:'Încasări',cashOutCents:'Plăți',closingCashCents:'Numerar final'};
function metrics(obj,labels,currency){return list(Object.entries(labels).map(([k,v])=>[v,money(obj?.[k])+' '+currency]));}
export function grantPackReport(preview){
 const {p,m,d,g,r,requirements,budget,forecast,criteria}=rows(preview),f=d.forecast,c=d.currency;
 const html='<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>Harvest · Raport privat de pregătire</title><style>body{font:15px system-ui,sans-serif;color:#263328;max-width:1000px;margin:2rem auto;padding:0 1rem}h1,h2{color:#244c37}section{border-top:2px solid #aab7a4;margin:1.5rem 0;padding:1rem 0}p,dd,td{white-space:pre-wrap;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #aaa;padding:.5rem;text-align:left;vertical-align:top}th{background:#e9efe5}dt{font-weight:700}dd{margin:0 0 .7rem}small{color:#5c655b}@media print{body{max-width:none;margin:0}tr{break-inside:avoid}h2{break-after:avoid}}</style></head><body><h1>Raport privat de pregătire</h1><p>Nu este formular oficial, decizie de eligibilitate, cerere depusă sau garanție de finanțare. Verifică ghidul, termenul și șabloanele din portal înainte de transmiterea manuală. Pachetul local conține date private.</p>'+
 '<section><h2>Fișa și ghidul</h2>'+list([['Firmă în cabinet (date declarate curente)',p.firm.name],['CUI declarat curent',p.firm.cui],['ID firmă în cabinet',p.firm.id],['Apel',m.review.title],['Sursă oficială',m.review.source_url],['Termen consemnat',m.review.deadline],['Revizie sigilată',m.frozen_revision],['Sigilat la UTC',m.frozen_at],['Revizie potrivire',m.match_revision],['Ghid',g.url],['Versiune',g.version],['Data ghidului',g.date],['Verificat la',g.reviewedDate],['Reguli declarate',g.conditions],['Referință condiții',g.conditionsReference],['Rata uniformă',money(g.rateBps)+' %'],['Referință rată',g.rateReference],['Plafon',({capped:'Cu plafon',uncapped:'Fără plafon declarat',unknown:'Necunoscut'}[g.capRule]||text(g.capRule))+' · '+money(g.capCents)+' '+c],['Referință plafon',g.capReference],['Regula TVA',state(g.vatRule)],['Referință TVA',g.vatReference],['Regula redactării proprii',({prohibited:'Asistență interzisă',permitted:'Asistență permisă conform ghidului',unknown:'Necunoscută'}[g.ownWritingRule]||text(g.ownWritingRule))],['Referință redactare',g.ownWritingReference],['Dovezi ghid',refs(g.evidenceReferences)]])+'</section>'+
 '<section><h2>Criterii de potrivire declarate</h2>'+table(critHead,criteria)+'<h3>Verificări în fișa principală</h3>'+table(['Categorie','Stare declarată','Dovadă'],Object.entries(p.legacy_checklist).map(([k,x])=>[k,x.status==='verified'?'Verificat manual':state(x.status),x.evidence]))+'</section><section><h2>Cerințe și dovezi</h2>'+table(reqHead,requirements)+'</section>'+
 '<section><h2>Proiect – note proprii ale firmei</h2>'+list(Object.entries(labels).map(([k,v])=>[v,d.project[k]]))+'</section>'+
 '<section><h2>Buget intern estimativ · '+esc(c)+'</h2><p>O singură rată, un plafon și o regulă TVA declarate pentru pozițiile eligibile. Nu este bugetul oficial al programului.</p>'+table(budgetHead.slice(0,7),budget.map(x=>x.slice(0,7)))+metrics(r.budget,budgetLabels,c)+'</section>'+
 '<section><h2>Prognoză separată de buget · '+esc(c)+'</h2>'+list([['Ipoteze',f.assumptions],['Numerar inițial',money(f.openingCashCents)+' '+c],['Sensibilitate venituri',money(f.revenueChangeBps)+' %'],['Sensibilitate costuri',money(f.costChangeBps)+' %'],['Sensibilitate încasări',money(f.cashInChangeBps)+' %'],['Sensibilitate plăți',money(f.cashOutChangeBps)+' %']])+table(forecastHead.slice(0,9),forecast.map(x=>x.slice(0,9)))+'<h3>De bază</h3>'+metrics(r.forecast.base,forecastLabels,c)+'<h3>Sensibilitate</h3>'+metrics(r.forecast.sensitivity,forecastLabels,c)+'</section>'+
 '<section><h2>Inventar originale</h2><p>Fișierele au denumiri deterministe pe baza identificatorilor; asocierea exactă se află aici. Octeții au fost verificați local SHA-256 față de manifest. Nu este scanare de securitate.</p>'+table(['Nume original','ID document','Cale în pachet','Octeți','SHA-256','Revizie metadate'],p.files.map(x=>[x.name,x.document_id,x.path,x.size,x.source_hash,x.source_version]))+'</section></body></html>';
 return {'raport-pregatire.html':html,'cerinte.csv':csv(reqHead,requirements),'criterii.csv':csv(critHead,criteria),'buget.csv':csv(budgetHead,budget),'prognoza.csv':csv(forecastHead,forecast)};
}
export async function buildGrantPack(preview,files){
 const p=validateGrantPackPreview(preview);
 if(!(files instanceof Map)||files.size!==p.files.length)throw Error('Originalele verificate nu sunt complete.');
 const entries=Object.create(null);
 const manifest={schema:1,notice:'Pachet privat de pregătire, nu formular oficial; originalele au fost verificate local SHA-256.',firm_current:p.firm,frozen:p.manifest,match:p.match,legacy_checklist:p.legacy_checklist,originals:p.files.map(({etag,...x})=>x)};
 entries['manifest.json']=strToU8(JSON.stringify(manifest,null,2));
 for(const [name,content] of Object.entries(grantPackReport(p)))entries[name]=strToU8(content);
 for(const f of p.files){const bytes=files.get(f.document_id);if(!(bytes instanceof Uint8Array)||bytes.length!==f.size)throw Error('Original incomplet.');
  if(!globalThis.crypto?.subtle)throw Error('Verificarea SHA-256 necesită un browser securizat.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  if(digest!==f.source_hash)throw Error('Hash SHA-256 diferit pentru un original. Pachetul nu a fost creat.');
  entries[f.path]=bytes;}
 return zipSync(entries,{level:0});
}
