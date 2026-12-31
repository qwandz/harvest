const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const STATUS=[['','Alege după ce citești sursa'],['published','Publicat oficial'],['draft','Proiect'],['guidance','Îndrumare'],['press','Comunicat'],['opinion','Opinie profesională']];
const ro=d=>d?d.split('-').reverse().join('.'):'';
export const statusName=s=>STATUS.find(x=>x[0]===s)?.[1]||'Necesită lectură';
/** One line under a headline: what was established, or that nobody has read it yet. */
export function sheetLine(s){
 if(!s)return 'Necesită lectură';
 return [statusName(s.status),s.applies?'se aplică din '+ro(s.applies):'nu schimbă termene',s.taxpayers,'autor '+s.author,s.reviewer?s.reviewer===s.author?'verificat de autor':'revizor '+s.reviewer:'fără revizor'].join(' · ');
}
export function mountLawSheet(root,item,{sheet,post,notify,done}){
 const f=make('form',undefined,'law-sheet'),fields={},error=make('p',undefined,'error'),go=make('button','Salvează fișa','btn'),link=make('a','Citește sursa','btn secondary small');
 link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';error.setAttribute('role','alert');
 const add=(name,label,{type='text',max=200,options,area}={})=>{const l=make('label',label,'field'),i=make(options?'select':area?'textarea':'input');if(options)for(const [v,t] of options){const o=make('option',t);o.value=v;i.append(o)}else if(!area)i.type=type;if(!options&&type==='text'||area)i.maxLength=max;i.name=name;i.value=sheet?.[name]||'';l.append(i);fields[name]=i;return l};
 const status=add('status','Ce fel de sursă este?',{options:STATUS}),who=add('taxpayers','Cine este vizat',{max:300}),what=add('action','Ce este de făcut',{area:true,max:1000}),period=add('period','Perioada vizată, opțional',{max:100});fields.status.required=fields.taxpayers.required=fields.action.required=true;
 const law=make('fieldset');law.append(make('legend','Publicarea oficială'),add('act','Actul, de exemplu Legea 12/2027'),add('gazette','Monitorul Oficial, număr și an',{max:100}),add('official_url','Link Monitorul Oficial sau Portalul Legislativ',{type:'url'}),add('article','Articolul'),add('published','Data publicării',{type:'date'}),add('applies','Se aplică din',{type:'date'}),add('consolidated_url','Forma consolidată, link opțional',{type:'url'}));
 const reviewer=add('reviewer','Revizor, opțional',{max:120}),ok=make('label',undefined,'flex'),tick=make('input');tick.type='checkbox';tick.required=true;ok.append(tick,'Am citit sursa, nu doar titlul');
 const show=()=>{const p=fields.status.value==='published';law.hidden=law.disabled=!p;for(const k of ['act','gazette','official_url','article','published','applies'])fields[k].required=p};fields.status.onchange=show;
 f.append(make('p',item.title),link,status,law,who,what,period,reviewer,ok,error,go);show();root.append(f);
 f.onsubmit=async e=>{e.preventDefault();go.disabled=true;error.textContent='';const p=fields.status.value==='published',v=Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,i.value]));if(!p)for(const k of ['act','gazette','official_url','consolidated_url','article','published','applies'])v[k]='';
  try{await post('/law-sheets',{...v,url:item.url,title:item.title,version:sheet?.version||0,confirm:tick.checked});notify('Fișa este salvată.');done()}catch(x){if(root.isConnected){error.textContent=x.message;go.disabled=false}}};
}
