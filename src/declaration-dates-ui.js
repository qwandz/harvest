import {decemberCandidate,procedureSource} from './declaration-dates.js';

export function bindDeclarationDates(form,prev,{field,select}){
 const box=document.createElement('details'),summary=document.createElement('summary'),info=document.createElement('p'),fields=document.createElement('div');
 summary.textContent='Dată XML, plată și țintă internă';
 fields.className='section';
 fields.innerHTML=field('nominal','Data nominală din XML, dacă există',prev?.nominal||'','date')+
  field('payment','Termen de plată verificat, dacă se aplică',prev?.payment||'','date')+
  field('target','Țintă internă de depunere',prev?.target||'','date')+
  select('scope','Regula confirmată',[['manual','Termene verificate manual'],['filing','Art. 155 alin. (2) · declarare'],['payment','Art. 155 alin. (2) · plată'],['both','Art. 155 alin. (2) · declarare și plată'],['exception','Derogare documentată']],prev?.scope||'manual')+
  field('closed','Alte zile nelucrătoare confirmate (AAAA-LL-ZZ, separate prin virgulă)',prev?.closed?.join(', ')||'','text','maxlength="370"')+
  field('basis','Act, articol și sursă',prev?.basis||'','text','maxlength="180"')+
  '<a href="'+procedureSource+'" class="linktext" target="_blank" rel="noopener">Codul de procedură fiscală · art. 155 alin. (2)</a>';
 info.className='notice';info.setAttribute('role','status');
 box.append(summary,fields,info);form.elements.due_date.closest('.field').after(box);
 const read=()=>{
  const {nominal,payment,target,scope,closed,basis}=form.elements;
  return {nominal:nominal.value||null,payment:payment.value||null,target:target.value||null,scope:scope.value,closed:closed.value.split(',').map(x=>x.trim()).filter(Boolean),basis:basis.value};
 };
 function update(){
  const x=read(),candidate=decemberCandidate(x.nominal,x.closed);
  const special=['filing','payment','both'].includes(x.scope);
  form.elements.closed.closest('.field').hidden=!special;
  if(!special)form.elements.closed.value='';
  info.textContent=special?(candidate?'Propunere orientativă · '+candidate+'. Verifică zilele nelucrătoare și domeniul de aplicare înainte de confirmare.':'Verifică dacă obligația administrată central are termenul nominal la 25 decembrie.'):'Datele se transcriu din sursele confirmate. Nu modificăm XML-ul și nu deducem plata din depunere.';
 }
 fields.oninput=update;update();
 box.open=!!prev?.nominal||!!prev?.payment||!!prev?.target||prev?.scope==='exception';
 return read;
}
export function dateSummary(r){
 const d=r.calendar;
 return d?'XML · '+(d.nominal||'—')+' · Plată · '+(d.payment||'—')+' · Țintă internă · '+(d.target||'—')+(d.basis?' · '+d.basis:'')+' · '+(d.release||'Versiune de verificat manual')+(r.release_status==='review'?' · Revizuire necesară, pachetul s-a schimbat':''):'';
}
