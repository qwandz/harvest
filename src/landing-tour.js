// One month played with the real screens of the app, and what works with which program.
// "mode" repeats the connection catalogue of the app; a test keeps the two identical.
export const COMPATIBILITY=Object.freeze([
 ['saga-desktop','SAGA C / PS','Fișiere XML','Facturile aprobate ajung într-un folder ales de tine. Importul îl faci tu în SAGA.',''],
 ['saga','SAGA WEB','Cheie API · cabinet','Trimitere cu cheia cabinetului, după confirmarea ta.',''],
 ['anaf','ANAF RO e-Factura','OAuth · cabinet','Citește facturile firmelor la care certificatul tău are drepturi în SPV.','Cere autorizarea cabinetului'],
 ['declarations','Declarații ANAF / DUKIntegrator','Fișiere · portal','D300 se completează din facturile aprobate. Validarea, semnarea și depunerea rămân la tine.',''],
 ['bank','Bănci · extrase și reconciliere','Import fișiere','Extrase CSV, CAMT și MT940. Harvest nu se conectează la bancă și nu face plăți.',''],
 ['provider-fgo','FGO','Cheie API · citire','Previzualizează facturile emise.',''],
 ['provider-oblio','Oblio','Cheie API · citire','Previzualizează facturile emise.',''],
 ['provider-smartbill','SmartBill','Cheie API · citire','Verifică accesul și cotele TVA din cont.',''],
 ['provider-ciel','CIEL','Fișiere / portal','Fără conexiune directă. Lucrezi cu fișierele exportate.','Fără conexiune directă'],
 ['provider-winmentor','WinMENTOR','Fișiere / portal','Fără conexiune directă. Lucrezi cu fișierele exportate.','Fără conexiune directă']
]);
// Screens: node scripts/landing-screens.mjs. "tap" is where the finger lands, in % of the screen.
export const TOUR=Object.freeze([
 ['foto','Clientul fotografiază','Bonuri, facturi, rapoarte Z. Unul după altul, direct din telefon.',[50,95]],
 ['aprobare','Tu aprobi','Harvest verifică facturile și le adună de la toate firmele. Tu confirmi o singură dată.',[27,75]],
 ['declaratie','D300 se completează','Sumele vin din facturile aprobate. Le verifici înainte să creezi declarația.',[79,35]],
 ['saga','Luna pleacă spre SAGA','Un fișier pentru fiecare firmă, gata de import.',[44,83]],
 ['finantari','Vezi ce finanțări se potrivesc','Câteva întrebări scurte despre firmă, apoi dosarul pregătit pas cu pas.',[26,72]],
 ['ai','Întrebi Harvest AI','Despre lege, despre o firmă sau despre ce ai de făcut azi.',[80,73]]
]);
export const tourHTML=()=>'<section class="market-section market-tour" id="cum-arata"><div class="market-section-head"><span class="market-kicker">HARVEST ÎN ACȚIUNE</span><h2>O lună de lucru, pe un singur ecran.</h2><p>De la primul bon până la SAGA.</p></div><div class="tour" data-tour><div class="tour-stage"><div class="tour-phone">'+TOUR.map(([id,title,,tap],i)=>'<figure class="tour-shot'+(i?'':' is-on')+'"'+(i?' aria-hidden="true"':'')+' style="--x:'+tap[0]+'%;--y:'+tap[1]+'%"><img src="/ecrane/'+id+'.webp" width="640" height="1313" alt="Ecran din Harvest: '+title+'" loading="lazy" decoding="async"><i class="tour-tap" aria-hidden="true"></i></figure>').join('')+'</div></div><div class="tour-side"><p class="tour-caption" aria-hidden="true"><b>'+TOUR[0][1]+'</b><span>'+TOUR[0][2]+'</span></p><ol class="tour-steps">'+TOUR.map(([,title,text],i)=>'<li><button type="button" data-tour-step="'+i+'"'+(i?'':' aria-current="step"')+'><b>'+title+'</b><span>'+text+'</span><i aria-hidden="true"></i></button></li>').join('')+'</ol><button type="button" class="tour-pause" data-tour-pause>Oprește</button></div></div></section>';
const STAY=4200;
/** Plays while it is on screen. Choosing a step, pausing or asking the system for less motion stops it. */
export function mountTour(root,{stay=STAY}={}){
 const box=root.querySelector('[data-tour]');if(!box)return;
 const shots=[...box.querySelectorAll('.tour-shot')],steps=[...box.querySelectorAll('[data-tour-step]')],pause=box.querySelector('[data-tour-pause]'),caption=box.querySelector('.tour-caption');let at=0,timer=0,wanted=!matchMedia('(prefers-reduced-motion: reduce)').matches,seen=false;
 box.style.setProperty('--stay',stay+'ms');
 const show=n=>{at=(n+shots.length)%shots.length;shots.forEach((s,i)=>{s.classList.toggle('is-on',i===at);if(i===at)s.removeAttribute('aria-hidden');else s.setAttribute('aria-hidden','true')});steps.forEach((s,i)=>{if(i===at)s.setAttribute('aria-current','step');else s.removeAttribute('aria-current')});caption.firstChild.textContent=TOUR[at][1];caption.lastChild.textContent=TOUR[at][2]};
 const run=()=>{clearTimeout(timer);const on=wanted&&seen;box.classList.toggle('is-playing',on);pause.textContent=wanted?'Oprește':'Pornește';if(on)timer=setTimeout(()=>{if(!box.isConnected)return;show(at+1);run()},stay)};
 steps.forEach((s,i)=>{s.onclick=()=>{wanted=false;show(i);run()}});pause.onclick=()=>{wanted=!wanted;run()};
 if('IntersectionObserver' in window)new IntersectionObserver(e=>{seen=e.at(-1).isIntersecting;run()},{threshold:.35}).observe(box.querySelector('.tour-stage'));else{seen=true;run()}
}
export const compatibilityHTML=()=>'<section class="market-section market-compat" id="compatibilitate"><div class="market-section-head"><span class="market-kicker">COMPATIBILITATE</span><h2>Ce merge cu programele tale.</h2><p>Lucrezi mai departe în programul tău. Harvest îi pregătește datele.</p></div><ul>'+COMPATIBILITY.map(([,name,mode,text,stage])=>'<li><div><b>'+name+'</b><small>'+mode+'</small></div><p>'+text+'</p>'+(stage?'<span class="market-stage">'+stage+'</span>':'')+'</li>').join('')+'</ul><p class="market-limits"><b>Ce nu face Harvest:</b> nu depune declarații, nu emite facturi, nu face plăți și nu înlocuiește contabilul.</p></section>';
