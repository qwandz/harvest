// Pure grant preparation model. No external calls, generated application prose,
// inferred programme rules, or implicit zero values. All financial values are cents.
const MAX_CENTS = 100_000_000_000;
const MAX_TEXT = 4000;
const MAX_ROWS = 120;
const EVIDENCE_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
export const PROJECT_LABELS=Object.freeze({title:'Titlul proiectului',need:'Nevoia firmei',objective:'Obiectiv',activities:'Activități',outcomes:'Rezultate',delivery:'Implementare',risks:'Riscuri',milestones:'Repere',outputs:'Livrabile',kpis:'Indicatori',timeline:'Calendar',owners:'Responsabili',assumptions:'Ipoteze'});
const PROJECT_FIELDS=Object.keys(PROJECT_LABELS);

function fail(path, expected) {
  throw new Error(`Invalid grant studio ${path}: ${expected}`);
}
function object(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected object');
  return value;
}
function text(value, path, max = MAX_TEXT) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > max) fail(path, `expected text up to ${max} characters`);
  return value.trim();
}
function choice(value, options, fallback, path) {
  if (value === undefined || value === null || value === '') return fallback;
  if (!options.includes(value)) fail(path, `expected one of ${options.join(', ')}`);
  return value;
}
function bool(value, path) {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') fail(path, 'expected boolean');
  return value;
}
function int(value, path, min, max) {
  if (value === null || value === undefined || value === '') return null;
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(path, `expected integer between ${min} and ${max}, or null`);
  return value;
}
function cents(value, path, signed = false) {
  return int(value, path, signed ? -MAX_CENTS : 0, MAX_CENTS);
}
function bps(value, path, sensitivity = false) {
  return int(value, path, sensitivity ? -10000 : 0, sensitivity ? 100000 : 10000);
}
function rows(value, path, max = MAX_ROWS) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > max) fail(path, `expected array with at most ${max} rows`);
  return value;
}
function unique(list, path) {
  if (new Set(list).size !== list.length) fail(path, 'duplicate identifiers');
  return list;
}
function identifier(value, path) {
  if (typeof value !== 'string' || !EVIDENCE_ID.test(value.trim())) fail(path, 'invalid identifier');
  return value.trim();
}
function refs(value, path) {
  return unique(rows(value, path, 40).map((v, i) => identifier(v, `${path}[${i}]`)), path);
}
function date(value, path) {
  const v = text(value, path, 10);
  if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) ||
    !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v)) fail(path, 'expected YYYY-MM-DD date');
  return v;
}
function url(value, path) {
  const v = text(value, path, 2000);
  if (!v) return v;
  let parsed;
  try { parsed = new URL(v); } catch { fail(path, 'expected HTTPS guide URL'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) fail(path, 'expected HTTPS guide URL without credentials');
  return v;
}
export function emptyGrantStudio() {
  return {
    currency: 'EUR',
    budget: {
      guide: { url:'',version:'',date:'',reviewedDate:'',rateBps:null,capCents:null,
        capRule:'unknown',vatRule:'unknown',rateReference:'',capReference:'',vatReference:'',
        conditionsReference:'',conditions:'',verified:false,requirementsComplete:false,
        currentReviewConfirmed:false,ownWritingRule:'unknown',ownWritingReference:'',evidenceReferences:[] },
      lines:[]
    },
    forecast:{ months:[],openingCashCents:null,revenueChangeBps:null,costChangeBps:null,
      cashInChangeBps:null,cashOutChangeBps:null,assumptions:'' },
    project:Object.fromEntries(PROJECT_FIELDS.map(k => [k,''])),
    checklist:[]
  };
}

export function validateGrantStudio(input) {
  const root = object(input,'model');
  const currency = choice(root.currency,['EUR','RON'],null,'currency');
  if (!currency) fail('currency','select EUR or RON');
  const b = object(root.budget ?? {},'budget');
  const g = object(b.guide ?? {},'budget.guide');
  const guide = {
    url:url(g.url,'guide.url'),version:text(g.version,'guide.version',200),
    date:date(g.date,'guide.date'),reviewedDate:date(g.reviewedDate,'guide.reviewedDate'),
    rateBps:bps(g.rateBps,'guide.rateBps'),capCents:cents(g.capCents,'guide.capCents'),
    capRule:choice(g.capRule,['unknown','capped','uncapped'],'unknown','guide.capRule'),
    vatRule:choice(g.vatRule,['unknown','eligible','ineligible'],'unknown','guide.vatRule'),
    rateReference:text(g.rateReference,'guide.rateReference'),capReference:text(g.capReference,'guide.capReference'),
    vatReference:text(g.vatReference,'guide.vatReference'),conditionsReference:text(g.conditionsReference,'guide.conditionsReference'),
    conditions:text(g.conditions,'guide.conditions'),verified:bool(g.verified,'guide.verified'),
    requirementsComplete:bool(g.requirementsComplete,'guide.requirementsComplete'),
    currentReviewConfirmed:bool(g.currentReviewConfirmed,'guide.currentReviewConfirmed'),
    ownWritingRule:choice(g.ownWritingRule,['unknown','prohibited','permitted'],'unknown','guide.ownWritingRule'),
    ownWritingReference:text(g.ownWritingReference,'guide.ownWritingReference'),
    evidenceReferences:refs(g.evidenceReferences,'guide.evidenceReferences')
  };
  if (guide.date && guide.reviewedDate && guide.reviewedDate < guide.date) fail('guide.reviewedDate','cannot precede the guide date');
  if (guide.capRule === 'uncapped' && guide.capCents !== null) fail('guide.capCents','uncapped rule must not have a cap');
  const lines = rows(b.lines,'budget.lines').map((item,i) => {
    const p = `budget.lines[${i}]`, v = object(item,p);
    return {id:identifier(v.id,p+'.id'),label:text(v.label,p+'.label',300),
      netCents:cents(v.netCents,p+'.netCents'),vatCents:cents(v.vatCents,p+'.vatCents'),
      eligibility:choice(v.eligibility,['unknown','eligible','ineligible'],'unknown',p+'.eligibility'),
      reference:text(v.reference,p+'.reference'),evidenceReferences:refs(v.evidenceReferences,p+'.evidenceReferences')};
  });
  unique(lines.map(v=>v.id),'budget.lines');
  const f = object(root.forecast ?? {},'forecast');
  const months = rows(f.months,'forecast.months',60).map((item,i) => {
    const p = `forecast.months[${i}]`, v = object(item,p), month = text(v.month,p+'.month',7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail(p+'.month','expected YYYY-MM');
    return {month,revenueCents:cents(v.revenueCents,p+'.revenueCents'),costCents:cents(v.costCents,p+'.costCents'),
      cashInCents:cents(v.cashInCents,p+'.cashInCents'),cashOutCents:cents(v.cashOutCents,p+'.cashOutCents')};
  });
  unique(months.map(v=>v.month),'forecast.months');
  months.sort((a,b)=>a.month.localeCompare(b.month));
  const monthIndex = v => Number(v.slice(0,4))*12+Number(v.slice(5));
  for (let i=1; i<months.length; i++) if (monthIndex(months[i].month)-monthIndex(months[i-1].month)!==1) fail('forecast.months','consecutive months required; include unknown amounts as null');
  const forecast = {months,openingCashCents:cents(f.openingCashCents,'forecast.openingCashCents',true),
    revenueChangeBps:bps(f.revenueChangeBps,'forecast.revenueChangeBps',true),costChangeBps:bps(f.costChangeBps,'forecast.costChangeBps',true),
    cashInChangeBps:bps(f.cashInChangeBps,'forecast.cashInChangeBps',true),cashOutChangeBps:bps(f.cashOutChangeBps,'forecast.cashOutChangeBps',true),
    assumptions:text(f.assumptions,'forecast.assumptions')};
  const p = object(root.project ?? {},'project');
  const project = Object.fromEntries(PROJECT_FIELDS.map(k => [k,text(p[k],'project.'+k)]));
  const checklist = rows(root.checklist,'checklist').map((item,i) => {
    const p = `checklist[${i}]`,v = object(item,p);
    return {id:identifier(v.id,p+'.id'),label:text(v.label,p+'.label',300),
      status:choice(v.status,['missing','pending','confirmed','not_applicable'],'missing',p+'.status'),
      reference:text(v.reference,p+'.reference'),rationale:text(v.rationale,p+'.rationale'),
      evidenceReferences:refs(v.evidenceReferences,p+'.evidenceReferences')};
  });
  unique(checklist.map(v=>v.id),'checklist');
  const evidenceIds = new Set([...guide.evidenceReferences,...lines.flatMap(x=>x.evidenceReferences),...checklist.flatMap(x=>x.evidenceReferences)]);
  if (evidenceIds.size > 40) fail('evidenceReferences','at most 40 distinct document IDs');
  return {currency,budget:{guide,lines},forecast,project,checklist};
}

export const GUIDE_PARTS = Object.freeze({rate:'Procentul de sprijin',cap:'Plafonul',vat:'Regula TVA',conditions:'Condițiile',writing:'Regula de redactare'});
// A new guide clears only what the reader marks as changed; every other answer
// stays as it was written. The three confirmations are always asked again.
export function applyNewGuide(input,{url,version,date,parts=[],lines=[],checks=[]}) {
  const model = structuredClone(input), g = model.budget.guide;
  if (!text(url,'guide.url',2000) || !text(version,'guide.version',200)) fail('guide','a new link and version are required');
  if (url === g.url && version === g.version) fail('guide','the guide is unchanged');
  if (parts.some(p=>!Object.hasOwn(GUIDE_PARTS,p))) fail('guide.parts','unknown part');
  Object.assign(g,{url,version,date:date||'',reviewedDate:'',verified:false,requirementsComplete:false,currentReviewConfirmed:false,evidenceReferences:[]});
  if (parts.includes('rate')) Object.assign(g,{rateBps:null,rateReference:''});
  if (parts.includes('cap')) Object.assign(g,{capRule:'unknown',capCents:null,capReference:''});
  if (parts.includes('vat')) Object.assign(g,{vatRule:'unknown',vatReference:''});
  if (parts.includes('conditions')) Object.assign(g,{conditions:'',conditionsReference:''});
  if (parts.includes('writing')) Object.assign(g,{ownWritingRule:'unknown',ownWritingReference:''});
  // Amounts, names and documents belong to the firm and survive a rule change.
  for (const l of model.budget.lines) if (lines.includes(l.id)) Object.assign(l,{eligibility:'unknown',reference:''});
  for (const c of model.checklist) if (checks.includes(c.id)) Object.assign(c,{status:'pending',reference:''});
  return model;
}

export function grantStudioEvidenceIds(input) {
  const {budget,checklist} = validateGrantStudio(input);
  return [...new Set([...budget.guide.evidenceReferences,
    ...budget.lines.flatMap(x=>x.evidenceReferences),...checklist.flatMap(x=>x.evidenceReferences)])].sort();
}

const complete = (...values) => values.every(v => v !== null);
const sum = values => values.length && complete(...values) ? values.reduce((a,b)=>a+b,0) : null;
const add = (a,b) => complete(a,b) ? a+b : null;
const subtract = (a,b) => complete(a,b) ? a-b : null;
// Floor grant to a cent (never overstate an upper bound). Sensitivity estimates
// use half-up monthly cent rounding. BigInt makes both operations exact.
const scale = (value, rate, round = 0n) => Number((BigInt(value)*BigInt(rate)+round)/10000n);
function guideReady(g) {
  return g.verified && g.currentReviewConfirmed && g.url && g.version && g.date &&
    g.reviewedDate && g.rateBps !== null && g.rateReference &&
    (g.capRule === 'uncapped' || (g.capRule === 'capped' && g.capCents !== null)) &&
    g.capReference && g.vatRule !== 'unknown' && g.vatReference &&
    g.conditions && g.conditionsReference && g.evidenceReferences.length > 0;
}
function lineReady(line) {
  return !!(line.label && line.reference && line.eligibility !== 'unknown' &&
    line.evidenceReferences.length && complete(line.netCents,line.vatCents));
}
function calculateBudget({guide:g,lines}) {
  const totalNetCents = sum(lines.map(l=>l.netCents));
  const totalVatCents = sum(lines.map(l=>l.vatCents));
  const totalGrossCents = add(totalNetCents,totalVatCents);
  const eligibleCents = guideReady(g) && lines.length > 0 && lines.every(lineReady)
    ? sum(lines.map(l=>l.eligibility === 'ineligible' ? 0 : l.netCents + (g.vatRule === 'eligible' ? l.vatCents : 0))) : null;
  const uncappedGrant = eligibleCents === null ? null : scale(eligibleCents,g.rateBps);
  const grantCents = uncappedGrant === null ? null : g.capRule === 'capped' ? Math.min(uncappedGrant,g.capCents) : uncappedGrant;
  return {totalNetCents,totalVatCents,totalGrossCents,eligibleCents,grantCents,
    eligibleOwnContributionCents:subtract(eligibleCents,grantCents),ownContributionCents:subtract(totalGrossCents,grantCents)};
}
const FORECAST_METRICS = ['revenueCents','costCents','cashInCents','cashOutCents'];
const CHANGE_FIELDS = ['revenueChangeBps','costChangeBps','cashInChangeBps','cashOutChangeBps'];
function scenario(months,openingCashCents,changes) {
  let closing = openingCashCents;
  const entries = months.map(m=>{
    const values = Object.fromEntries(FORECAST_METRICS.map((k,i) =>
      [k, complete(m[k],changes[i]) ? scale(m[k],10000+changes[i],5000n) : null]));
    closing = add(closing,subtract(values.cashInCents,values.cashOutCents));
    return {month:m.month,...values,profitCents:subtract(values.revenueCents,values.costCents),closingCashCents:closing};
  });
  const totals = Object.fromEntries(FORECAST_METRICS.map(k=>[k,sum(entries.map(m=>m[k]))]));
  return {entries,totals:{...totals,profitCents:subtract(totals.revenueCents,totals.costCents),
    closingCashCents:entries.length ? closing : null}};
}
function requirementReady(r) {
  return !!(r.label && r.reference && (r.status === 'confirmed' && r.evidenceReferences.length ||
    r.status === 'not_applicable' && r.rationale));
}

export function calculateGrantStudio(input) {
  const model = validateGrantStudio(input);
  const budget = calculateBudget(model.budget);
  const f = model.forecast;
  const base = scenario(f.months,f.openingCashCents,[0,0,0,0]);
  const sensitivity = scenario(f.months,f.openingCashCents,CHANGE_FIELDS.map(k=>f[k]));
  const forecast = {base:base.totals,sensitivity:sensitivity.totals,
    months:base.entries.map((m,i)=>({month:m.month,base:m,sensitivity:sensitivity.entries[i]}))};
  const checklist = {total:model.checklist.length,confirmed:model.checklist.filter(r=>r.status==='confirmed'&&requirementReady(r)).length,
    notApplicable:model.checklist.filter(r=>r.status==='not_applicable'&&requirementReady(r)).length,
    remaining:model.checklist.filter(r=>!requirementReady(r)).length};
  const issues = [];
  const g = model.budget.guide;
  if (!guideReady(g)) issues.push('Confirmă ghidul actual, data verificării, versiunea, rata finanțării, plafonul, TVA și condițiile, cu referințe și dovada ghidului.');
  if (!g.requirementsComplete) issues.push('Confirmă că lista acoperă toate cerințele ghidului actual.');
  if (g.ownWritingRule==='unknown'||!g.ownWritingReference) issues.push('Verifică restricțiile privind redactarea proprie și citează clauza relevantă.');
  if (!model.budget.lines.length || budget.grantCents===null) issues.push('Completează și documentează toate pozițiile bugetului, inclusiv eligibilitatea și dovezile.');
  if (!f.months.length || Object.values(base.totals).includes(null) || Object.values(sensitivity.totals).includes(null) || !f.assumptions) issues.push('Completează veniturile, costurile, numerarul lunar, sensibilitățile și ipotezele prognozei.');
  for (const k of PROJECT_FIELDS) if (!model.project[k]) issues.push('Completează în planul proiectului: '+PROJECT_LABELS[k]+'.');
  if (!checklist.total || checklist.remaining) issues.push('Completează fiecare cerință cu dovadă confirmată și referință sau cu motiv documentat de neaplicare.');
  return {budget,forecast,checklist,readyToFreeze:issues.length===0,readinessIssues:issues};
}
