// Accountant intake presentation over the existing /documents upload queue.
// No secondary storage, new approval mechanism, or client portal dependency.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function validIntakeContext({client,period,kind},clients,kinds){
 return typeof client==='string'&&clients.some(c=>c.id===client)&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(period)&&Object.hasOwn(kinds,kind);
}
export function accountantIntakePage(form,{clientCount,icon,addClientButton,documentsButton}){
 const step=(n,title,copy)=>'<li><span class="intake-step-number">'+n+'</span><div><strong>'+title+'</strong><small>'+copy+'</small></div></li>';
 return '<div class="accountant-intake"><header class="intake-hero"><div><span class="eyebrow">CABINET · ACTE PRIMITE</span><h1>Recepție acte la cabinet</h1><p>Bonuri, facturi, rapoarte Z și alte acte primite pe hârtie sau prin fișiere. Încarcă-le în dosarul firmei, chiar dacă aceasta nu folosește portalul.</p></div><span class="intake-hero-icon" aria-hidden="true">'+icon('camera')+'</span></header><ol class="intake-steps" aria-label="Fluxul de recepție">'+step('01','Alege firma','Identifică dosarul și luna actelor.')+step('02','Adaugă acte','Fotografii, scanări sau fișiere în lot.')+step('03','Verifică actele','Originalele intră în lista de verificare.')+'</ol>'+(clientCount?form:'<section class="panel intake-empty"><h2>Adaugă mai întâi o firmă</h2><p>Nu ai nevoie de o invitație în portal. Este suficient să ai firma în portofoliul cabinetului.</p>'+addClientButton+'</section>')+'<div class="intake-footer">Actele primite intră în același dosar digital și în fluxul normal de verificare. Nu se aprobă și nu se înregistrează contabil automat. '+documentsButton+'</div></div>';
}
export function intakeBatchSummary({sent,duplicates,unread,remaining,discarded=0}){
 return sent+' încărcate · '+duplicates+' deja existente'+(unread?' · '+unread+' necesită citire manuală':'')+(remaining?' · '+remaining+' netrimise':'')+(discarded?' · '+discarded+' eliminate din lot':'');
}
export function intakeResultHTML({sent,duplicates,unread,remaining,discarded=0,firm,period,client,documents=[]}){
 const list=documents.slice(0,60).map(d=>'<li><span>'+esc(d.name)+'</span><button type="button" class="btn secondary small" data-act="review:'+esc(d.id)+'">Verifică</button></li>').join('');
 return '<h2>'+(remaining?'Unele acte mai trebuie trimise':'Lot procesat')+'</h2><p class="intake-result-context">'+esc(firm)+' · '+esc(period)+'</p><p role="status">'+esc(intakeBatchSummary({sent,duplicates,unread,remaining,discarded}))+'</p>'+(remaining?'<p>Fișierele netrimise au rămas în listă. Corectează sau reîncearcă; dosarul și luna rămân aceleași.</p>':'<p>Originalele nou încărcate sunt în dosarul firmei, pentru verificare. Dublurile nu au fost încărcate din nou.</p>'+(discarded?'<p>Actele eliminate din listă nu au fost încărcate.</p>':'')+(list?'<ul class="intake-result-list">'+list+'</ul>':'')+'<div class="intake-result-actions"><button type="button" class="btn" data-act="intake-review:'+esc(client)+'">Deschide lista de verificare</button><button type="button" class="btn secondary" data-act="intake-next">Recepționează alt lot</button></div>');
}
