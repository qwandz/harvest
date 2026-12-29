// One shared public-pilot quota model. Private cabinets (including the original owner)
// have no new pilot quota; commercial plans are indicative until billing is implemented.
export const PILOT=Object.freeze({workspaces:20,clients:10,documents:100,bytes:75_000_000,bank:20,exports:20,actions:3000,signupPerDay:3});
// Free is available now; paid packages are planned launch tiers only. Plan
// interest is not a subscription, a payment mandate, or a permission grant.
export const PLAN_IDS=Object.freeze(['free','start','cabinet','pro']);
export const FREE_PLAN=Object.freeze({id:'free',name:'Gratuit',price:0,clients:PILOT.clients,description:'Pentru a-ți organiza lucrul într-un cabinet propriu.',tag:'Disponibil acum',highlights:Object.freeze(['Portofoliu de până la 10 firme','100 documente · 75 MB în total','Fotografii, OCR local și arhivă','Dosare și sarcini lunare','Portal, mesaje și stări documente','Încasări, scadențe și rapoarte interne','2FA și separarea cabinetelor'])});
export const PRICE_PLANS=Object.freeze([
 Object.freeze({id:'start',name:'Start',price:50,clients:10,description:'Pentru contabilul independent care vrea să reducă munca manuală.',tag:'Pentru contabili independenți',highlights:Object.freeze(['Tot ce include Gratuit','e-Factura XML / ZIP și rapoarte Z','Analiză exporturi cu Harvest AI','Bancă și reconciliere flexibilă','Plan de conturi și note de lucru','Flux ANAF și SAGA, cu autorizare','Declarații și recipise · evidență'])}),
 Object.freeze({id:'cabinet',name:'Cabinet',price:129,clients:35,description:'Pentru echipe și cabinete cu un portofoliu în creștere.',tag:'Recomandat cabinetelor',highlights:Object.freeze(['Tot ce include Start','Până la 35 firme client','Echipă și responsabilități pe firme','Închidere lunară și controale fiscale','D100 / D300 · pregătire XML; D394 · dovezi','Salarizare pregătitoare și bugete','Conectori contabili și fluxuri comerciale'])}),
 Object.freeze({id:'pro',name:'Pro',price:249,clients:100,description:'Pentru cabinete mari și activități complexe.',tag:'Pentru portofolii mari',highlights:Object.freeze(['Tot ce include Cabinet','Până la 100 firme client','SAF-T, dosar anual și pachet audit','Migrare istorică și reconciliere','Fonduri UE și dosare de finanțare','Aprovizionare, stocuri și costuri avansate','Capacitate echipă și controale complexe'])})
]);
export const ALL_PLANS=Object.freeze([FREE_PLAN,...PRICE_PLANS]);
export const validPlanId=v=>typeof v==='string'&&PLAN_IDS.includes(v);
export const planById=v=>ALL_PLANS.find(p=>p.id===v)||FREE_PLAN;
export const includesPlanFeature=(plan,minimum)=>validPlanId(plan)&&validPlanId(minimum)&&PLAN_IDS.indexOf(plan)>=PLAN_IDS.indexOf(minimum);
export function signupPlanRoute(hash){
 if(hash==='#inscriere')return 'free';
 if(typeof hash!=='string'||!hash.startsWith('#inscriere&plan='))return null;
 const value=hash.slice('#inscriere&plan='.length);
 return validPlanId(value)?value:null;
}
export const isPilot=u=>u?.access_mode==='pilot';
export function pilotRestrictedPath(p,m){
 if(p==='/api/company-lookup'||p==='/api/registry/check')return true;
 if(p.startsWith('/api/mail-forward/')||p==='/api/mail-forward'&&m!=='GET')return true;
 if(p.startsWith('/api/mail-graph/')&&p!=='/api/mail-graph/status')return true;
 if(p==='/api/mail-inbox/file-graph')return true;
 if(p.startsWith('/api/connectors/')&&m!=='GET')return true;
 if(p.startsWith('/api/anaf-transport/')&&p!=='/api/anaf-transport/status')return true;
 if(p.startsWith('/api/anaf/')&&p!=='/api/anaf/status')return true;
 if(p.startsWith('/api/saga/')&&p!=='/api/saga/status')return true;
 return m!=='GET'&&/^\/api\/exports\/[a-f0-9-]+\/saga$/.test(p);
}

// January launch promotion. The first ten eligible paid cabinets total (not ten
// per package). Until payment activation exists, interest is not a reserved slot.
export const LAUNCH_OFFER=Object.freeze({discountPercent:90,months:3,clientLimit:10,starts:'2026-12-29',ends:'2027-01-31',id:'launch-january-2027'});
export const offerDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const launchOfferActive=(day=offerDate())=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day&&day>=LAUNCH_OFFER.starts&&day<=LAUNCH_OFFER.ends;
export const offerPriceBani=plan=>validPlanId(plan?.id)&&Number.isSafeInteger(plan.price)&&plan.price>=0?plan.price*(100-LAUNCH_OFFER.discountPercent):null;
export const launchEligible=(plan,day,paidCabinetNumber)=>validPlanId(plan)&&plan!=='free'&&launchOfferActive(day)&&Number.isSafeInteger(paidCabinetNumber)&&paidCabinetNumber>=1&&paidCabinetNumber<=LAUNCH_OFFER.clientLimit;
export const priceInLei=bani=>Number.isSafeInteger(bani)&&bani>=0?Math.floor(bani/100)+(bani%100?','+String(bani%100).padStart(2,'0'):''):'—';
