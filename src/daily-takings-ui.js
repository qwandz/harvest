const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const lei=n=>new Intl.NumberFormat('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100)+' lei',ro=d=>d.split('-').reverse().join('.');
/** One month: till reports against cash, card terminal, bank and platform payouts. */
export function mountDailyTakings(root,{api,clients,month:current}){
 let client='',month=current,epoch=0,gone=false;const box=make('section',undefined,'panel mf mf-tools'),head=make('header',undefined,'panelhead'),body=make('div',undefined,'section'),pick=make('div',undefined,'flex wrap'),out=make('div'),firm=make('select'),at=make('input');
 head.append(make('h2','Încasările lunii'));for(const [v,t] of [['','Alege firma'],...clients.map(c=>[c.id,c.name])]){const o=make('option',t);o.value=v;firm.append(o)}at.type='month';at.value=month;
 const field=(l,n)=>{const x=make('label',l);x.append(n);return x};pick.append(field('Firmă',firm),field('Luna',at));body.append(pick,out);box.append(head,body);root.replaceChildren(box);
 firm.onchange=()=>{client=firm.value;void load()};at.onchange=()=>{if(at.value){month=at.value;void load()}};
 const row=(title,lines,state)=>{const r=make('div',undefined,'mf-row'),t=make('div');t.append(make('b',title));for(const l of lines)t.append(make('small',l));r.append(t);if(state)r.append(make('span',state[0],'pill '+state[1]));return r};
 const gap=(n,ok)=>n===0?[ok,'green']:[(n>0?'+':'−')+lei(Math.abs(n)),'amber'];
 async function load(){
  const n=++epoch;out.replaceChildren();if(!client)return;out.append(make('p','Se încarcă…','mini'));
  try{const r=await api('/daily-takings?'+new URLSearchParams({client,period:month}));if(gone||n!==epoch||!root.isConnected)return;draw(r)}catch(e){if(!gone&&n===epoch){const p=make('p',e.message,'error');p.setAttribute('role','alert');out.replaceChildren(p)}}
 }
 function draw(r){
  const t=r.totals;out.replaceChildren();
  if(!r.days.length&&!r.platforms.length&&!r.payouts.length&&!r.skipped.length){out.append(make('p','Nu există rapoarte Z aprobate, numerar, extrase sau deconturi în această lună.'));return}
  if(t.z||t.cash||t.pos){
   const split=r.days.every(d=>d.split);
   out.append(row('Numerar',['Rapoarte Z '+lei(t.z_cash)+' · jurnal de numerar '+lei(t.cash)],split?gap(t.cash-t.z_cash,'Corect'):['Z fără defalcare','amber']));
   out.append(row('Card',['Rapoarte Z '+lei(t.z_card)+' · POS '+lei(t.pos)],split?gap(t.pos-t.z_card,'Corect'):['Z fără defalcare','amber']));
   out.append(row('Card în bancă',['Posibile viramente POS: '+t.bank_rows+' · '+lei(t.bank_card),t.card_open>0?'Rămas '+lei(t.card_open)+': comision sau bani încă pe drum':t.card_open<0?'Banca are '+lei(-t.card_open)+' în plus: verifică lunile vecine':'']));
  }
  for(const p of r.platforms)out.append(row(p.channel+' · '+p.reference,['Vânzări '+lei(p.sales)+' (brut '+lei(p.gross)+', retururi '+lei(p.refunds)+')','Comisioane '+lei(p.fees)+' · de virat '+lei(p.net)+(p.bank===null?'':' · în bancă '+lei(p.bank))],p.difference===null?['Nelegat de bancă','amber']:gap(p.difference,'Corect')));
  if(r.platforms.length)out.append(make('p','Venitul este valoarea vânzărilor. Suma virată de platformă nu se mai adaugă o dată.','notice'));
  if(r.skipped.length)out.append(make('p',r.skipped.length+(r.skipped.length===1?' raport Z nu este inclus':' rapoarte Z nu sunt incluse')+': neaprobat, dublat sau cu date neclare.','notice'));
  const fold=(title,items)=>{const d=make('details');d.append(make('summary',title));for(const x of items)d.append(x);out.append(d)};
  if(r.days.length)fold('Pe zile · '+r.days.filter(d=>d.cash_difference||d.pos_difference||!d.split).length+' cu diferențe',r.days.map(d=>row(ro(d.date),['Z '+lei(d.z)+' · numerar '+lei(d.z_cash)+' / '+lei(d.cash)+' · card '+lei(d.z_card)+' / '+lei(d.pos)],!d.z?['Fără raport Z','amber']:!d.split?['Z fără defalcare','amber']:d.cash_difference||d.pos_difference?['De verificat','amber']:['Corect','green'])));
  if(r.payouts.length)fold('Viramente POS găsite în extrase',r.payouts.map(p=>row(ro(p.date)+' · '+lei(p.cents),[p.description])));
 }
 return ()=>{gone=true;epoch++};
}
