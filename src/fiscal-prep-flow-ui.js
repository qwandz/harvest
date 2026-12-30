// Shared presentation-only guidance for the accountant's fiscal and payroll
// preparation views. No inferred statutory state or automatic progression.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function prepFlow({steps=['Firmă și perioadă','Pregătește datele','Revizuiește și salvează'],current=0,hint='',context=''}={}){
 const active=Math.max(0,Math.min(steps.length-1,current));
 return '<section class="prep-flow" aria-label="Pașii de lucru"><ol class="prep-flow-steps">'+steps.map((label,i)=>'<li'+(i===active?' aria-current="step"':'')+'><span aria-hidden="true">'+(i+1)+'</span>'+esc(label)+'</li>').join('')+'</ol><div class="prep-flow-next"><div><span>Acum</span><strong>'+esc(hint||steps[active])+'</strong></div>'+(context?'<small>'+esc(context)+'</small>':'')+'</div></section>';
}
export function prepDisclosure(title,html,{open=false,className=''}={}){
 return '<details class="prep-disclosure '+esc(className)+'"'+(open?' open':'')+'><summary>'+esc(title)+'</summary><div class="prep-disclosure-body">'+html+'</div></details>';
}
export function prepContext(clients,client,period=''){
 const firm=clients?.find(c=>String(c.id)===String(client));
 return [firm?.name,period].filter(Boolean).join(' · ');
}
