import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogCards,guideCandidatesHTML} from '../src/intelligence-ui.js';
import {grantPortfolioHTML} from '../src/grant-portfolio-ui.js';
import {grantReviewsHTML} from '../src/grant-reviews-ui.js';
import {grantMatchEditorHTML} from '../src/grant-match-ui.js';

const sources=[{id:'synthetic',title:'Sursă fictivă',url:'https://ec.europa.eu/example',status:'cached',successAt:'2027-01-01T00:00:00Z',note:'Dovezile se confirmă'}];
const opportunity={id:'synthetic',title:'Apel <script>fictiv</script>',sourceTitle:'Sursă fictivă',url:'https://ec.europa.eu/example',status:'unknown',summary:'Rezumat declarat',deadlines:[],deadlineUncertain:true,amount:'100 EUR'};
test('editorial catalog: selected source evidence and original item index, no eligibility claim',()=>{
 const html=catalogCards({sources,items:[{...opportunity,id:'other',status:'open'},opportunity]},{visibility:'unknown'});
 assert.match(html,/grant-opportunity-grid/);assert.match(html,/grant-card-deadline/);
 assert.match(html,/grant-card-facts/);assert.match(html,/100 EUR/);assert.match(html,/De verificat în ghid/);
 assert.match(html,/grant-card-footer/);assert.match(html,/data-grant="review" data-index="1"/);
 assert.match(html,/data-grant="filter-unknown"/);assert.match(html,/aria-pressed="true"/);
 assert.match(html,/grant-compact-disclosure grant-source-disclosure/);
 assert.match(html,/data-guide-text maxlength="120000"/);assert.match(html,/data-grant="extract"/);
 assert.match(html,/nu confirmă eligibilitatea/);assert.match(html,/Termen de verificat în ghid/);
 assert.doesNotMatch(html,/<script>|data-index="0"/);
 assert.match(guideCandidatesHTML({status:'ok',candidates:[{line:1,quote:'Nu se depune <document>'}],omitted_long_lines:1}),/Nu se depune &lt;document&gt;/);
});
test('portfolio next-step presentation preserves explicit status and private drill',()=>{
 const row={review_id:'synthetic',client_id:'firm',title:'Apel fictiv',client_name:'Firmă',assessment:{status:'review',reasons:['Verifică sursa']},deadline_utc:null};
 const html=grantPortfolioHTML({today:'2027-01-01',rows:[row]},'review');
 assert.match(html,/grant-editorial-portfolio/);assert.match(html,/grant-portfolio-meta/);
 assert.match(html,/Termen neconfirmat/);assert.match(html,/data-review="synthetic"/);
 assert.match(html,/nu confirmă eligibilitatea oficială/);
 assert.match(grantPortfolioHTML({today:'2027-01-01',rows:[row]}),/Deschide dovezile de verificat · 1/);
});
test('preparation and matching preserve exact create and evidence controls',()=>{
 const review=grantReviewsHTML({reviews:[],feedback:{}},[{id:'firm',name:'Firmă'}],{openCreate:true});
 assert.match(review,/id="grant-review-create"/);assert.match(review,/data-act="grant-mode:discover"/);
 const row={review_id:'synthetic',title:'Apel fictiv',review_revision:'r',match:{data:{criteria:[{category:'legal',criterion:'Condiție',rule_reference:'Capitol',status:'unknown'}]}}};
 const html=grantMatchEditorHTML(row,'2027-01-01');
 assert.match(html,/gm-rule-section/);assert.match(html,/gm-category-grid/);
 assert.match(html,/data-gm-rule="legal"/);assert.match(html,/name="evidence_reviewed_on"/);assert.match(html,/name="full_rules_confirmed"/);
 assert.match(html,/gm-save-panel/);assert.match(html,/data-gm-save-error/);
});
