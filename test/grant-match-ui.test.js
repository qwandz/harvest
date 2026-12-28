import test from 'node:test';
import assert from 'node:assert/strict';
import {grantMatchPageHTML,grantMatchAssessmentHTML,grantMatchEditorHTML} from '../src/grant-match-ui.js';
const clients=[{id:'synthetic',name:'Firma <script>fictivă</script>',cui:'12345678'}];
const row={review_id:'synthetic-review',client_id:'synthetic',title:'Apel <script>fictiv</script>',review_revision:'current',review_archived_at:null,legacy_verified:true,review_deadline:'2026-01-01',match:{revision:'match-rev',review_revision:'current',data:{guide_url:'https://europa.eu/example',guide_version:'v1',full_rules_confirmed:true,call_status:'open',source_checked_on:'2025-12-01',deadline_utc:'2026-01-01T15:00:00Z',deadline_timezone:'Europe/Bucharest',criteria:[{category:'legal',criterion:'Condiție <script>',rule_reference:'Capitol 1',status:'met',evidence:'Fapt declarat',evidence_reviewed_on:'2025-12-01',reason:''}]},updated_at:'2025-12-01'},assessment:{status:'recommend_prepare',reasons:['Synthetic reason <b>']}};
test('firm first; no editor or client data outside explicit scope',()=>{
 const html=grantMatchPageHTML(clients,'synthetic');
 assert.match(html,/value="synthetic" selected/);assert.match(html,/Încarcă dosarele firmei/);
 assert.doesNotMatch(html,/<script>|data-gm-form="save"/);
 assert.doesNotMatch(grantMatchPageHTML(clients,'other'),/value="other"/);
});
test('recommendation explicitly conditional; stale and archived cannot appear as positive',()=>{
 const html=grantMatchAssessmentHTML(row);
 assert.match(html,/Recomandare de pregătire \/ aplicare, condiționată/);
 assert.match(html,/numai după reconfirmarea/);
 assert.match(html,/nu depune nimic/);
 assert.match(html,/&lt;script&gt;fictiv&lt;\/script&gt;/);
 assert.match(html,/&lt;b&gt;/);
 const stale=grantMatchAssessmentHTML({...row,review_revision:'new'});
 assert.match(stale,/Revizie schimbată/);assert.doesNotMatch(stale,/Recomandare de pregătire \/ aplicare/);
 const archived=grantMatchAssessmentHTML({...row,review_archived_at:'2025-12-02'});
 assert.match(archived,/Dosar arhivat/);assert.doesNotMatch(archived,/Recomandare de pregătire \/ aplicare/);
});
test('progressive 10 categories, exact evidence and timezone fields, archived readonly',()=>{
 const html=grantMatchEditorHTML(row,'2025-12-01');
 assert.equal((html.match(/data-gm-category=/g)||[]).length,10);
 assert.equal((html.match(/data-gm-rule=/g)||[]).length,1);
 assert.match(html,/<details open><summary>Ghidul/);
 assert.match(html,/40 condiții/);assert.match(html,/name="full_rules_confirmed" checked/);
 assert.match(html,/name="deadline_utc" type="text" value="2026-01-01T15:00:00Z"/);
 assert.match(html,/name="deadline_timezone" type="text" value="Europe\/Bucharest"/);
 assert.match(html,/name="evidence"/);assert.match(html,/name="evidence_reviewed_on"/);
 assert.match(html,/name="rule_reference"/);assert.match(html,/name="reason"/);
 assert.doesNotMatch(html,/<script>/);
 const stale=grantMatchEditorHTML({...row,review_revision:'new'},'2025-12-01');
 assert.doesNotMatch(stale,/name="full_rules_confirmed" checked/);
 const archived=grantMatchEditorHTML({...row,review_archived_at:'2025-12-02'},'2025-12-01');
 assert.match(archived,/<fieldset disabled>/);assert.doesNotMatch(archived,/Salvează analiza și recalculează evaluarea/);
});
