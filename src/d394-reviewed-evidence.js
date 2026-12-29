// Exact approved invoice evidence for the ordinary, positive-rate, Romanian VAT
// registered partner subset of D394 (annex 15.09.2025, tip_partener=1, L/A).
// No legal classification inferred from identifiers, no tax or rounding rules,
// no statutory XML. Source values are integer bani, not declaration whole Lei.
import {EVIDENCE_REASONS} from './invoice-evidence.js';
export const D394_RATE_SOURCE=Object.freeze({
 annex:'https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/structD394_15092025.pdf',
 xsd:'https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/d394_20250917.xml',
 annex_sha256:'82b49cb5a2ed3ba42a8f436537b38ee25f930c4a4a4b98f854aab285cedc237f',
 xsd_sha256:'d803ea37d4c17430729f3244b93087357c2be71ea488cf299b78fb83ab4822bd',
 revision:'2025-09-15 / v5',
});
const rates=new Set([5,9,11,19,20,21,24]);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const validId=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const party=v=>typeof v==='string'&&/^RO:[1-9]\d{1,9}$/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const rate=v=>typeof v==='string'&&/^\d{1,2}(?:\.0+)?$/.test(v)&&rates.has(Number(v))?Number(v):null;
const plus=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('Subtotalul depășește limita de precizie.');return n};
export function d394Candidates(source){
 if(!source||source.over_limit)return {over_limit:true,candidates:[],exceptions:[],matched:source?.matched??null};
 const candidates=[],exceptions=[];
 for(const r of source.excluded)exceptions.push({id:r.id,number:r.number,date:r.date,reasons:r.reasons.map(x=>EVIDENCE_REASONS[x]||'Sursă necomparabilă')});
 for(const r of source.included){
  const reasons=[];
  if(!party(r.party_id)||r.currency!=='RON')reasons.push('Partener fără identificator fiscal românesc comparabil sau monedă diferită de RON.');
  if(!r.rate_lines?.length||r.rate_lines.some(l=>rate(l.rate)===null||!positive(l.net_cents)||!positive(l.vat_cents)))reasons.push('Cote sau valori de linie lipsă, nule, speciale ori neacoperite.');
  if(!r.source_stamp)reasons.push('Versiune sursă neobservată.');
  if(reasons.length){exceptions.push({id:r.id,number:r.number,date:r.date,reasons});continue}
  const grouped=new Map();
  for(const l of r.rate_lines){const k=rate(l.rate),g=grouped.get(k)||{rate:k,net_cents:0,vat_cents:0};g.net_cents=plus(g.net_cents,l.net_cents);g.vat_cents=plus(g.vat_cents,l.vat_cents);grouped.set(k,g)}
  candidates.push({id:r.id,number:r.number,date:r.date,direction:r.direction,party_id:r.party_id,rates:[...grouped.values()].sort((a,b)=>a.rate-b.rate)});
 }
 if(candidates.length+exceptions.length!==source.matched||new Set([...candidates,...exceptions].map(x=>x.id)).size!==source.matched)throw Error('Populație de surse inconsistentă.');
 return {over_limit:false,candidates,exceptions,matched:source.matched};
}
const key=g=>JSON.stringify([g.direction,g.party_id,g.rate]);
export function d394Review(preview,selected,control=null){
 if(preview.over_limit||!Array.isArray(selected)||!selected.length||selected.length>500||selected.some(x=>!validId(x))||new Set(selected).size!==selected.length)throw Error('Selectează facturile verificate individual.');
 const candidates=new Map(preview.candidates.map(x=>[x.id,x]));if(selected.some(id=>!candidates.has(id)))throw Error('Factură neeligibilă sau în afara selecției.');
 const groups=new Map();
 for(const id of selected){
  const r=candidates.get(id);
  for(const l of r.rates){
   const base={direction:r.direction,party_id:r.party_id,rate:l.rate},k=key(base),g=groups.get(k)||{...base,count:0,net_cents:0,vat_cents:0,source_ids:[]};
   g.count++;g.net_cents=plus(g.net_cents,l.net_cents);g.vat_cents=plus(g.vat_cents,l.vat_cents);g.source_ids.push(id);groups.set(k,g);
  }
 }
 const external=new Map();
 if(control!==null){
  if(!Array.isArray(control)||control.length>500)throw Error('Control independent peste limită.');
  for(const c of control){
   if(!exact(c,['direction','party_id','rate','count','net_cents','vat_cents'])||!['sale','purchase'].includes(c.direction)||!party(c.party_id)||!rates.has(c.rate)||!Number.isSafeInteger(c.count)||c.count<0||c.count>500||![c.net_cents,c.vat_cents].every(n=>Number.isSafeInteger(n)&&n>=0)||external.has(key(c)))throw Error('Grup de control independent nevalid ori repetat.');
   external.set(key(c),c);
  }
 }
 const keys=[...new Set([...groups.keys(),...external.keys()])].sort(),partial=preview.exceptions.length>0||selected.length!==preview.candidates.length;
 return {partial,matched:preview.matched,confirmed_count:selected.length,unconfirmed_count:preview.candidates.length-selected.length,excluded_count:preview.exceptions.length,control_supplied:control!==null,rows:keys.map(k=>{
  const local=groups.get(k)||null,control=external.get(k)||null,[direction,party_id,rate]=JSON.parse(k);
  const differences=!partial&&local&&control?{count:local.count-control.count,net_cents:local.net_cents-control.net_cents,vat_cents:local.vat_cents-control.vat_cents}:null;
  return {direction,party_id,rate,local,control,differences,comparison:partial?'partial':!local||!control?'unpaired':Object.values(differences).some(n=>n!==0)?'different':'equal'};
 })};
}
