import test from 'node:test';
import assert from 'node:assert/strict';
import {extractGrantGuideEvidence,GRANT_GUIDE_LIMITS,GRANT_GUIDE_ISSUES} from '../src/grant-guide-evidence.js';

test('literal Romanian and English cues, exact line and UTF-16 offsets',()=>{
 const source='Capitol fictiv\r\n  Nu se depune declarația în această etapă.  \rPlease upload the supporting documents only if requested.\nAnexă opțională — exemplu.\n';
 const r=extractGrantGuideEvidence(source);
 assert.equal(r.status,'ok');assert.equal(r.line_count,5);assert.equal(r.matched_lines,3);
 assert.deepEqual(r.candidates.map(x=>x.line),[2,3,4]);
 assert.deepEqual(r.candidates.map(x=>x.id),['line-2','line-3','line-4']);
 assert.equal(r.candidates[0].quote,'  Nu se depune declarația în această etapă.  ');
 assert.equal(r.candidates[1].quote,'Please upload the supporting documents only if requested.');
 assert.equal(r.candidates[2].quote,'Anexă opțională — exemplu.');
 for(const c of r.candidates){
  assert.equal(c.quote,source.split(/\r\n|\r|\n/)[c.line-1]);
  for(const m of c.matches)assert.equal(c.quote.slice(m.start,m.end),m.phrase);
 }
 assert.deepEqual(r.candidates[0].kinds,['action','document']);
 assert.ok(r.candidates[2].matches.some(x=>x.phrase==='Anexă'));
 assert.equal(r.complete,false);
 // Negated/optional lines are retained as quotations, never classified as
 // required, eligible, satisfied, rejected or an application instruction.
 for(const c of r.candidates)assert.deepEqual(Object.keys(c),['id','line','quote','matches','kinds']);
});
test('does not infer mandatory requirements or fabricate quotes from absence of cues',()=>{
 const r=extractGrantGuideEvidence('2027-03-10\n50.000 EUR\nÎntreprindere fictivă.');
 assert.equal(r.status,'ok');assert.equal(r.complete,false);
 assert.deepEqual(r.candidates,[]);assert.equal(r.matched_lines,0);
 assert.deepEqual(extractGrantGuideEvidence('predocumentar\\nunsigned').candidates,[]);
 const x=extractGrantGuideEvidence('Nu se atașează niciun certificat.');
 assert.equal(x.candidates[0].quote,'Nu se atașează niciun certificat.');
 assert.ok(x.candidates[0].matches.some(m=>m.phrase==='se atașează'));
});
test('oversized input fails closed; candidate and long quote omissions are explicit',()=>{
 const lim=GRANT_GUIDE_LIMITS;
 const lines=['document '+ 'x'.repeat(lim.quoteChars),...Array.from({length:lim.candidates+3},(_,i)=>'Certificat fictiv '+i)];
 const r=extractGrantGuideEvidence(lines.join('\n'));
 assert.equal(r.status,'ok');assert.equal(r.complete,false);
 assert.equal(r.matched_lines,lim.candidates+4);
 assert.equal(r.candidates.length,lim.candidates);
 assert.equal(r.omitted_long_lines,1);assert.equal(r.omitted_limit,3);
 assert.deepEqual(r.issues,['long_lines_omitted','candidate_limit']);
 assert.equal(r.candidates[0].line,2);
 for(const [input,issue] of [['x'.repeat(lim.chars+1),'text_limit'],['x\n'.repeat(lim.lines),'line_limit'],['\u0000document','unsupported_control'],['document\u202e','unsupported_control'],['   ','empty_text'],[{},'invalid_text']]){
  const v=extractGrantGuideEvidence(input);
  assert.equal(v.status,'invalid');assert.deepEqual(v.issues,[issue]);assert.deepEqual(v.candidates,[]);assert.equal(v.complete,false);assert.ok(GRANT_GUIDE_ISSUES[issue]);
 }
});
test('reproducible literal punctuation and repeated cues; no network or model needed',()=>{
 const text='🧪 CERERE DE FINANȚARE: se completează formularul.\nSe ataseaza un certificat și un certificat.';
 assert.deepEqual(extractGrantGuideEvidence(text),extractGrantGuideEvidence(text));
 const a=extractGrantGuideEvidence(text).candidates;
 assert.equal(a[0].matches[0].start,3);
 assert.equal(a[0].matches[0].phrase,'CERERE DE FINANȚARE');
 assert.equal(a[1].matches.filter(m=>m.phrase==='certificat').length,2);
});
