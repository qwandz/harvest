// Only confirmed outgoing numbers. Gaps may be outside this selected subset.
function parse(value){
 const m=typeof value==='string'&&value.trim().toUpperCase().match(/^([^\r\n]{0,48}?)([0-9]{1,15})$/u);
 if(!m||/\d$/.test(m[1]))return null;
 return [m[1].trim(),BigInt(m[2])];
}
export function invoiceSeries(candidates,selected,cancellations='',receipts=''){
 const entries=new Map(),issues=[],summary=[],ids=new Set(selected);
 function add(value,status){
  const pair=parse(value);
  if(!pair){issues.push('Număr de verificat manual · '+String(value??'lipsă'));return}
  const [prefix,n]=pair,series=entries.get(prefix)??new Map();
  if(series.has(n))issues.push('Număr repetat sau anulat și facturat · '+value);
  else series.set(n,status);
  entries.set(prefix,series);
 }
 for(const x of candidates)if(ids.has(x.id)&&x.direction==='sale')add(x.number,'issued');
 const lines=value=>value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 for(const n of lines(cancellations))add(n,'cancelled');
 const seenBills=new Set(),seenReceipts=new Set();
 for(const item of lines(receipts)){
  const [invoice,receipt,...extra]=item.split('|').map(x=>x.trim().toUpperCase()),pair=parse(invoice);
  if(!receipt||extra.length||!pair||entries.get(pair[0])?.get(pair[1])!=='issued'){
   issues.push('Asociere bon fără factură confirmată sau format greșit · '+item);continue;
  }
  const key=JSON.stringify([pair[0],String(pair[1])]);
  if(seenBills.has(key)||seenReceipts.has(receipt))issues.push('Verifică asocierea repetată · '+item);
  seenBills.add(key);seenReceipts.add(receipt);
 }
 for(const [prefix,series] of entries){
  const numbers=[...series.keys()].sort((a,b)=>a<b?-1:a>b?1:0),label=prefix||'Fără serie';
  const cancelled=[...series.values()].filter(x=>x==='cancelled').length;
  for(let i=1;i<numbers.length;i++)if(numbers[i]>numbers[i-1]+1n)
   issues.push(label+' · interval neexplicat în selecție '+(numbers[i-1]+1n)+'–'+(numbers[i]-1n));
  summary.push(label+' · '+numbers[0]+'–'+numbers.at(-1)+' · emise '+(series.size-cancelled)+' · anulate '+cancelled);
 }
 return {issues,summary,pairs:seenBills.size};
}
