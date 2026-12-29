import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {accountantIntakePage,intakeResultHTML,validIntakeContext} from '../src/accountant-intake.js';
import {everydayParent} from '../src/everyday-navigation.js';
const clients=[{id:'firm-a'},{id:'firm-b'}],kinds={receipt:'Bon fiscal',invoice:'Factură'};
test('intake context requires exact existing firm, valid month and document type',()=>{
 const c={client:'firm-b',period:'2026-12',kind:'receipt'};
 assert(validIntakeContext(c,clients,kinds));
 for(const x of [{client:''},{client:'unknown'},{period:''},{period:'2026-13'},{period:'2026-1'},{kind:''},{kind:'constructor'}])assert(!validIntakeContext({...c,...x},clients,kinds));
});
test('dedicated desk shown in real accountant navigation; no-client state only allows adding a firm',()=>{
 const dest=everydayParent('accountant','document-intake');assert.equal(dest.section.id,'focus-clients');assert.equal(dest.topic.id,'topic-documents');
 const options={icon:()=>'',addClientButton:'ADD FIRM',documentsButton:'DOCUMENTS'};
 const empty=accountantIntakePage('UPLOAD FORM',{...options,clientCount:0});
 assert.match(empty,/ADD FIRM/);assert.doesNotMatch(empty,/UPLOAD FORM/);assert.match(empty,/Nu ai nevoie de o invitație/);
 const page=accountantIntakePage('UPLOAD FORM',{...options,clientCount:2});assert.match(page,/Recepție acte la cabinet/);assert.match(page,/UPLOAD FORM/);assert.doesNotMatch(page,/ADD FIRM/);
});
test('partial batch shows failures without review shortcuts; completed batch safely escapes name and links actual originals',()=>{
 const x={sent:2,duplicates:1,unread:0,remaining:1,firm:'<Firm>',period:'2026-12',client:'firm-b',documents:[{id:'12345678-1234-4234-8234-123456789abc',name:'<receipt>'}]};
 const partial=intakeResultHTML(x);assert.match(partial,/1 netrimise/);assert.doesNotMatch(partial,/intake-review|data-act="review/);assert.match(partial,/&lt;Firm&gt;/);
 const finished=intakeResultHTML({...x,remaining:0});assert.match(finished,/Lot procesat/);assert.match(finished,/review:12345678-1234-4234-8234-123456789abc/);assert.match(finished,/&lt;receipt&gt;/);assert.match(finished,/intake-review:firm-b/);
});
test('desk reuses the established upload and OCR pipeline, locks explicit context with files, and does not post or approve automatically',()=>{
 const s=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
 assert.match(s,/if\(S.page==='document-intake'\)return accountantIntakePage\(uploadForm\(false,/);
 assert.match(s,/f\.elements\.client_id\.disabled=sending\|\|queue\.length>0/);
 assert.match(s,/f\.elements\.period\.disabled=sending\|\|queue\.length>0/);
 assert.match(s,/api\('\/documents',\{method:'POST',body:data\}\)/);
 assert.match(s,/capture="environment"/);
 assert.match(s,/capture-send/);
});
