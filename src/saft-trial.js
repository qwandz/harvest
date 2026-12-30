const fields=[
 ['opening_net','Sold inițial net (debit − credit)'],
 ['total_debit','Rulaj debitor'],['total_credit','Rulaj creditor'],
 ['closing_net','Sold final net (debit − credit)']
];
const modes={
 periodic:'Compară balanța în aceeași monedă și pentru același interval. Concordanța globală poate ascunde diferențe între conturi.',
 assets:'Verifică registrul mijloacelor fixe, identificatorii, intrările, ieșirile și amortizarea. Totalurile registrului contabil nu confirmă secțiunea de active.',
 stocks:'Verifică solicitarea, data inventarului, gestiunile, codurile produselor, unitățile și cantitățile. Totalurile contabile nu confirmă stocurile.'
};
const cents=x=>{
 if(typeof x!=='string'||! /^-?\d{1,20}([.,]\d{1,2})?$/.test(x))throw Error('Completează toate cele patru valori cu maximum două zecimale.');
 const [a,b='']=x.replace('-','').split(/[.,]/);
 return (x.startsWith('-')?-1n:1n)*BigInt(a+b.padEnd(2,'0'));
};
export function trialComparison(r,values){
 const l=r.ledger_control;
 if(r.company_match!==true||r.period_match!==true||r.metadata?.total_segments!==1||
  ['Header','MasterFiles','GeneralLedgerEntries','SourceDocuments'].some(k=>r.metadata?.sections?.[k]!==1)||
  l?.status!=='calculated')throw Error('Control indisponibil. Verifică firma, perioada, segmentarea și cele patru secțiuni structurale.');
 const differences=fields.map(([key,label])=>{
  const entered=cents(values[key]);
  const amount=cents(l[key]?.calculated??l[key])-entered;
  return {label,cents:String(amount)};
 });
 const warnings=['unbalanced_transactions','out_of_period_transactions','unmapped_lines','account_differences'].some(k=>l[k]!==0)||
  ['entry_count','total_debit','total_credit'].some(k=>l[k]?.match!==true)||r.issues?.length>0;
 return {differences,matched:!warnings&&differences.every(x=>x.cents==='0')};
}
export function mountSaftTrial(root,result){
 const section=document.createElement('section');section.className='ss-card';
 section.innerHTML='<h3>Scopul verificării D406</h3><label>Dosar de control<select><option value="">Alege separat</option><option value="periodic">Raportare periodică</option><option value="assets">Active</option><option value="stocks">Stocuri la solicitare</option></select></label><p class="mini">Exercițiu local. Valorile nu sunt salvate.</p><div></div>';
 const select=section.querySelector('select'),body=section.querySelector('div');
 select.onchange=()=>{
  body.replaceChildren();const mode=select.value;if(!mode)return;
  const help=document.createElement('p');help.textContent=modes[mode];body.append(help);
  if(mode!=='periodic')return;
  const inputs={};
  for(const [key,title] of fields){
   const label=document.createElement('label'),input=document.createElement('input');
   input.autocomplete='off';input.type='text';input.maxLength=24;
   label.textContent=title+' · '+(result.ledger_control?.currency||'monedă neconfirmată');label.append(input);body.append(label);inputs[key]=input;
  }
  const out=document.createElement('p');out.setAttribute('role','status');body.append(out);
  function refresh(){
   try{
    const x=trialComparison(result,Object.fromEntries(fields.map(([k])=>[k,inputs[k].value.trim()])));
    out.textContent=(x.matched?'Totalurile coincid.':'Verifică diferențele și controalele din XML.')+' XML minus balanță, în sutimi de unitate monetară · '+x.differences.map(d=>d.label+' '+d.cents).join(' / ');
   }catch(e){out.textContent=e.message}
  }
  for(const input of Object.values(inputs))input.oninput=refresh;
  refresh();
 };
 root.append(section);
}
