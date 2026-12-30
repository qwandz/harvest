const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const money=n=>new Intl.NumberFormat('ro-RO',{minimumFractionDigits:2}).format(n/100)+' lei';
const pair=([d,c])=>'D '+money(d)+' · C '+money(c);
/** Compares the approved final balances with the new year's opening ones, account by account. */
export function mountYearOpening(root,{api,post,client,year,notify=()=>{}}){
 const next=String(Number(year)+1),state=make('p',undefined,'mini'),error=make('p',undefined,'error'),out=make('div'),form=make('form');let data=null;
 error.setAttribute('role','alert');state.setAttribute('role','status');form.className='close-form';
 const area=(name,label)=>{const l=make('label',label),t=make('textarea');t.name=name;t.rows=6;t.required=true;t.placeholder='1012;0;200,00\n5121;1.200,50;0';t.spellcheck=false;l.append(t);form.append(l)};
 area('final','Solduri finale '+year);area('opening','Solduri inițiale '+next);const check=make('button','Compară','btn');form.append(check);
 const head=make('header',undefined,'panelhead'),body=make('div',undefined,'section');head.append(make('h2','Report în '+next));
 body.append(make('p','Copiază din balanță trei coloane: cont, sold debitor, sold creditor. Harvest compară, nu înregistrează note contabile.'),state,form,error,out);root.className='panel close-module';root.append(head,body);
 const show=()=>{const l=data.latest;state.textContent=!l?'Niciun report salvat.':data.stale?'Dosarul anual s-a schimbat după report. Compară din nou.':(l.state==='matched'?'Solduri identice':'Diferențe explicate: '+l.reason)+' · '+l.accounts+' conturi · '+money(l.total)+' · dosar anual, revizia '+data.dossier.version};
 const load=async()=>{try{data=await api('/year-opening?client='+encodeURIComponent(client)+'&year='+year);if(root.isConnected)show()}catch(e){error.textContent=e.message}};
 const payload=()=>({client,year,...Object.fromEntries(new FormData(form))});
 form.oninput=()=>out.replaceChildren();
 form.onsubmit=async e=>{e.preventDefault();error.textContent='';out.replaceChildren();check.disabled=true;try{
  const input=payload(),r=await post('/year-opening',input);if(!root.isConnected)return;
  out.append(make('p',r.exact?'Toate cele '+r.accounts+' conturi coincid · '+money(r.total):r.differences.length+(r.differences.length===1?' cont diferă':' conturi diferă')+' din '+r.accounts));
  if(r.unclosed.length)out.append(make('p','Conturi de venituri sau cheltuieli cu sold: '+r.unclosed.slice(0,20).join(', '),'notice'));
  if(r.differences.length){const ul=make('ul');r.differences.slice(0,50).forEach(d=>ul.append(make('li',d.account+' · final '+pair(d.final)+' · inițial '+pair(d.opening))));out.append(ul);if(r.differences.length>50)out.append(make('p','Primele 50 sunt afișate.','mini'))}
  if(!r.ready){out.append(make('p','Pentru salvare, pregătește întâi dosarul anual de mai sus.','notice'));return}
  const why=make('input'),save=make('button','Aprobă reportul','btn');save.type='button';why.maxLength=250;
  if(!r.exact){const l=make('label','Motivul diferențelor');l.append(why);out.append(l)}
  save.onclick=async()=>{save.disabled=true;error.textContent='';try{data=await post('/year-opening',{...input,reason:why.value,dossier_id:data.dossier?.id,version:data.latest?.version||0,confirm:true});if(!root.isConnected)return;out.replaceChildren();show();notify('Reportul a fost salvat.')}catch(e){error.textContent=e.message;save.disabled=false}};
  out.append(save);
 }catch(e){error.textContent=e.message}finally{check.disabled=false}};
 void load();
}
