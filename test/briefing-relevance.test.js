import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyBriefingHeadline,BRIEFING_RELEVANCE_VERSION} from '../src/briefing-relevance.js';
const c=(title,sourceId='ec-ro')=>classifyBriefingHeadline({title,sourceId});
// Synthetic paraphrased titles model public official publication patterns,
// rather than copying articles or treating the titles as legal facts.
test('Romanian and English fiscal cues separate proposal, report, guidance and announcement',()=>{
 for(const [title,type] of [
  ['Consultare publică privind modificarea regulilor TVA','proposal'],
  ['Commission proposes reform of VAT rules for passenger transport','proposal'],
  ['ANAF: raport privind testarea declarației D406 și D300','report'],
  ['Ghid pentru completarea D112','guidance'],
  ['Council agreement on recast of Directive on Administrative Cooperation','announcement'],
  ['Calendar fiscal și termene','announcement'],
  ['Proiect de ordin privind e-Factura','proposal']
 ]){const x=c(title);assert.equal(x.topic,'fiscal',title);assert.equal(x.type,type,title);assert.equal(x.basis,'headline');assert.equal(x.relevant,true)}
 assert.equal(c('COMUNICAT: IMPOZITAREA').topic,'fiscal');
 assert.equal(c('Commission grants VAT derogation').topic,'fiscal');
 assert.ok(c('Ghid TVA').nextCheck.includes('nu deduce obligații'));
 assert.ok(c('Consultare publică TVA').nextCheck.includes('nu stabilește obligații'));
});
test('funding title stage never implies live open call or eligibility',()=>{
 for(const [title,type] of [
  ['Horizon Europe launches calls for project proposals','call'],
  ['Apel de proiecte pentru modernizare IMM','call'],
  ['Funding call deadline update','call'],
  ['Selected projects in the Innovation Fund','award'],
  ['Raport privind apeluri de finanțare','report'],
  ['Proiect de ghid pentru apel de finanțare','proposal'],
  ['Ghidul solicitantului pentru finanțare nerambursabilă','guidance'],
  ['Grant funding available for research projects','other']
 ]){const x=c(title);assert.equal(x.topic,'funding',title);assert.equal(x.type,type,title);assert.ok(!Object.hasOwn(x,'status'));assert.ok(!Object.hasOwn(x,'eligible'))}
 assert.ok(c('Apel de proiecte').nextCheck.includes('nu dovedește deschiderea sau eligibilitatea'));
 assert.ok(c('Innovation Fund selected projects').nextCheck.includes('nu este un apel deschis'));
 assert.equal(c('Proiect de ghid al solicitantului pentru finanțare').type,'proposal');
});
test('business signals distinct from funding and unrelated EC representation headlines omitted',()=>{
 for(const title of ['SMEs and competitiveness in the single market','Mediul de afaceri din România','Situații financiare și contabilitate','Public procurement reforms'])assert.equal(c(title).topic,'business',title);
 for(const title of ['European Commission cultural festival','New public park for families','Private travel and migrant stories','Taxi services launch new route','Festival grants prizes to children','Commission meeting with regional delegation']){
  const x=c(title);assert.equal(x.topic,'other',title);assert.equal(x.relevant,false);assert.equal(x.type,'other');assert.equal(x.basis,'none');
 }
 assert.equal(c('European Commission cultural festival','cinea').topic,'other');
 assert.equal(c('European Commission cultural festival','eismea').topic,'other');
 assert.equal(c('European Commission cultural festival','mf').topic,'other');
 const specific=c('Council agreement announced','taxud');assert.equal(specific.topic,'fiscal');assert.equal(specific.basis,'specialized_source');
 assert.equal(c('Projects selected for next phase','cinea').topic,'funding');
 assert.equal(c('Projects selected for next phase','ec-ro').topic,'other');
});
test('bounded pure classification never returns source text, article claims or applicant facts',()=>{
 assert.equal(BRIEFING_RELEVANCE_VERSION,1);
 const title='TVA SECRET-SYNTHETIC-RANDOM';
 const r=classifyBriefingHeadline({title,sourceId:'ec-ro',client:'private company',article:'secret document'});
 assert.deepEqual(Object.keys(r),['topic','type','reason','nextCheck','relevant','basis']);
 assert.ok(!JSON.stringify(r).includes('SECRET'));assert.ok(!JSON.stringify(r).includes('private company'));
 for(const input of [null,{}, {title:'a'.repeat(501),sourceId:'taxud'},{title:'\u202eTVA',sourceId:'taxud'},{title:'\nTVA',sourceId:'taxud'},{title:42,sourceId:'taxud'}])assert.equal(classifyBriefingHeadline(input).topic,'other');
});
test('actual Romanian headline morphology and proposal/call distinction',()=>{
 const c=title=>classifyBriefingHeadline({title,sourceId:'mf'});
 assert.equal(c('Ministerul Finanțelor anunță acordarea bonificației de 3% din impozitul pe profit').topic,'fiscal');
 assert.equal(c('Reducerea accizei la motorină continuă').topic,'fiscal');
 assert.equal(c('Ministerul Finanțelor publică în transparență decizională pachetul de măsuri fiscal-bugetare').type,'proposal');
 assert.equal(c('Comisia lansează o cerere de propuneri').type,'call');
 assert.equal(c('alocarea din Fondul de rezervă bugetară pentru agricultură, sănătate, afaceri interne și justiție').relevant,false);
});
