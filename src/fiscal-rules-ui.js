const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
/** Runs a local control only while its rule version is in force. */
export async function requireRule(api,id){
 let rules;try{({rules}=await api('/fiscal-rules'))}catch{throw Error('Starea regulilor nu a putut fi citită. Reîncearcă.')}
 const r=rules.find(x=>x.id===id);if(!r||r.withdrawn_at)throw Error('Regula a fost retrasă. Folosește sursa oficială până la publicarea unei versiuni noi.');
}
export async function mountRuleImpact(root,{api,post,notify}){
 if(!root)return;let d;try{d=await api('/fiscal-rules')}catch{return}if(!root.isConnected)return;
 root.replaceChildren();for(const rule of d.impact){
  const box=make('details',undefined,'notice warn'),todo=rule.affected.filter(x=>!x.requested);box.open=todo.length>0;
  box.append(make('summary',rule.label+' · regulă retrasă'),make('p',rule.act+', '+rule.article+'. '+rule.reason));
  if(!rule.affected.length)box.append(make('p','Nicio declarație din cabinet nu este afectată.'));
  else{const list=make('ul');for(const x of rule.affected)list.append(make('li',x.name+' · '+x.form_code+' · '+x.report_period+(x.closed?' · dosar închis, păstrează versiunea veche':'')+(x.requested?' · analiză cerută':'')));box.append(list)}
  if(todo.length){const b=make('button','Creează '+todo.length+(todo.length===1?' sarcină de analiză':' sarcini de analiză'),'btn small');b.type='button';b.onclick=async()=>{b.disabled=true;try{const r=await post('/fiscal-rules/analysis',{id:rule.id,confirm:true});notify(r.created+(r.created===1?' sarcină creată.':' sarcini create.'));await mountRuleImpact(root,{api,post,notify})}catch(e){b.disabled=false;notify(e.message)}};box.append(b)}
  root.append(box);
 }
}
export function rulesPanel(panel,rules,{act,post,table,button}){
 panel.append(table(['Versiune','Act și articol','Publicat','În vigoare','Perioade','Aprobator','Stare'],rules.map(r=>{const a=make('a',r.act+', '+r.article);a.href=r.source_url;a.target='_blank';a.rel='noopener noreferrer';
  return [r.id,a,r.published||'De completat în versiunea următoare',r.effective,r.first_period+' – '+r.last_period,r.approved_by||'Neconfirmat',r.withdrawn_at?'Retrasă · '+r.reason:button('Retrage',()=>{const reason=window.prompt('Motivul retragerii. Cabinetele văd firmele și perioadele afectate.');if(reason?.trim())void act(()=>post('/platform/fiscal-rule-withdraw',{id:r.id,reason,confirm:true}))})]}),'Versiuni de reguli fiscale'));
 const box=make('details'),form=make('form',undefined,'connection-flow-form');box.append(make('summary','Înregistrează o versiune'),make('p','Înregistrarea documentează regula. Calculul se extinde numai după ce regula este implementată și testată.','mini'),form);
 const input=(name,label,type='text')=>{const l=make('label',label,'field'),i=make('input');i.name=name;i.type=type;i.required=true;l.append(i);form.append(l);return i};
 const l=make('label','Regulă','field'),s=make('select');s.name='rule';for(const [v,t] of [['vat','Control TVA'],['payroll','Control salarial']]){const o=make('option',t);o.value=v;s.append(o)}l.append(s);form.append(l);
 input('id','Cod versiune').placeholder='RO-VAT-2027-v1';input('act','Act normativ');input('article','Articol');input('source_url','Sursa oficială','url');input('published','Data publicării','date');input('effective','Intrarea în vigoare','date');input('first_period','Prima perioadă','month');input('last_period','Ultima perioadă verificată','month');input('approver','Aprobator');
 form.append(make('button','Înregistrează versiunea','btn small'));form.onsubmit=e=>{e.preventDefault();void act(()=>post('/platform/fiscal-rule',{...Object.fromEntries(new FormData(form)),confirm:true}))};panel.append(box);
}
