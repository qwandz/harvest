import test from 'node:test';import assert from 'node:assert/strict';import {firmPathHTML,firmConnectionRows,firmEvidence,firmWorkspaceHTML,validFirmSummary,firmSummaryHTML} from '../src/firm-workspace-ui.js';
const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',period='2026-12',today='2026-12-30';
test('company panels only show exact scoped connection metadata and separate cabinet authorizations',()=>{
 const checks=[{client_id:a,provider:'anaf',state:'verified',checked_at:today},{client_id:b,provider:'saga',state:'verified'},{client_id:a,provider:'registry',state:'verified'}];
 const savedConnections=[{client_id:a,provider:'fgo',state:'verified'},{client_id:b,provider:'oblio',state:'verified'},{client_id:a,provider:'sorted',state:'connected',real_enabled:false},{client_id:a,provider:'etransport',state:'ready',environment:'test'}];
 const data={checks,savedConnections,anaf:{connected:true,callbackMatches:true},saga:{connected:true,state:'ready'}};
 const first=firmConnectionRows(a,data),second=firmConnectionRows(b,data);
 assert(first.rows.some(x=>x.family==='anaf'&&x.verified));assert(first.rows.some(x=>x.family==='provider-fgo'&&x.verified));assert(first.rows.some(x=>x.family==='etransport'&&!x.verified));assert(!first.rows.some(x=>x.family==='provider-oblio'||x.family==='registry'||x.family==='saga'));
 assert(first.cabinet.some(x=>x.family==='saga'&&!x.verified));assert(second.rows.some(x=>x.family==='saga'&&x.verified));assert(second.rows.some(x=>x.family==='provider-oblio'));assert(!second.rows.some(x=>x.family==='provider-fgo'));
 const html=firmWorkspaceHTML({...data,firm:{id:a,name:'Firma <Test>',cui:'12345678'},period,today,docs:[],tasks:[]});
 assert(html.includes('Firma &lt;Test&gt;'));assert(html.includes('#view=connections&amp;service=provider-fgo&amp;firm='+a));assert(!html.includes('provider-oblio'));assert(!html.includes(b));assert(html.includes('#view=exports&amp;firm='+a));assert(html.indexOf('data-firm-path')<html.indexOf('Conexiuni și programe'),'the month comes first');assert(html.includes('Conexiuni la nivelul cabinetului'));
 assert.deepEqual(firmConnectionRows(a,{...data,pilot:true}),{rows:[],cabinet:[]});
});
test('firm local evidence is company and work-period scoped and exact result validator rejects wrong scope',()=>{
 const result=firmEvidence(a,{docs:[{client_id:a,status:'review'},{client_id:b,status:'approved'}],tasks:[{client_id:a,period,status:'open',due_date:'2026-12-29'},{client_id:a,period:'2026-11',status:'done'},{client_id:b,period,status:'done'}],period,today});
 assert.equal(result.documents.review,1);assert.equal(result.documents.approved,0);assert.equal(result.tasks.total,1);assert.equal(result.tasks.overdue,1);
 const doc={total:5,review:1,approved:1,exported:1,rejected:1,invalid:1},t={total:5,open:1,submitted:1,done:2,cancelled:1,overdue:1};
 const summary={client_id:a,period,documents:doc,month_documents:{total:1,review:1,approved:0,exported:0,rejected:0,invalid:0},tasks:t,unread_messages:7};
 assert(validFirmSummary(summary,a,period));assert(!validFirmSummary(summary,b,period));assert(!validFirmSummary(summary,a,'2026-11'));
 const html=firmSummaryHTML(a,summary,{exact:true,periodLabel:'Decembrie'});assert(html.includes('Documente active · toate perioadele'));assert(html.includes('Luna de lucru · Decembrie'));assert(html.includes('<b>2 / 4</b>'));assert(html.includes('<b>7</b>'));assert(html.includes('Date indisponibile'));assert(html.includes('Mesaje necitite · toate perioadele'));
});

test('one firm shows five steps and one main action, the first that is still open',()=>{
 const row={id:a,asked:0,docs:3,review:0,first_review:null,approved:2,exported:0,bank_rows:0,bank_open:0,first_bank:null,decl:1,decl_open:1,decl_late:1};
 const html=firmPathHTML(row,period);
 assert.equal(html.match(/<li /g).length,5);assert.equal(html.match(/class="btn small"/g).length,1);assert.equal(html.match(/aria-current="step"/g).length,1);
 assert.match(html,/data-urgent aria-current="step"/);assert(html.includes('data-act="client-declarations:'+a+'" data-month="2026-12"'));
 assert(html.includes('#view=exports&amp;firm='+a+'&amp;period=2026-12'),'approved invoices go straight to SAGA');
 assert(!html.includes('Luna este gata'));assert(firmPathHTML({...row,exported:3,approved:0,bank_rows:4,decl_open:0},period).includes('Luna este gata'));
});
