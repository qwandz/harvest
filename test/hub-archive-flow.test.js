import test from 'node:test';
import assert from 'node:assert/strict';
import {friendlyDocumentLabel,archiveFilterDetailsOpen,hubFirmContext,uuidFilename} from '../src/hub-archive-flow.js';
test('friendly UI label prefers actual document number and hides UUID-only names',()=>{
 const id='30d65421-4490-4041-805d-57e4beefcb2b.jpeg';
 assert.equal(uuidFilename(id),true);
 assert.equal(friendlyDocumentLabel({name:id,kind:'receipt'}),'Bon fiscal fără număr');
 assert.equal(friendlyDocumentLabel({name:id,kind:'invoice',data:{number:'F-72'}}),'Factură F-72');
 assert.equal(friendlyDocumentLabel({name:'factura-abc.pdf',kind:'invoice'}),'factura-abc.pdf');
 assert.equal(uuidFilename('factura-30d65421-4490-4041-805d-57e4beefcb2b.jpeg'),false);
});
test('inbox explicit company, never implicit first firm',()=>{
 const firms=[{id:'a'},{id:'b'}];
 assert.equal(hubFirmContext(firms,'accountant',''),null);
 assert.equal(hubFirmContext(firms,'accountant','missing'),null);
 assert.equal(hubFirmContext(firms,'accountant','b'),firms[1]);
 assert.equal(hubFirmContext(firms,'client','a'),firms[0]);
});
test('advanced search disclosures remain open for active options',()=>{
 assert.equal(archiveFilterDetailsOpen({client:'firm',q:'abc',period_scope:'intake'}),false);
 for(const filters of [{kind:'receipt'},{status:'approved'},{period:'2026-12'},{period_scope:'unknown'},{period_scope:'work'}])assert.equal(archiveFilterDetailsOpen(filters),true);
});
