import test from 'node:test';
import assert from 'node:assert/strict';
import {grantReviewsHTML} from '../src/grant-reviews-ui.js';
import {grantPortfolioHTML} from '../src/grant-portfolio-ui.js';
import {GRANT_CHECKS} from '../src/grant-reviews.js';

const empty={reviews:[],feedback:{}},portfolio={today:'2027-01-01',rows:[]};
const firms=[{id:'synthetic-firm',name:'Firmă <script>fictivă</script>'}];
const checks=Object.fromEntries(Object.keys(GRANT_CHECKS).map(key=>[key,{status:'unknown',evidence:''}]));
const review={id:'synthetic-call',title:'Apel fictiv',client_id:firms[0].id,client_name:firms[0].name,source_url:'https://ec.europa.eu/example',revision:'revision',checklist:checks};
const row={review_id:review.id,client_id:review.client_id,client_name:review.client_name,title:review.title,assessment:{status:'review',reasons:[]}};
test('confirmed empty workspace: firm first, discovery secondary, no empty filters',()=>{
 for(const html of [grantReviewsHTML(empty,[]),grantPortfolioHTML(portfolio,'ready',0,{clientCount:0})]){
  assert.match(html,/class="btn" data-act="client-add">Adaugă prima firmă/);
  assert.match(html,/class="btn secondary" data-act="grant-mode:discover"/);
  assert.doesNotMatch(html,/data-grant-client-filter|data-grant-digest="group"|id="grant-review-create"|grant-portfolio-list/);
 }
});
test('firm exists but no dossiers: discovery first, optional manual entry and prefill retained',()=>{
 const html=grantReviewsHTML(empty,firms);
 assert.match(html,/class="btn" data-act="grant-mode:discover"/);
 assert.doesNotMatch(html,/data-act="client-add"|data-grant-client-filter|<script>/);
 assert.match(html,/<details class="panel workflow-inner-disclosure" ><summary>Adaugă manual/);
 assert.match(html,/id="grant-review-create"/);
 assert.match(grantReviewsHTML(empty,firms,{openCreate:true}),/<details class="panel workflow-inner-disclosure" open><summary>Adaugă manual/);
 const p=grantPortfolioHTML(portfolio,'ready',0,{clientCount:1});
 assert.match(p,/class="btn" data-act="grant-mode:discover"/);
 assert.doesNotMatch(p,/data-act="client-add"|data-grant-digest="group"|grant-portfolio-list/);
});
test('loading and malformed responses are never rendered as confirmed empty',()=>{
 for(const html of [grantReviewsHTML(null,[]),grantReviewsHTML({},[]),grantPortfolioHTML(null,'ready',0,{clientCount:0}),grantPortfolioHTML({},'ready',0,{clientCount:0}),grantPortfolioHTML({rows:[{assessment:{status:'unknown'}}]},'ready',0,{clientCount:0})]){
  assert.match(html,/role="status"|role="alert"/);
  assert.doesNotMatch(html,/data-act="client-add"|grant-empty-state|Alege primul apel oficial/);
 }
});
test('populated flows keep firm filter, dossier controls, feedback and portfolio drilldown',()=>{
 const html=grantReviewsHTML({reviews:[review],feedback:{}},firms);
 assert.match(html,/data-grant-client-filter/);assert.match(html,/data-act="grant-match-review:synthetic-call"/);
 assert.match(html,/data-grant-form="feedback"/);assert.match(html,/data-grant-form="review"/);assert.match(html,/data-grant-form="archive"/);
 assert.doesNotMatch(html,/<script>|grant-empty-state/);
 const p=grantPortfolioHTML({today:portfolio.today,rows:[row]},'review',0,{clientCount:1});
 assert.match(p,/data-grant-digest="group"/);assert.match(p,/data-review="synthetic-call"/);
 assert.doesNotMatch(p,/<script>|grant-empty-state/);
});
