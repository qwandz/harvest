import test from 'node:test';
import assert from 'node:assert/strict';
import {ALL_PLANS,FREE_PLAN,PILOT,PLAN_IDS,LAUNCH_OFFER,includesPlanFeature,launchOfferActive,launchEligible,offerPriceBani,priceInLei,signupPlanRoute} from '../src/plans.js';
import {FEATURE_MINIMUM_PLAN} from '../src/plan-feature-map.js';
import {FEATURE_GROUPS,signupHTML,landingHTML} from '../src/landing.js';
import {pricingHTML,offerBanner,planContextText,planChoiceHTML} from '../src/pricing-ui.js';
test('all shipped public feature entries have exactly one cumulative commercial tier',()=>{
 const names=FEATURE_GROUPS.flatMap(g=>g[3].map(c=>c[1]));
 assert.equal(names.length,135);assert.equal(new Set(names).size,names.length);
 assert.deepEqual([...Object.keys(FEATURE_MINIMUM_PLAN)].sort(),[...names].sort());
 for(const n of names){const min=FEATURE_MINIMUM_PLAN[n];assert.ok(PLAN_IDS.includes(min));for(const plan of PLAN_IDS)assert.equal(includesPlanFeature(plan,min),PLAN_IDS.indexOf(plan)>=PLAN_IDS.indexOf(min));}
 assert.equal(FREE_PLAN.clients,PILOT.clients);assert.equal(FREE_PLAN.price,0);
 const html=pricingHTML(FEATURE_GROUPS,'2027-01-12');for(const n of names)assert.ok(html.includes(n.replaceAll('&','&amp;')),n);
 assert.equal((html.match(/data-plan-tab=/g)||[]).length,FEATURE_GROUPS.length);
});
test('launch discount is exact in bani, January limited to first ten paying cabinets total',()=>{
 assert.equal(LAUNCH_OFFER.discountPercent,90);assert.equal(LAUNCH_OFFER.months,3);assert.equal(LAUNCH_OFFER.clientLimit,10);
 assert.deepEqual(ALL_PLANS.map(offerPriceBani),[0,500,1290,2490]);assert.deepEqual(ALL_PLANS.map(p=>priceInLei(offerPriceBani(p))),['0','5','12,90','24,90']);
 for(const p of ['start','cabinet','pro']){assert.ok(launchEligible(p,'2027-01-31',10));assert.equal(launchEligible(p,'2027-01-31',11),false);assert.equal(launchEligible(p,'2027-02-01',1),false);}
 assert.equal(launchEligible('free','2027-01-01',1),false);assert.equal(launchOfferActive('2026-12-28'),false);assert.equal(launchOfferActive('2026-12-29'),true);assert.equal(launchOfferActive('2027-01-31'),true);assert.equal(launchOfferActive('2027-02-01'),false);
 const active=pricingHTML(FEATURE_GROUPS,'2027-01-12'),expired=pricingHTML(FEATURE_GROUPS,'2027-02-01');
 for(const p of ['5','12,90','24,90'])assert.ok(active.includes(p+' <span>lei / lună'));
 assert.match(active,/Primele 10 cabinete.*primele 3 luni/);assert.match(active,/Înscrierea nu rezervă un loc/);assert.doesNotMatch(expired,/−90%/);assert.equal(offerBanner('2027-02-01'),'');
 assert.match(offerBanner('2027-01-01'),/Oferta de lansare/);
});
test('free-first registration and paid preference links do not promise payment, hero has no demo counts',()=>{
 assert.equal(signupPlanRoute('#inscriere'),'free');assert.equal(signupPlanRoute('#inscriere&plan=cabinet'),'cabinet');assert.equal(signupPlanRoute('#inscriere&plan=private'),null);
 const html=signupHTML(()=>'',{selectedPlan:'cabinet'});assert.match(html,/Creează un cont gratuit/);assert.match(html,/value="cabinet" checked required/);assert.match(html,/data-signup-step="2" hidden/);assert.match(html,/date.*anonimizate|informații anonimizate/);assert.doesNotMatch(html,/cont de test/i);assert.match(planContextText('cabinet','2027-01-01'),/Plan activ: Gratuit.*Fără rezervare garantată sau plată acum/);
 const landing=landingHTML(()=>'',false);assert.match(landing,/harvest-dashboard-hero\.svg/);assert.doesNotMatch(landing,/Cabinet demo|Exemple de date|Cont de test/i);assert.match(landing,/fără date de client/);
});
test('public social metadata uses the verified custom domain and free-account wording',async()=>{
 const {readFileSync}=await import('node:fs');const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<link rel="canonical" href="https:\/\/harvestconta\.ro\/"\/>/);
 assert.match(html,/property="og:url" content="https:\/\/harvestconta\.ro\/"/);
 assert.match(html,/property="og:description" content="[^"]*Creează un cont gratuit, fără card/);
 assert.doesNotMatch(html,/cont de test|pilot gratuit/i);
});

test('registration shows crossed standard prices and precise first-ten offer only while active',()=>{
 const active=planChoiceHTML('start',{day:'2027-01-15'}),expired=planChoiceHTML('start',{day:'2027-02-01'});
 for(const [standard,offer] of [[50,'5'],[129,'12,90'],[249,'24,90']]){
  assert.ok(active.includes('>'+standard+' lei/lună</s><strong>'+offer+' lei<span>/lună</span>'));
 }
 assert.match(active,/Primele 10 cabinete.*90% reducere.*primele 3 luni/);
 assert.match(active,/Din luna a 4-a se aplică prețul lunar standard/);
 assert.match(active,/31 ianuarie 2027/);assert.match(active,/nu rezervă oferta și nu activează plata/);
 assert.doesNotMatch(expired,/signup-january-offer|<s |−90%/);
 assert.match(planContextText('cabinet','2027-01-15'),/12,90 lei\/lună în primele 3 luni, apoi 129 lei\/lună/);
});
test('dashboard illustration is a local vector without fabricated customer data',async()=>{
 const {readFileSync}=await import('node:fs');const svg=readFileSync(new URL('../public/harvest-dashboard-hero.svg',import.meta.url),'utf8');
 for(const label of ['Panou principal','Portofoliu','Documente','Dosare lunare','Conexiuni','Adaugă o firmă','ANAF','SAGA','Portal client'])assert.ok(svg.includes(label),label);
 assert.doesNotMatch(svg,/Cabinet demo|<script|https?:\/\/(?!www\.w3\.org)/i);
});
