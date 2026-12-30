import {covers} from './fiscal-coverage.js';
import {prepFlow} from './fiscal-prep-flow-ui.js';
// Private preparation of XML from the accountant's own confirmed amounts.
// No samples, inferred fiscal regimes, server persistence, network or signing.
import {ANAF_GENERATION_CATALOG,D100_CANDIDATE_CODES,D300_GENERATION_FIELDS,generateAnafDeclaration} from './anaf-declaration-generation.js';
import {D300_SCHEMA_TYPES} from './anaf-d300-generation-schema.js';
const E=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const B=(text,fn,cls='btn secondary')=>{const e=E('button',text,cls);e.type='button';e.onclick=fn;return e};
const L=(text,input)=>{const l=E('label',text,'field');l.append(input);return l};
const I=(mode='text')=>{const x=E('input');x.type='text';x.inputMode=mode;x.autocomplete='off';return x};
const S=choices=>{const x=E('select');for(const [value,label] of [['','Alege'],...choices]){const o=E('option',label);o.value=value;x.append(o)}return x};
const derivedNames=['R32_2','R33_2','R34_2','R37_2','R40_2','R41_2','R42_2'];
const inputNames=['R17_2','R28_2','R29_2','R30_2','R31_2','R35_2','R36_2','R38_2','R39_2'];
export function calculateD300ReviewTotals(fields){
 const n=k=>{const a=fields[k];if(typeof a!=='string'||!/^(-?[1-9]\d*|0)$/.test(a)||a.length>16||BigInt(a)<-999999999999999n||BigInt(a)>999999999999999n)throw Error('Completează explicit suma întreagă: '+k+'.');return BigInt(a)};
 const x=Object.fromEntries(inputNames.map(k=>[k,n(k)])),pos=v=>v>0n?v:0n;
 if(x.R35_2>0n&&x.R38_2>0n)throw Error('Soldurile anterioare nu pot fi simultan pozitive.');
 const r32=x.R28_2+x.R29_2+x.R30_2+x.R31_2,r33=pos(r32-x.R17_2),r34=pos(x.R17_2-r32),r37=r34+x.R35_2+x.R36_2,r40=r33+x.R38_2+x.R39_2;
 const result=[r32,r33,r34,r37,r40,pos(r37-r40),pos(r40-r37)];
 if(result.some(x=>x<-999999999999999n||x>999999999999999n))throw Error('Totalul depășește limita XSD.');
 return Object.fromEntries(derivedNames.map((k,i)=>[k,String(result[i])]));
}
const d300Names={depusReprezentant:'Depus de reprezentant (0/1)',bifa_interne:'Metodă simplificată pentru operațiuni interne (0/1)',temei:'Temei special',banca:'Bancă',cont:'Cont bancar',caen:'Cod CAEN',tip_decont:'Tip decont',pro_rata:'Pro-rata (%)',bifa_cereale:'Livrări cereale/plante tehnice cu taxare inversă',bifa_mob:'Livrări telefoane mobile cu taxare inversă',bifa_disp:'Livrări circuite integrate cu taxare inversă',bifa_cons:'Livrări console/tablete/laptopuri cu taxare inversă',solicit_ramb:'Solicitare rambursare',nr_evid:'Număr de evidență a plății',totalPlata_A:'Total de control'};
function makeD300Field(f){
 const t=D300_SCHEMA_TYPES[f.type];let input;
 if(f.name==='depusReprezentant'||f.name==='bifa_interne')input=S([['0','0'],['1','1']]);
 else if(t.enum&&t.enum.length<20)input=S(t.enum.map(x=>[x,x==='D'?'D · Da':x==='N'?'N · Nu':x]));
 else input=I(t.base==='integer'?'numeric':t.base==='double'?'decimal':'text');
 input.name=f.name;input.required=f.required||f.required_for_checks;return input;
}
function download(xml,name){const u=URL.createObjectURL(new Blob([xml],{type:'application/xml'}));const a=E('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
export function mountOperationalDeclarationEditor(root,{client,month}){
 let active=true;const wrap=E('section',undefined,'operational-declaration-editor'),heading=E('h3','Pregătire declarații XML'),note=E('p','Datele sunt cele introduse de contabil pentru firma selectată. Fișierul se creează local și necesită validarea oficială înainte de semnare.','muted');
 const flow=E('div'),showFlow=(n,h)=>{flow.innerHTML=prepFlow({steps:['Alege formularul','Completează valorile','Verifică și descarcă XML'],current:n,hint:h,context:client.name+' · '+month})};showFlow(0,'Alege formularul disponibil pentru perioada de lucru.');wrap.append(heading,flow,note,E('p',client.name+' · CUI '+client.cui+' · '+month,'pill'));
 const pick=S([['D100','D100 · Obligații bugetare'],['D300','D300 · Decont TVA']]),body=E('div',undefined,'connection-flow');wrap.append(L('Declarație',pick),body);root.replaceChildren(wrap);
 const paint=()=>{body.replaceChildren();if(!pick.value){showFlow(0,'Alege formularul disponibil pentru perioada de lucru.');return;}showFlow(1,'Transcrie identitatea și valorile confirmate din evidențele firmei.');
 const form=pick.value,cat=ANAF_GENERATION_CATALOG.find(c=>c.form===form),link=E('a','Formularul și validatorul oficial ANAF','btn secondary');link.href=cat.source_url;link.target='_blank';link.rel='noopener noreferrer';
 body.append(E('p',cat.release,'mini'),E('p',cat.note,'notice'),link);if(!covers('candidate',month)){body.append(E('p','Alege formularul oficial corespunzător perioadei. Schema disponibilă aici este cea din 2026.','muted'));return;}
 const identity=E('div',undefined,'operational-declaration-grid'),address=I(),surname=I(),given=I(),role=I();
 for(const [label,input] of [['Adresa firmei',address],['Nume declarant',surname],['Prenume declarant',given],['Funcție declarant',role]]){input.required=true;identity.append(L(label,input))}body.append(identity);
 let values,controls=new Map();const section=E('div',undefined,'connection-flow'),out=E('div',undefined,'operational-declaration-result'),status=E('p','');status.setAttribute('role','status');let result=null;
 const approve=E('input');approve.type='checkbox';const checkbox=L('Confirm identitatea, perioada, aplicabilitatea formularului și toate valorile introduse. Voi valida fișierul în instrumentul ANAF.',approve);
 const invalidate=()=>{result=null;approve.checked=false;out.replaceChildren();status.textContent='';showFlow(1,'Valorile s-au modificat. Verifică și confirmă din nou.');};
 if(form==='D100'){
  section.append(E('h4','Obligații confirmate de contabil'),E('p','Completează numai obligațiile aplicabile; câmp gol = nu este inclus. Zero se introduce explicit. Sumele sunt lei întregi.','mini'));
  const grid=E('div',undefined,'operational-declaration-grid');for(const r of D100_CANDIDATE_CODES){const x=I('numeric');controls.set(r.code,x);grid.append(L(r.code+' · '+r.title,x))}section.append(grid);values=()=>({obligations:[...controls].filter(([,x])=>x.value!=='').map(([code,x])=>({code,amount:x.value}))});
 }else{
  const required=E('div',undefined,'operational-declaration-grid'),optional=E('details'),others=E('div',undefined,'operational-declaration-grid');optional.append(E('summary','Rânduri și câmpuri suplimentare conform schemei'),others);
  for(const f of D300_GENERATION_FIELDS){const x=makeD300Field(f);controls.set(f.name,x);const label=L((d300Names[f.name]||f.name)+(x.required?' *':''),x);(x.required?required:others).append(label)}
  section.append(E('p','Transcrie valorile din balanță/decont și documentația ANAF. Nu se presupune zero. Câmpurile marcate * sunt necesare schemei sau verificărilor locale.','mini'),required,B('Calculează totalurile R32–R42',()=>{try{const src=Object.fromEntries([...controls].map(([k,x])=>[k,x.value]));const totals=calculateD300ReviewTotals(src);invalidate();for(const [k,v] of Object.entries(totals))controls.get(k).value=v;status.textContent='Totaluri calculate exact din valorile introduse. Revizuiește și confirmă.'}catch(e){invalidate();status.textContent=e.message}}),optional);
  values=()=>({fields:Object.fromEntries([...controls].filter(([,x])=>x.value!=='').map(([k,x])=>[k,x.value]))});
 }
 for(const x of [address,surname,given,role,...controls.values()]){x.addEventListener('input',invalidate);x.addEventListener('change',invalidate)};
 body.append(section,checkbox,B('Generează XML pentru validare',()=>{if(!active)return;out.replaceChildren();result=null;
  try{if(!approve.checked)throw Error('Confirmă toate datele înainte de generare.');
   const input={form,period:month,reviewed:true,company:{cui:client.cui,name:client.name,address:address.value},declarant:{surname:surname.value,givenName:given.value,role:role.value},...values()};
   result=generateAnafDeclaration(input);const snapshot=result;
   out.append(E('h4',result.filename),E('p','XML pregătit local din datele confirmate. Nu reprezintă o declarație validată, semnată sau depusă.','notice'),...result.warnings.map(w=>E('p',w,'mini')),B('Descarcă XML',()=>{if(active&&approve.checked&&result===snapshot)download(snapshot.xml,client.cui+'_'+snapshot.filename)},'btn'),link.cloneNode(true));status.textContent='Fișierul este pregătit pentru verificare.';showFlow(2,'Descarcă XML și validează în aplicația oficială înainte de semnare.');
  }catch(e){status.textContent=e.message||'Date nevalide.'}
 },'btn'),status,out);
 approve.onchange=()=>{if(!approve.checked){result=null;out.replaceChildren();}};
 };
 pick.onchange=paint;return()=>{active=false;root.replaceChildren()};
}
