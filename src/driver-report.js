const money=cents=>Math.floor(cents/100).toLocaleString('ro-RO')+','+String(cents%100).padStart(2,'0')+' lei';
const line=value=>String(value||'').replace(/[\p{C}\p{Z}]+/gu,' ').trim();
export function driverReport({client,period,device,days,today,requests,obligations}){
 const rows=days.filter(d=>d.date.slice(0,7)===period&&d.date<=today&&d.date>=device.first_day&&(!device.last_day||d.date<=device.last_day));
 if(!rows.length)throw Error('Nu există zile active până la data raportului.');
 const good=rows.filter(d=>d.state==='verified'&&Number.isSafeInteger(d.cents)&&d.cents>=0);
 const unresolved=rows.filter(d=>!good.includes(d)&&d.state!=='inactive');
 const total=good.reduce((sum,d)=>sum+d.cents,0);
 if(!Number.isSafeInteger(total))throw Error('Totalul depășește limita de calcul.');
 const dates=list=>list.map(d=>d.date).join(', ')||'—';
 return [
  'HARVEST CONTA   /   RAPORT LUNAR PENTRU ȘOFER',
  line(client.name)+' · CUI '+line(client.cui),
  'Șofer '+line(device.driver)+' · Aparat '+line(device.serial),
  'Luna '+period+' · Interval acoperit '+rows[0].date+' – '+rows.at(-1).date,
  'Întocmit la '+today+' · Exclusiv pentru aparatul și intervalul de mai sus.',
  '', 'ÎNCASĂRI BRUTE VERIFICATE',
  good.length?money(total)+' · '+good.length+' zile':'Nu sunt disponibile valori verificate.',
  'Totalul brut nu reprezintă profit. Zilele neclarificate nu sunt incluse.',
  ...good.map(d=>d.date+'    '+d.reports+' rap. Z    '+money(d.cents)),
  '', 'ZILE DE CLARIFICAT', dates(unresolved),
  'Zile confirmate ca inactive — '+dates(rows.filter(d=>d.state==='inactive')),
  'O fotografie lipsă nu dovedește lipsa activității.',
  '', 'DOCUMENTE CERUTE DE CABINET',line(requests)||'Nespecificate în acest raport.',
  '', 'OBLIGAȚII COMUNICATE DE CONTABIL',line(obligations)||'Nespecificate în acest raport.',
  '', 'Raport informativ. Pentru lămuriri, contactează cabinetul.'
 ].join('\r\n');
}
export const reportPanel='<details class="z-device"><summary>Raport lunar pentru șofer</summary>'+
 '<p>Scrie doar ce dorești să comunici șoferului. Notele interne nu se exportă. Verifică raportul înainte de descărcare.</p>'+
 '<label class="field">Documente cerute<textarea maxlength="1200" data-requests></textarea></label>'+
 '<label class="field">Obligații comunicate de contabil<textarea maxlength="1200" data-obligations></textarea></label>'+
 '<button type="button" class="btn secondary" data-preview-report>Previzualizează</button><pre style="white-space:pre-wrap;overflow-wrap:anywhere" role="status"></pre>'+
 '<button hidden type="button" class="btn" data-save-report>Descarcă raportul TXT</button></details>';
export function mountReport(root,scope){
 const output=root.querySelector('pre'),save=root.querySelector('[data-save-report]');
 root.oninput=()=>{output.textContent='';save.hidden=true};
 root.querySelector('[data-preview-report]').onclick=()=>{
  save.hidden=true;
  try{
   output.textContent=driverReport({...scope,requests:root.querySelector('[data-requests]').value,obligations:root.querySelector('[data-obligations]').value});
   save.hidden=false;
  }catch(e){output.textContent=e.message}
 };
 save.onclick=()=>{
  if(save.hidden||!root.isConnected)return;
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob(['\uFEFF',output.textContent],{type:'text/plain;charset=UTF-8'}));
  a.href=url;a.download='Raport-Z-'+scope.period+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
 };
}
