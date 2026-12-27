import test from 'node:test';import assert from 'node:assert/strict';
import {dailyReviewHTML,dailyDraft} from '../src/daily-review-ui.js';
const clients=[{id:'x',name:'<Client>',cui:'1234'}],filters={client:'',type:'',priority:''};
const row={key:'request:id',type:'request',id:'id',client_id:'x',client_name:'<Client>',title:'<script>alert(1)</script>',priority:'urgent',reason:'waiting',period:'2026-12',created_at:'2026-12-01T00:00:00Z',due_date:'2026-12-26',unread_count:0};
const data={today:'2026-12-27',counts:{document:0,request:1,message:0},priority_counts:{urgent:1,today:0,normal:0},unread_messages:0,matched:1,filtered:1,page:0,next:null,rows:[row],limits:{page:25,max_page:399}};
test('daily queue escapes private source titles and exposes source actions, safe operational labels and explicit bounds',()=>{
 const html=dailyReviewHTML(clients,{filters,data,draft:{...row,text:'<script>never send</script>'}});
 assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.doesNotMatch(html,/<script>/);
 assert.match(html,/Deschide solicitarea/);assert.match(html,/Ciornă de revenire/);assert.match(html,/fără trimitere sau salvare automată/);assert.match(html,/nu aprobă documentul/);assert.match(html,/Termen salvat/);assert.match(html,/data-daily="next" disabled/);
 assert.match(dailyReviewHTML(clients,{filters,data:{...data,truncated:true}}),/maximum 10000 acțiuni/);assert.match(dailyReviewHTML(clients,{filters,data:{...data,rows:[]}}),/nu este o confirmare/);assert.match(dailyReviewHTML(clients,{filters,loading:true}),/Se actualizează/);assert.match(dailyReviewHTML(clients,{filters,error:'<failed>'}),/&lt;failed&gt;/);
});
test('follow-up drafts are neutral, reusable and do not include source content or unsupported claims',()=>{
 for(const r of ['waiting','correction','unavailable','unread','other']){const s=dailyDraft(r);assert.match(s,/Bună ziua/);assert.doesNotMatch(s,/datorie|penalități|obligație legală|<Client>/i)}
 assert.notEqual(dailyDraft('waiting'),dailyDraft('unread'));
});
