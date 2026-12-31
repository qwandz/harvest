import {COLUMNS,parseTable,guessColumns,compareBatch,validColumns} from './saga-compare.js';
import {minorText} from './amounts.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const NAMES={missing:'Lipsește din SAGA',cui:'Alt partener',ambiguous:'Același număr la doi parteneri: alege și coloana CUI',net:'Bază',vat:'TVA',total:'Total',account:'Cont'};
const STEPS={C:'Fă o copie de siguranță. În firma de test: Diverse → Import date, alege fișierul XML.',PS:'Fă o copie de siguranță. Importă în firma de test și verifică dacă ediția PS acceptă fișierul: formatul este documentat pentru SAGA C și WEB.',WEB:'Fișierul se trimite din Harvest sau se importă în SAGA WEB. Verifică întâi pe o firmă de test.'};
const value=(f,v)=>v===null?'—':['net','vat','total','missing'].includes(f)?minorText(v):v;
export function mountSagaCompare(root,{id,api,post,notify}){
 const body=make('div',undefined,'saga-compare'),error=make('p',undefined,'error');error.setAttribute('role','alert');root.append(body,error);
 const select=(label,opts)=>{const l=make('label',label,'field'),s=make('select');for(const [v,t] of opts){const o=make('option',t);o.value=v;s.append(o)}l.append(s);return [l,s]};
 void api('/saga-compare?export='+encodeURIComponent(id)).then(d=>{
  if(!root.isConnected)return;
  const [el,edition]=select('Ediția SAGA',[['C','SAGA C'],['PS','SAGA PS'],['WEB','SAGA WEB']]),[pl,place]=select('Ai importat în',[['test','Firma de test'],['real','Firma reală']]),steps=make('p',STEPS.C),tl=make('label','Jurnalul din SAGA, copiat din Excel cu tot cu titluri','field'),area=make('textarea'),fl=make('label','sau alege fișierul CSV','field'),file=make('input'),map=make('div',undefined,'saga-compare-map'),out=make('div'),save=make('button','Salvează raportul','btn'),ok=make('label',undefined,'flex'),tick=make('input');
  edition.onchange=()=>{steps.textContent=STEPS[edition.value]};area.rows=6;area.spellcheck=false;tl.append(area);file.type='file';file.accept='.csv,.txt,text/csv';fl.append(file);tick.type='checkbox';ok.append(tick,'Am verificat diferențele de mai sus');save.type='button';save.hidden=ok.hidden=true;
  let rows=null,columns=null;
  const show=()=>{
   out.replaceChildren();error.textContent='';save.hidden=ok.hidden=true;tick.checked=false;save.disabled=true;if(!rows)return;
   if(!validColumns(columns,Math.max(...rows.map(r=>r.length)))){out.append(make('p','Alege coloanele pentru numărul facturii și total. O coloană se folosește o singură dată.'));return}
   const r=compareBatch(d.invoices,rows,columns),bad=r.rows.filter(x=>x.issues.length);
   out.append(make('h3',bad.length?bad.length+(bad.length===1?' factură diferă':' facturi diferă')+' din '+r.invoices:'Toate cele '+r.invoices+' facturi corespund'),make('p','Lot: '+r.partners+(r.partners===1?' partener':' parteneri')+' · bază '+minorText(r.totals.net)+' · TVA '+minorText(r.totals.vat)+' · total '+minorText(r.totals.total)+(r.other_rows?' · '+r.other_rows+' rânduri din jurnal nu fac parte din lot':'')));
   const skipped=COLUMNS.filter(([k])=>!r.checked.includes(k)).map(x=>x[1]);if(skipped.length)out.append(make('p','Neverificat, fiindcă lipsește coloana: '+skipped.join(', ')+'.'));
   for(const x of bad.slice(0,100)){const row=make('div',undefined,'saga-compare-row');row.append(make('strong',x.number+' · '+x.partner));for(const i of x.issues)row.append(make('p',NAMES[i.field]+(['missing','ambiguous'].includes(i.field)?'':': Harvest '+value(i.field,i.harvest)+' · SAGA '+value(i.field,i.saga))));out.append(row)}
   if(bad.length>100)out.append(make('p','Primele 100 din '+bad.length+'. Raportul salvat le păstrează pe toate.'));save.hidden=ok.hidden=false;
  };
  const read=text=>{try{rows=parseTable(text)}catch(e){rows=null;map.replaceChildren();show();error.textContent=e.message;return}
   columns=guessColumns(rows[0]);map.replaceChildren(...COLUMNS.map(([k,name,must])=>{const [l,s]=select(name+(must?'':' (opțional)'),[['-1','Nu există'],...rows[0].map((h,i)=>[String(i),h||'Coloana '+(i+1)])]);s.value=String(columns[k]);s.onchange=()=>{columns={...columns,[k]:Number(s.value)};show()};return l}));show()};
  area.oninput=()=>{if(area.value.trim())read(area.value)};file.onchange=async()=>{const f=file.files[0];if(!f)return;if(f.size>900000){error.textContent='Fișierul depășește 900 KB. Exportă numai luna lotului.';return}const bytes=await f.arrayBuffer();let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{t=new TextDecoder('windows-1250').decode(bytes)}area.value=t;read(t)};
  tick.onchange=()=>{save.disabled=!tick.checked};
  save.onclick=async()=>{save.disabled=true;try{const r=await post('/saga-compare',{export_id:id,edition:edition.value,place:place.value,table:area.value,columns,confirm:true});if(!root.isConnected)return;notify(r.differences?'Raport salvat cu diferențe. Nu valida încă în firma reală.':'Raport salvat. Lotul corespunde.');root.replaceChildren();mountSagaCompare(root,{id,api,post,notify})}catch(e){if(root.isConnected){error.textContent=e.message;save.disabled=false}}};
  body.append(make('p',d.firm+' · '+d.invoices.length+(d.invoices.length===1?' factură':' facturi')),el,steps,pl,tl,fl,map,out,ok,save);
  if(d.reports.length){const h=make('section');h.append(make('h3','Rapoarte salvate'));for(const r of d.reports)h.append(make('p',new Date(r.created_at.replace(' ','T')+'Z').toLocaleString('ro-RO',{timeZone:'Europe/Bucharest',dateStyle:'short',timeStyle:'short'})+' · SAGA '+r.edition+' · '+(r.place==='test'?'firma de test':'firma reală')+' · '+(r.differences?(r.differences===1?'1 diferență':r.differences+' diferențe'):'fără diferențe')+' · '+r.author));body.append(h)}
 }).catch(e=>{if(root.isConnected)error.textContent=e.message});
}
