// Header checks against https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/a4202_20190114.xsd
// This is not a substitute for Soft J or proof of transmission.
const ns='mfp:anaf:dgti:a4202:declaratie:v1';
const cleanCui=value=>String(value??'').trim().replace(/^RO\s*/i,'').replace(/^0+(?=\d)/,'');
export function inspectHeader(root,{period,cui}){
 if(!root||root.namespaceURI!==ns||root.localName!=='msj')throw Error('Alege XML-ul A4202 original al aparatului taxi.');
 const reports=Array.from(root.children).filter(e=>e.namespaceURI===ns&&e.localName==='rT');
 if(reports.length!==1)throw Error('Fișierul trebuie să conțină un singur raport rT.');
 const idM=root.getAttribute('idM'),idR=reports[0].getAttribute('idR');
 if([idM,idR].some(v=>!v?.trim()||v.length>28))throw Error('Verifică identificatorii mesajului și raportului.');
 const [year,month]=period.split('-'),missing=[];
 for(const [key,want,label] of [['an',year,'an'],['luna',month,'lună'],['cif',cleanCui(cui),'CUI']]){
  const got=root.getAttribute(key);
  if(got===null){missing.push(label);continue}
  if(!/^\d+$/.test(got)||!want||cleanCui(got)!==cleanCui(want))throw Error('Nepotrivire în antet pentru '+label+'. Verifică firma, luna și originalul.');
 }
 return {idM,idR,missing};
}
async function digest(bytes){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
}
async function read(file){
 if(!file?.size||file.size>10000000)throw Error('Alege un fișier de maximum 10 MB.');
 return new Uint8Array(await file.arrayBuffer());
}
export async function inspectXML(file,scope){
 if(!/\.xml$/i.test(file?.name||''))throw Error('Alege XML-ul original, nu o fotografie.');
 const bytes=await read(file);
 const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 if(/<!DOCTYPE|<!ENTITY|<\?(?!xml\s)|\0/i.test(xml))throw Error('Structură XML neacceptată. Verifică originalul în aplicația ANAF.');
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 if(doc.querySelector('parsererror'))throw Error('XML imposibil de citit.');
 return {...inspectHeader(doc.documentElement,scope),sha256:await digest(bytes)};
}
export const amefPanel='<details class="z-device"><summary>A4202 · Documentează verificarea</summary>'+
 '<p>Cere exportul XML original al aparatului. Verificăm local antetul, fără încărcare pe server. Nu generăm XML din OCR. Confirmă separat seria, firma și perioada.</p>'+
 '<form data-amef class="section"><label class="field">XML original A4202<input type="file" accept=".xml" name="xml" required></label>'+
 '<p role="status" style="overflow-wrap:anywhere"></p><fieldset hidden disabled><legend>Rezultatul verificării externe</legend>'+
 '<a target="_blank" rel="noopener noreferrer" href="https://static.anaf.ro/static/10/Anaf/Declaratii_R/4202.html">Deschide pagina ANAF · Soft J</a>'+
 '<label class="field">Fișier cu rezultatul validatorului<input type="file" required name="proof"></label>'+
 '<label class="field">Versiunea validatorului<input required maxlength="80" name="version"></label>'+
 '<label class="field">Rezultat citit de contabil<select required name="outcome"><option value="">Alege</option><option>Fără erori raportate</option><option>Cu avertismente</option><option>Cu erori</option></select></label>'+
 '<label><input type="checkbox" required name="checkedScope"> Am verificat seria, firma, luna și corespondența rezultatului cu originalul.</label>'+
 '<p>Fișa se descarcă pe dispozitiv. Păstreaz-o împreună cu ambele fișiere. Nu este recipisă sau dovadă de depunere.</p><button class="btn">Descarcă fișa JSON</button></fieldset><p role="alert"></p></form></details>';
export function mountAmef(form,scope){
 const {xml,proof,version,outcome,checkedScope}=form.elements;
 const status=form.querySelector('[role=status]'),error=form.querySelector('[role=alert]'),box=form.querySelector('fieldset');
 let epoch=0,header;
 xml.onchange=async()=>{
  const n=++epoch;
  header=null;box.hidden=box.disabled=true;
  proof.value=version.value=outcome.value=error.textContent='';checkedScope.checked=false;
  status.textContent='Se citește antetul…';
  try{
   const result=await inspectXML(xml.files[0],scope);
   if(n!==epoch||!form.isConnected)return;
   header=result;
   status.textContent='Raport '+result.idR+' · '+scope.period+' · CUI '+scope.cui+' · aparat selectat '+scope.serial+
    (result.missing.length?' · Lipsesc în XML: '+result.missing.join(', ')+'. Confirmă din original.':' · Datele din antet corespund firmei și lunii.')+' Seria nu a fost verificată automat.';
   box.hidden=box.disabled=false;
  }catch(e){if(n===epoch){status.textContent='';error.textContent=e.message}}
 };
 for(const control of [proof,version,outcome])control.oninput=()=>{checkedScope.checked=false};
 form.onsubmit=async e=>{
  e.preventDefault();if(!header||box.disabled||!form.reportValidity())return;
  const n=epoch,record={form:'A4202',...scope,original:header,validator:version.value.trim(),manual_result:outcome.value,recorded_at:new Date().toISOString(),submission_confirmed:false};
  box.disabled=true;error.textContent='';
  try{
   if(!record.validator)throw Error('Completează versiunea validatorului.');
   record.result_sha256=await digest(await read(proof.files[0]));
   if(record.result_sha256===header?.sha256)throw Error('Rezultatul trebuie să fie diferit de XML-ul original.');
   if(n!==epoch||!form.isConnected)return;
   const a=document.createElement('a');
   const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
   a.href=url;a.download='Verificare-A4202-'+scope.period+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){if(n===epoch)error.textContent=e.message}
  finally{if(n===epoch)box.disabled=false}
 };
}
