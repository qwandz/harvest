// Private owner-confirmed requirements. No live official eligibility check,
// automatic recommendation beyond the saved assessment, or application submission.
import {GRANT_CHECKS,grantOfficialUrl} from './grant-reviews.js';
const BASE='/grant-matches',MAX=40;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={met:'Îndeplinită conform dovezii',not_met:'Neîndeplinită conform dovezii',unknown:'Necunoscută / de verificat',not_applicable:'Neaplicabilă conform ghidului'};
const callLabels={open:'Deschis, conform sursei verificate manual',closed:'Închis, conform sursei verificate manual',unknown:'Stare necunoscută'};
const decisions={recommend_prepare:'Recomandare de pregătire / aplicare, condiționată',not_active:'Apel neactiv ori activitate neconfirmată',not_met:'Condiție neîndeplinită',review:'Necesită verificare'};
const notice='<p class="grant-boundary"><b>Evaluare privată.</b> Verifică ghidul, faptele și termenul; o recomandare nu stabilește eligibilitatea și nu depune cereri.</p><details class="grant-compact-disclosure gm-help"><summary>Cum este evaluată potrivirea</summary><p>Nu consultăm automat ghidul, nu estimăm șansa de aprobare și nu trimitem date despre firmă către finanțatori. Un apel închis, expirat, neverificat, cu sursă veche sau necunoscută nu este tratat ca activ. Numai condițiile complete, confirmate și dovezile actuale pot permite recomandarea de pregătire, sub rezerva reconfirmării în portalul oficial.</p></details>';
const panel=(title,sub,inner)=>'<section class="panel"><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(sub)+'</p></div></header><div class="section">'+inner+'</div></section>';
const opt=(entries,selected='')=>entries.map(([k,v])=>'<option value="'+esc(k)+'" '+(String(k)===String(selected)?'selected':'')+'>'+esc(v)+'</option>').join('');
const select=(name,label,entries,selected='')=>'<label class="gm-field">'+esc(label)+'<select name="'+esc(name)+'" required>'+opt(entries,selected)+'</select></label>';
const input=(name,label,value='',type='text',attrs='')=>'<label class="gm-field">'+esc(label)+'<input name="'+esc(name)+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>';
const area=(name,label,value='',attrs='')=>'<label class="gm-field">'+esc(label)+'<textarea name="'+esc(name)+'" rows="2" '+attrs+'>'+esc(value)+'</textarea></label>';
const btn=(a,label,disabled=false)=>'<button type="button" class="btn secondary small" data-gm-act="'+esc(a)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const safeLink=value=>{try{return '<a class="btn secondary small" href="'+esc(grantOfficialUrl(value))+'" target="_blank" rel="noopener noreferrer">Deschide ghidul declarat ↗</a>'}catch{return ''}};
const scope=(clients,id)=>clients.some(c=>String(c.id)===String(id))?String(id):'';
export function grantMatchPageHTML(clients,initialClient=''){
 return '<div class="grant-match-work"><div class="gm-intro"><span class="eyebrow">ANALIZĂ PRIVATĂ · URMĂTORUL PAS</span><h2>Potrivire pe firmă</h2><p>Confirmă ghidul, starea apelului și fiecare condiție aplicabilă înainte de a decide pregătirea.</p><div class="gm-step-strip"><span><b>1</b> Firma</span><span><b>2</b> Dosarul</span><span><b>3</b> Ghidul și dovezile</span></div></div>'+panel('1. Firma','Alege explicit o firmă și apoi un dosar de finanțare existent.',notice+'<form data-gm-form="filter"><div class="gm-fields">'+select('client','Firma',[['','Alege firma'],...clients.map(c=>[c.id,c.name+' · CUI '+(c.cui||'—')])],scope(clients,initialClient))+'</div><button type="submit" class="btn">Încarcă dosarele firmei</button><p class="error" role="alert" data-gm-filter-error></p></form><div data-gm-list></div>')+'<div data-gm-assessment></div><div data-gm-editor></div></div>';
}
/** Why the result is what it is: what fits, what does not and what nobody has checked. */
export function matchGroupsHTML(data){
 const rows=Array.isArray(data?.criteria)?data.criteria:[],group=(title,status,open)=>{const l=rows.filter(x=>x.status===status);return l.length?'<details class="grant-compact-disclosure" '+(open?'open':'')+'><summary>'+title+' · '+l.length+'</summary><ul>'+l.map(x=>'<li><b>'+esc(x.criterion)+'</b> · '+esc(x.rule_reference)+(x.evidence?'<br>'+esc(x.evidence):'')+(x.reason?'<br>'+esc(x.reason):'')+'</li>').join('')+'</ul></details>':''};
 return group('Nu se potrivește','not_met',true)+group('Necunoscut, de verificat','unknown',true)+group('Se potrivește','met')+group('Nu se aplică','not_applicable');
}
export function grantMatchAssessmentHTML(row){
 const a=row.assessment||{},known=Object.hasOwn(decisions,a.status),stale=row.match&&row.match.review_revision!==row.review_revision,canRecommend=known&&a.status==='recommend_prepare'&&!stale&&!row.review_archived_at;
 const status=canRecommend?decisions.recommend_prepare:row.review_archived_at?'Dosar arhivat · consultare':stale?'Revizie schimbată · necesită reconfirmare':a.status==='recommend_prepare'?'Necesită reconfirmare':decisions[a.status]||'Evaluare indisponibilă';
 return panel('2. Rezultatul salvat · '+row.title,'Evaluare condiționată de ghidul și faptele declarate; nu este o decizie oficială.','<article class="gm-card gm-assessment-card"><span class="eyebrow">REZULTAT PRIVAT · NU ESTE VERDICT OFICIAL</span><span class="pill '+(canRecommend?'':'amber')+'">'+esc(status)+'</span>'+(canRecommend?'<p>Poți pregăti dosarul și, numai după reconfirmarea tuturor condițiilor, versiunii curente și termenului oficial, decide depunerea direct în portalul oficial. Harvest nu depune nimic.</p>':'<p>Nu se recomandă pregătirea pentru depunere ca apel eligibil confirmat. Revizuiește informațiile sau clarifică ghidul și sursele.</p>')+(row.review_archived_at?'<p class="notice gm-warning">Dosar arhivat; numai consultare.</p>':'')+(stale?'<p class="notice gm-warning">Analiza se bazează pe o revizie mai veche a fișei. Verifică din nou toate cerințele înainte de a salva o analiză pentru revizia curentă.</p>':'')+(row.match?.updated_at?'<p class="mini">Ultima analiză salvată: '+esc(row.match.updated_at)+'</p>':'<p class="mini">Nu există încă analiză pe firmă.</p>')+matchGroupsHTML(row.match?.data)+(Array.isArray(a.reasons)&&a.reasons.length?'<details class="grant-compact-disclosure gm-saved-reasons"><summary>Motivele evaluării salvate · '+a.reasons.length+'</summary><ul>'+a.reasons.map(r=>'<li>'+esc(r)+'</li>').join('')+'</ul></details>':'')+(row.review_source_url?safeLink(row.review_source_url).replace('Deschide ghidul declarat','Deschide apelul oficial'):'')+'<p class="mini">'+(row.legacy_verified?'Lista anterioară este marcată verificată manual. ':'Lista anterioară nu este confirmată integral. ')+'Bifarea listei vechi nu înlocuiește analiza detaliată a regulilor și dovezilor.</p></article>');
}
function ruleHTML(category,x={},readOnly=false){
 const off=readOnly?'disabled':'';
 return '<fieldset class="gm-rule" data-gm-rule="'+esc(category)+'"><legend>Condiție din ghid</legend><div class="gm-rule-section"><span class="eyebrow">01 · REGULA</span>'+area('criterion','Cerința exactă din ghid',x.criterion,'required maxlength="500" '+off)+input('rule_reference','Referință în ghid (capitol / pagină / clauză)',x.rule_reference,'text','required maxlength="240" '+off)+'</div><div class="gm-rule-section"><span class="eyebrow">02 · DOVADA ȘI VERIFICAREA</span>'+select('status','Stare declarată',Object.entries(labels),x.status||'unknown')+area('evidence','Faptul firmei + referința dovezii verificate',x.evidence,'maxlength="500" '+off)+input('evidence_reviewed_on','Data verificării dovezii (UTC)',x.evidence_reviewed_on||'','date',off)+area('reason','Motivul concluziei / neaplicabilității / necunoscutului',x.reason,'maxlength="300" '+off)+'</div><p class="mini">Pentru o concluzie declarată, explică faptul și sursa verificată; pentru neaplicabilitate, explică regula exactă și motivul.</p>'+(readOnly?'':btn('affected','Schimbată în ghidul nou')+btn('remove','Elimină această condiție'))+'</fieldset>';
}
export function grantMatchEditorHTML(row,today){
 const d=row.match?.data||{},criteria=Array.isArray(d.criteria)?d.criteria:[],readonly=!!row.review_archived_at;
 const buckets=Object.keys(GRANT_CHECKS).map(category=>{const rules=criteria.filter(x=>x.category===category);return '<details data-gm-category="'+esc(category)+'"><summary>'+esc(GRANT_CHECKS[category])+' · <span data-gm-count>'+rules.length+'</span> condiții</summary><div data-gm-rules>'+rules.map(x=>ruleHTML(category,x,readonly)).join('')+'</div>'+(readonly?'':btn('add:'+category,'Adaugă condiție',criteria.length>=MAX))+'</details>'}).join('');
 const stale=row.match&&row.match.review_revision!==row.review_revision;
 const fields='<div class="gm-fields">'+input('guide_url','Link public oficial către ghidul complet',d.guide_url||'','url','required maxlength="2048"')+input('guide_version','Versiunea / data / identificatorul ghidului',d.guide_version||'','text','required maxlength="240"')+select('call_status','Starea apelului confirmată manual',Object.entries(callLabels),d.call_status||'unknown')+input('source_checked_on','Data verificării sursei (UTC)',d.source_checked_on||'','date','required max="'+esc(today)+'"')+input('deadline_utc','Termen limită exact în UTC (opțional dacă necunoscut)',d.deadline_utc||'','text','maxlength="20" placeholder="2026-12-31T15:00:00Z" pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?Z"')+input('deadline_timezone','Fusul orar original indicat de ghid',d.deadline_timezone||'','text','maxlength="80" placeholder="UTC / Europe/Bucharest / +02:00"')+'</div>'+safeLink(d.guide_url)+'<p class="mini">Introdu data și ora exactă în UTC cu sufix Z (nu oră locală), după conversie verificată în ghid. Dacă ora/fusul sau termenul nu sunt confirmate, lasă-le neconfirmate; nu deducem automat data.</p><label class="gm-confirm"><input type="checkbox" name="full_rules_confirmed" '+(d.full_rules_confirmed&&!stale?'checked':'')+'> Confirm că am consultat versiunea completă și actuală a ghidului, inclusiv toate condițiile obligatorii și clarificările; toate sunt consemnate în analiza de mai jos.</label>';
 const form='<form data-gm-form="save"><fieldset '+(readonly?'disabled':'')+'><legend>Ghid și condiții declarate</legend><details open><summary>Ghidul, starea apelului și termenul exact</summary>'+(row.review_deadline?'<p class="mini">Termenul (dată) din fișa veche: '+esc(row.review_deadline)+' · nu se convertește automat într-un termen UTC.</p>':'')+fields+'</details><div class="gm-rules-heading"><span class="eyebrow">03 · CONDIȚII ȘI DOVEZI</span><h3>Condiții pe categorii</h3><p class="mini">Deschide fiecare categorie și adaugă toate condițiile relevante din ghid. Maximum '+MAX+' condiții în total; dacă ghidul cere mai multe, nu confirma lista completă. O categorie fără condiții rămâne de verificat. Nu presupunem neaplicabilitate.</p><p role="status" data-gm-total>'+criteria.length+' / '+MAX+' condiții</p></div><div class="gm-category-grid">'+buckets+'</div></fieldset>'+(readonly?'':'<div class="gm-save-panel"><label class="gm-confirm"><input type="checkbox" name="confirm" required> Confirm firma, fișa și revizia curentă, regulile și dovezile declarate; salvez numai o analiză privată, fără depunere sau certificare oficială.</label><button class="btn" type="submit">Salvează analiza și recalculează evaluarea</button><p class="error" role="alert" data-gm-save-error></p></div>')+'</form>';
 return panel('3. Verifică ghidul și dovezile · '+row.title,'Revizie curentă '+row.review_revision+' · maximum '+MAX+' condiții; rezultatul anterior nu certifică datele noi.',form);
}
function listHTML(rows){
 return rows.length?'<form class="section" data-gm-form="choose"><label class="gm-field">Dosar de finanțare ('+rows.length+')<select name="review" required>'+opt([['','Alege dosarul'],...rows.map(r=>[r.review_id,r.title+' · '+(r.review_archived_at?'Arhivată':decisions[r.assessment?.status]||'Necesită verificare')])],'')+'</select></label><button class="btn" type="submit">Deschide analiza</button></form>':'<p class="empty">Nu există dosare de finanțare pentru firma selectată. Creează întâi o fișă în Dosarele de finanțare.</p>';
}
export function mountGrantMatch(el,{api,post=(path,data)=>api(path,{method:'POST',body:JSON.stringify(data)}),clients,initialClient='',initialReview='',notify=()=>{}}){
 let disposed=false,epoch=0,rows=[],current=null,client='',today='',busy=false;
 const live=()=>!disposed&&el.isConnected,at=s=>el.querySelector(s);
 el.innerHTML=grantMatchPageHTML(clients,initialClient);
 const f=at('[data-gm-form="filter"]'),list=at('[data-gm-list]'),assessment=at('[data-gm-assessment]'),editor=at('[data-gm-editor]'),err=at('[data-gm-filter-error]');
 const clear=()=>{epoch++;rows=[];current=null;client='';list.innerHTML='';assessment.innerHTML='';editor.innerHTML='';err.textContent=''};
 const lock=(form,on)=>{for(const q of form.elements)q.disabled=on};
 function refreshCount(){
  const form=at('[data-gm-form="save"]');if(!form)return;
  const total=form.querySelectorAll('[data-gm-rule]').length;
  form.querySelector('[data-gm-total]').textContent=total+' / '+MAX+' condiții';
  for(const section of form.querySelectorAll('[data-gm-category]'))section.querySelector('[data-gm-count]').textContent=section.querySelectorAll('[data-gm-rule]').length;
  for(const b of form.querySelectorAll('[data-gm-act^="add:"]'))b.disabled=total>=MAX;
 }
 function open(row){
  epoch++;current=row;const chooser=at('[data-gm-form="choose"]');if(chooser)chooser.elements.review.value=row.review_id;assessment.innerHTML=grantMatchAssessmentHTML(row);editor.innerHTML=grantMatchEditorHTML(row,today);
 }
 async function load(selected,review=''){
  clear();const n=epoch;client=selected;list.innerHTML='<p role="status">Se încarcă dosarele firmei…</p>';
  try{
   const d=await api(BASE+'?'+new URLSearchParams({client:selected}));
   if(!live()||n!==epoch)return;
   if(!Array.isArray(d.rows)||d.rows.some(r=>r.client_id!==selected))throw Error('Răspunsul nu aparține exact firmei selectate.');
   rows=d.rows;today=d.today;list.innerHTML=listHTML(rows);
   if(review){const row=rows.find(x=>x.review_id===review);if(row)open(row);else err.textContent='Dosarul nu mai este disponibil pentru firma selectată.'}
  }catch(e){if(live()&&n===epoch){list.innerHTML='';err.textContent=e.message}}
 }
 const dirty=()=>{if(current&&!current.review_archived_at)assessment.innerHTML=panel('2. Evaluare de recalculat','Ai modificări nesalvate.','<p class="notice">Evaluarea anterioară nu se aplică noilor date. Salvează analiza pentru recalculare.</p>')};
 const change=e=>{if(f.contains(e.target))clear();else if(editor.contains(e.target)){const c=editor.querySelector('[name="confirm"]'),full=editor.querySelector('[name="full_rules_confirmed"]');if(c&&e.target!==c){c.checked=false;if(full&&e.target!==full)full.checked=false;dirty()}}};
 const click=e=>{
  const b=e.target.closest('[data-gm-act]');if(!b||!el.contains(b)||b.disabled||busy)return;
  const [act,key]=b.dataset.gmAct.split(':');
  if(act==='open'){const row=rows.find(x=>x.review_id===key);if(row)open(row);return}
  const form=at('[data-gm-form="save"]');if(!form||!current||current.review_archived_at)return;
  if(act==='add'&&Object.hasOwn(GRANT_CHECKS,key)&&form.querySelectorAll('[data-gm-rule]').length<MAX){
   const section=b.closest('[data-gm-category]');if(section?.dataset.gmCategory!==key)return;
   const target=section.querySelector('[data-gm-rules]');target.insertAdjacentHTML('beforeend',ruleHTML(key));target.lastElementChild.querySelector('textarea')?.focus();refreshCount();
  }else if(act==='affected'){const row=b.closest('[data-gm-rule]');if(!row)return;row.querySelector('[name="status"]').value='unknown';row.querySelector('[name="evidence_reviewed_on"]').value='';row.querySelector('[name="rule_reference"]').value='';row.querySelector('[name="rule_reference"]').focus();
  }else if(act==='remove'){const row=b.closest('[data-gm-rule]');if(row){const section=row.closest('[data-gm-category]');row.remove();refreshCount();section.querySelector('summary').focus()}}
  const c=form.elements.confirm;if(c)c.checked=false;if(form.elements.full_rules_confirmed)form.elements.full_rules_confirmed.checked=false;dirty();
 };
 const submit=async e=>{
  const form=e.target,type=form.dataset.gmForm;if(!type||!el.contains(form))return;e.preventDefault();if(busy)return;
  if(type==='choose'){const row=rows.find(x=>x.review_id===String(new FormData(form).get('review')||''));if(row)open(row);return}
  if(type==='filter'){const selected=String(new FormData(form).get('client')||'');if(!scope(clients,selected))return;await load(selected);return}
  if(type!=='save'||!current||current.review_archived_at||!client)return;
  const v=Object.fromEntries(new FormData(form));if(v.confirm!=='on')return;
  const snapshot=current,selected=client,n=epoch,error=at('[data-gm-save-error]');error.textContent='';
  let data;
  try{
   const criteria=Array.from(form.querySelectorAll('[data-gm-rule]'),row=>{
    const val=name=>row.querySelector('[name="'+name+'"]').value;
    return {category:row.dataset.gmRule,criterion:val('criterion'),rule_reference:val('rule_reference'),status:val('status'),evidence:val('evidence'),evidence_reviewed_on:val('evidence_reviewed_on')||null,reason:val('reason')};
   });
   if(criteria.length>MAX)throw Error('Limita de 40 de condiții a fost depășită.');
   for(const x of criteria){if(!x.criterion.trim()||!x.rule_reference.trim())throw Error('Introdu cerința și referința exactă pentru fiecare condiție.');if(x.status!=='unknown'&&(!x.evidence.trim()||!x.evidence_reviewed_on))throw Error('Concluziile declarate necesită dovadă și dată de verificare.');if(x.status==='not_applicable'&&!x.reason.trim())throw Error('Explică motivul neaplicabilității.');}
   if(!v.deadline_utc&&v.deadline_timezone.trim()||v.deadline_utc&&!v.deadline_timezone.trim())throw Error('Termenul UTC și fusul orar original trebuie confirmate împreună; dacă nu sunt cunoscute, lasă ambele câmpuri necompletate.');
   data={guide_url:grantOfficialUrl(v.guide_url),guide_version:v.guide_version,full_rules_confirmed:v.full_rules_confirmed==='on',call_status:v.call_status,source_checked_on:v.source_checked_on,deadline_utc:v.deadline_utc||null,deadline_timezone:v.deadline_timezone,criteria};
  }catch(e){error.textContent=e.message;return}
  busy=true;lock(form,true);
  try{
   await post(BASE,{client:selected,review:snapshot.review_id,review_revision:snapshot.review_revision,revision:snapshot.match?.revision||'',data,confirm:true});
   if(!live()||n!==epoch)return;notify('Analiză privată salvată; nicio cerere nu a fost depusă.');await load(selected,snapshot.review_id);
  }catch(e){
   if(live()&&n===epoch&&form.isConnected){error.textContent=e.status===409?'Fișa sau analiza s-a modificat. Reîncarcă dosarele firmei înainte de o nouă salvare. '+e.message:e.message;if(e.status===409)current=null}
  }finally{busy=false;if(live()&&form.isConnected){lock(form,false);if(!current)lock(form,true);else refreshCount()}}
 };
 el.addEventListener('change',change);el.addEventListener('input',change);el.addEventListener('click',click);el.addEventListener('submit',submit);
 const selected=scope(clients,initialClient);if(selected&&initialReview)void load(selected,String(initialReview));
 return ()=>{disposed=true;epoch++;el.removeEventListener('change',change);el.removeEventListener('input',change);el.removeEventListener('click',click);el.removeEventListener('submit',submit)};
}
