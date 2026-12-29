import test from 'node:test';import assert from 'node:assert/strict';
import {HERO_PREFIX,HERO_SUFFIX,HERO_COMPLETE,landingHTML,animateHeadline,PUBLIC_ROUTES,FEATURE_GROUPS,marketingTitle,signupHTML} from '../src/landing.js';
test('Harvest Conta wordplay continues the name rather than adding a separate tagline',()=>{
 assert.equal(HERO_PREFIX,'Harvest conta');
 assert.equal(HERO_SUFFIX,'bilitate fără hârtii.');
 assert.equal(HERO_COMPLETE,'Harvest contabilitate fără hârtii.');
 const markup=landingHTML(()=>'',false);
 assert.match(markup,/class="wordplay-live"[^>]*><strong class="wordplay-brand">Harvest conta<\/strong><span class="wordplay-suffix"><span id="market-type-text">bilitate fără hârtii\.<\/span>/);
 assert.match(markup,/aria-label="Harvest contabilitate fără hârtii\."/);
 assert.match(markup,/#inscriere/);
});
test('reduced motion displays only the completed suffix and hides the cursor',()=>{
 const previous=globalThis.window;globalThis.window={matchMedia:()=>({matches:true})};
 const title={textContent:''},caret={hidden:false};
 try { animateHeadline({querySelector:q=>q==='#market-type-text'?title:caret});assert.equal(title.textContent,HERO_SUFFIX);assert.equal(caret.hidden,true); }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});
test('public catalogue describes shipped workflow groups without advertising unverified commercial features',()=>{
 const html=PUBLIC_ROUTES.map(r=>landingHTML(()=>'',false,r)).join('');
 for(const label of ['Scanare din telefon','Calendar rapoarte Z','șabloane și termene','import CSV','Portal client și corecturi','Echipă și permisiuni','MT940','Reconciliere bancară flexibilă','Registru clienți și furnizori','Scadențe și fișe parteneri','Curs valutar BNR','Jurnal intern de numerar','Estimări comerciale non-fiscale','Catalog produse și servicii','Contracte și estimări repetate','exemplu fictiv fără salvare','uita mapările cabinetului','CSV UTF-8','Gestiune stocuri','Centre de cost și bugete','Sorted · România','Dosar taxi și transport','Bunuri și vehicule','Declarații și recipise','Validare declarații ANAF','15 coduri oficial documentate','Validarea reală necesită activare autorizată','Prioritățile lunii','Biroul de lucru zilnic','Planul cabinetului și jurnalul de timp','Analiză exporturi contabile · Harvest AI','Registru istoric privat','Coada declarațiilor','Profiluri de declarații','Plan de conturi de lucru','Ciorne de note contabile','istoricul versiunilor','FGO și Oblio','CIEL','2FA opțional','jurnal de activitate','Proiecte și angajamente interne','Modele de pași și jaloane','Buget și timp pe proiect','Revizuire lunară de calitate','Comenzi clienți de lucru','Liste private de prețuri','Propuneri de plată pentru verificare','Relații și solicitări noi','Planuri de tranșe pentru facturi','Scenarii de flux de numerar','Comparații valutare de lucru','Confirmări de sold parteneri','Loturi și termene de expirare','Repartizarea costurilor accesorii','Custodia și predarea bunurilor','Kilometraj și consum vehicule','Compararea ofertelor furnizorilor','Angajamente de cumpărare','Recepții declarate și diferențe','Control comandă–recepție–factură','Șabloane pentru spațiul de lucru','Cabinet de avocatură','Administrare afacere','Stadiu pilot','nu se emit facturi','Conexiunile reale'])assert.ok(html.includes(label),label);
 assert.equal((html.match(/class="market-feature-group"/g)||[]).length,5);
 assert.equal(FEATURE_GROUPS.reduce((n,g)=>n+g[3].length,0),135);
 assert.match(html,/href="#inscriere"/);assert.match(landingHTML(()=>'',true),/href="#cabinet"/);
});

test('multi-page navigation exposes all product modules without rendering a marathon homepage',()=>{
 const home=landingHTML(()=>'',false);
 assert.equal((home.match(/class="market-module-card /g)||[]).length,5);
 assert.equal((home.match(/class="market-feature-group"/g)||[]).length,0);
 const productRoutes=PUBLIC_ROUTES.filter(r=>r.startsWith('#produs-'));
 for(const route of PUBLIC_ROUTES){const page=landingHTML(()=>'',true,route);assert.ok(page.includes('data-market-route="'+route+'"'));assert.match(page,/href="#cabinet"/);for(const r of PUBLIC_ROUTES)assert.ok(page.includes('href="'+r+'"'),r);assert.match(page,/aria-controls="market-navigation"/);assert.ok(marketingTitle(route).includes('Harvest Conta'));}
 productRoutes.forEach((route,index)=>{const page=landingHTML(()=>'',false,route);assert.equal((page.match(/<article data-market-reveal>/g)||[]).length,FEATURE_GROUPS[index][3].length);for(const card of FEATURE_GROUPS[index][3])assert.ok(page.includes(card[1]));assert.match(page,/Stadiu pilot/);assert.ok(!page.includes('market-wordplay'));});
 assert.match(landingHTML(()=>'',false,'#preturi'),/50(?: <span>lei \/ lună| lei\/lună)/);
 assert.match(landingHTML(()=>'',false,'#intrebari'),/Pot emite facturi/);
 assert.match(signupHTML(()=>''),/name="pilot_ack" required/);
});

test('signup presents exactly three reversible choices with accountant default and no choices for an existing signed-in user',()=>{const html=signupHTML(()=>'',{});assert.equal((html.match(/name="workspace_preset"/g)||[]).length,3);assert.match(html,/name="workspace_preset" value="accountant" checked required/);assert.match(html,/value="law" required/);assert.match(html,/value="business" required/);assert.match(html,/toate instrumentele rămân disponibile/i);assert.doesNotMatch(signupHTML(()=>'',{loggedIn:true}),/name="workspace_preset"/);});
