import test from 'node:test';
import assert from 'node:assert/strict';
import {connectionStepFocus,cabinetConnectionState} from '../src/connection-wizard-ui.js';
import {catalogCards} from '../src/intelligence-ui.js';
import {grantReviewsHTML} from '../src/grant-reviews-ui.js';
import {briefingHTML} from '../src/briefing-ui.js';

test('connection UX focus follows explicit choice and readiness, not an assumed firm mandate',()=>{
 assert.equal(connectionStepFocus('anaf'),1);
 assert.equal(connectionStepFocus('anaf',{configured:true,authorized:false}),2);
 assert.equal(connectionStepFocus('anaf',{configured:true,authorized:true}),3);
 assert.equal(connectionStepFocus('anaf',{configured:true,authorized:true,edit:true}),1);
 assert.equal(connectionStepFocus('anaf',{configured:true,authorized:false,callbackMatches:false}),1);
 assert.equal(connectionStepFocus('saga',{editionSelected:false,connected:false}),1);
 assert.equal(connectionStepFocus('saga',{editionSelected:true,edition:'desktop'}),2);
 assert.equal(connectionStepFocus('saga',{editionSelected:true,edition:'web'}),2);
 assert.equal(connectionStepFocus('saga',{connected:true}),3);
 assert.equal(cabinetConnectionState('anaf',{encryptionReady:true,configured:true,connected:true},[],'firmă').tone,'pending');
});
test('opportunity heading is compact and longer evidence is still accessible in disclosure',()=>{
 const item={id:'r',title:'Apel sintetic',status:'open',url:'https://example.invalid/guide',summary:'Acesta este un rezumat mai lung, din sursa publică.',deadlineUncertain:true};
 const html=catalogCards({items:[item],sources:[]});
 assert.doesNotMatch(html,/grant-card-excerpt/);
 assert.match(html,/<details class="grant-compact-disclosure grant-card-details">.*Acesta este un rezumat mai lung/);
 assert.match(html,/data-grant="review" data-index="0"/);
 assert.match(html,/nu confirmă eligibilitatea/);
});
test('private grant review prioritizes studio and retains optional checklist and archive controls',()=>{
 const review={id:'fixture',client_id:'c',client_name:'Firmă sintetică',title:'Apel sintetic',source_url:'https://example.invalid/guide',revision:'r',checklist:{legal:{status:'verified',evidence:'Test'}}};
 const html=grantReviewsHTML({reviews:[review]},[{id:'c',name:'Firmă sintetică'}]);
 assert.match(html,/grant-review-next.*data-act="grant-studio-open:fixture"/);
 assert.match(html,/grant-review-checklist.*data-grant-form="review"/);
 assert.match(html,/grant-review-archive.*data-grant-form="archive"/);
 assert.match(html,/name="confirm" required/);
});
test('fiscal briefing prioritizes news and next check before official-reference disclosure',()=>{
 const data={items:[{id:'fixture',title:'Anunț sintetic',topic:'fiscal',type:'announcement',sourceTitle:'Instituție',publishedAt:'2026-12-30T00:00:00Z',url:'https://example.invalid/notice',reason:'Motiv',nextCheck:'Verifică documentul oficial',relevant:true}],sources:[]};
 const html=briefingHTML(data,new Set(),{now:new Date('2026-12-30T12:00:00Z')});
 assert.ok(html.indexOf('Anunț sintetic')<html.indexOf('briefing-reference-disclosure'));
 assert.ok(html.indexOf('Verifică documentul oficial')<html.indexOf('briefing-reason'));
 assert.match(html,/De ce apare aici/);
 assert.match(html,/Nu depunem cereri/);
});
