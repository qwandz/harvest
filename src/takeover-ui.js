import {PART_FIELDS,readList,guess,inOrder,convert,layout,program} from './takeover-columns.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const lei=n=>new Intl.NumberFormat('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100)+' lei';
const PARTS=[['balance','Balanța','cont; sold debitor; sold creditor','401;0;700,00',true],['partners','Solduri pe parteneri','cont; CUI; denumire; sold debitor; sold creditor','401;12345678;Furnizor SRL;0;700,00'],['open','Documente neachitate','cont; CUI; număr; data; scadența; suma rămasă','401;12345678;F 10;05.11.2026;05.12.2026;700,00'],['assets','Mijloace fixe','cont; cod; denumire; valoare; cont amortizare; amortizare','2131;U1;Utilaj;12.000,00;2813;2.000,00']];
const PROGRAMS=['SAGA C','SAGA PS','SAGA WEB','CIEL','WinMENTOR','Nexus ERP','NextUp ERP','SmartBill Conta','SeniorERP'];
const STATE={draft:'Ciornă',approved:'Aprobată',discarded:'Anulată'};
/** Take over one firm: paste or load four lists, see every gap, approve once. */
export function mountTakeover(root,{api,post,clients,notify=()=>{},month}){
 let client='',data=null,epoch=0,gone=false;const box=make('section',undefined,'panel mf mf-tools'),head=make('header',undefined,'panelhead'),body=make('div',undefined,'section'),firm=make('select'),out=make('div');
 const field=(l,n)=>{const x=make('label',l);x.append(n);return x},button=(t,fn,cls='btn secondary')=>{const b=make('button',t,cls);b.type='button';b.onclick=fn;return b};
 for(const [v,t] of [['','Alege firma'],...clients.map(c=>[c.id,c.name])]){const o=make('option',t);o.value=v;firm.append(o)}
 const pick=make('div',undefined,'flex wrap');pick.append(field('Firmă',firm));head.append(make('h2','Preia o firmă din alt program'));body.append(pick,out);box.append(head,body);root.replaceChildren(box);
 firm.onchange=()=>{client=firm.value;void load()};const live=n=>!gone&&n===epoch&&root.isConnected,fail=e=>{const p=make('p',e.message,'error');p.setAttribute('role','alert');return p};
 async function load(){const n=++epoch;out.replaceChildren();if(!client)return;out.append(make('p','Se încarcă…','mini'));try{const r=await api('/takeover?client='+encodeURIComponent(client));if(live(n)){data=r;draw()}}catch(e){if(live(n))out.replaceChildren(fail(e))}}
 const report=r=>{const d=make('div');d.append(make('p',r.counts.accounts+' conturi · '+r.counts.partners+' parteneri · '+r.counts.open+' documente · '+r.counts.assets+' mijloace fixe · total '+lei(r.total)));
  d.append(make('p',r.issues.length?(r.issues.length===1?'1 diferență':r.issues.length+' diferențe'):'Toate totalurile coincid.',r.issues.length?'notice':''));
  for(const i of r.issues.slice(0,60)){const x=make('div',undefined,'mf-row'),t=make('div');t.append(make('b',i.text));x.append(t);if(i.difference!==null)x.append(make('span',(i.difference<0?'−':'+')+lei(Math.abs(i.difference)),'pill amber'));d.append(x)}if(r.issues.length>60)d.append(make('p','Primele 60 sunt afișate.','mini'));return d};
 function draw(){
  const c=data.current,n=epoch;out.replaceChildren();
  if(c){
   out.append(make('h3',STATE[c.state]+' · închisă până la '+c.period+' · din '+c.source),report(c));if(c.reason)out.append(make('p','Motiv: '+c.reason));
   if(c.state==='draft'){
    const why=make('input'),err=make('p',undefined,'error'),acts=make('div',undefined,'flex wrap');err.setAttribute('role','alert');why.maxLength=250;if(c.issues.length)out.append(field('De ce accepți diferențele',why));
    const decide=(act,text)=>async e=>{err.textContent='';for(const b of acts.children)b.disabled=true;try{const r=await post('/takeover/'+act,{client,id:c.id,reason:why.value,confirm:true});if(!live(n))return;data=r;notify(text);draw()}catch(x){if(live(n)){err.textContent=x.message;for(const b of acts.children)b.disabled=false}}};
    acts.append(button('Aprobă preluarea',decide('approve','Preluarea a fost aprobată.'),'btn'),button('Anulează ciorna',decide('discard','Ciorna a fost anulată.')));out.append(err,acts,make('p','După aprobare, datele preluate nu se mai schimbă.','mini'));
   }
   if(c.state==='approved'){history();return}
  }
  const wrap=make(c?'details':'div');if(c)wrap.append(make('summary','Încarcă din nou'));
  const f=make('form'),x={},err=make('p',undefined,'error'),res=make('div'),grid=make('div',undefined,'mf-sheet');err.setAttribute('role','alert');
  // A list in another order gets one line of choices under it; the original text stays as pasted.
  const maps={};
  function look(k){
   const m=maps[k],text=x[k].value;m.box.replaceChildren();m.list=null;m.fixed={};if(!text.trim()||inOrder(k,text))return;
   try{m.list=readList(text)}catch(e){m.box.append(fail(e));return}
   const known=data.layouts.find(l=>l.part===k&&l.program===program(x.source.value));m.columns=guess(k,m.list.labels,known?.columns);
   const pick=make('div',undefined,'takeover-map-grid'),said=make('p',undefined,'mini');said.setAttribute('role','status');
   const tell=()=>{try{const r=convert(k,m.list,m.columns,m.fixed);said.textContent=r.count+(r.count===1?' rând citit':' rânduri citite')+(r.skipped.length?' · '+r.skipped.length+' fără cont, lăsate deoparte: '+r.skipped.slice(0,2).join('; '):'')+(r.folded.length?' · '+(r.folded.length===1?'1 cont sintetic înlocuit de analiticele lui':r.folded.length+' conturi sintetice înlocuite de analiticele lor'):'')+(r.unequal.length?' · Sinteticul nu este egal cu analiticele: '+r.unequal.slice(0,4).join(', '):'')}catch(e){said.textContent=e.message}};
   for(const [key,name,kind,must] of PART_FIELDS[k]){const s=make('select'),l=field(name+(must?'':' (opțional)'),s);for(const [v,t] of [['-1',kind==='account'?'Un cont pentru toate':'Alege coloana'],...m.list.labels.map((h,i)=>[String(i),h||'Coloana '+(i+1)])]){const o=make('option',t);o.value=v;s.append(o)}s.value=String(m.columns[key]);pick.append(l);
    let one=null;if(kind==='account'){one=make('input');one.placeholder=key==='account'?'401':'2813';one.maxLength=30;one.setAttribute('aria-label',name+' pentru toate rândurile');one.hidden=m.columns[key]>=0;one.oninput=()=>{m.fixed[key]=one.value.trim();tell()};l.append(one)}
    s.onchange=()=>{m.columns={...m.columns,[key]:Number(s.value)};if(one)one.hidden=Number(s.value)>=0;tell()}}
   m.box.append(make('p',known?'Coloane recunoscute de la preluarea anterioară.':'Verifică ce coloană este fiecare:'),pick,said);tell();
  }
  const input=(name,label,type,value='')=>{const i=make('input');i.type=type;i.value=value;i.required=true;x[name]=i;grid.append(field(label,i))};input('source','Programul vechi','text','SAGA C');{const l=make('datalist');l.id='takeover-programs';for(const p of PROGRAMS){const o=make('option');o.value=p;l.append(o)}x.source.setAttribute('list',l.id);grid.append(l)}input('period','Ultima lună închisă','month',month);input('control','Total debitor din program, lei','text');x.source.maxLength=80;f.append(grid);
  for(const [k,label,columns,sample,must] of PARTS){const a=make('textarea'),file=make('input');a.rows=4;a.required=!!must;a.spellcheck=false;a.placeholder=sample;file.type='file';file.accept='.csv,.txt,text/csv,text/plain';file.setAttribute('aria-label',label+': alege fișierul CSV');
   file.onchange=async()=>{const p=file.files[0];if(!p)return;err.textContent='';if(p.size>400000){err.textContent='Fișierul este prea mare. Maximum 400 KB.';return}const raw=await p.arrayBuffer();let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(raw)}catch{t=new TextDecoder('windows-1250').decode(raw)}a.value=t;res.replaceChildren();look(k)};
   const map=make('div',undefined,'takeover-map');maps[k]={box:map,list:null,columns:null,fixed:{},label};a.addEventListener('input',()=>look(k));
   x[k]=a;f.append(field(label+(must?'':' (dacă există)'),a),make('p','Copiază tabelul din Excel cu tot cu titluri. Sau direct: '+columns,'mini'),file,map)}
  x.source.addEventListener('change',()=>{for(const [k] of PARTS)if(maps[k].list)look(k)});
  const go=make('button','Verifică totalurile','btn');go.type='submit';f.append(err,go,res);f.oninput=()=>res.replaceChildren();wrap.append(f);out.append(wrap);
  f.onsubmit=async e=>{e.preventDefault();err.textContent='';go.disabled=true;const v=Object.fromEntries(Object.entries(x).map(([k,i])=>[k,i.value]));try{v.layouts={};for(const [k,m] of Object.entries(maps))if(m.list){try{v[k]=convert(k,m.list,m.columns,m.fixed).text}catch(q){throw Error(m.label+': '+q.message)}const l=layout(k,m.list.labels,m.columns);if(l)v.layouts[k]=l}const r=await post('/takeover/preview',{client,...v});if(!live(n))return;res.replaceChildren(report(r),button('Salvează ciorna',async ev=>{ev.target.disabled=true;try{const s=await post('/takeover',{client,...v,version:data.version,confirm:true});if(!live(n))return;data=s;notify('Ciorna a fost salvată.');draw()}catch(q){if(live(n)){err.textContent=q.message;ev.target.disabled=false}}},'btn'))}catch(q){if(live(n))err.textContent=q.message}finally{go.disabled=false}};
  history();
 }
 function history(){if(data.history.length<2)return;const d=make('details');d.append(make('summary','Istoric · '+data.history.length));for(const h of data.history)d.append(make('p','Versiunea '+h.version+' · '+STATE[h.state]+' · '+h.period+' · '+h.source+(h.reason?' · '+h.reason:''),'mini'));out.append(d)}
 return ()=>{gone=true;epoch++};
}
