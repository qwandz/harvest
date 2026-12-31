import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderSagaExportWorkspace} from '../src/saga-export-ui.js';
import {receiptStage,receiptTitle} from '../src/saga-receipt-ui.js';
test('SAGA workspace puts the work first and the optional connection last, with one company scope and explicit independent modes',()=>{
 const html=renderSagaExportWorkspace({
  hero:(a,b)=>'<h1>'+b+'</h1>',
  button:(action,label)=>'<button data-act="'+action+'">'+label+'</button>',
  icon:()=>'',formErr:()=>'',date:x=>x,
  clients:[{id:'firm-a',name:'Firm & A',cui:'1234'}],
  initial:{client:'firm-a',period:'2026-12',tab:'invoices'},
  saga:{state:'ready',connected:true},
  exports:[{id:'one',client_id:'firm-a',client_name:'Firm A',created_at:'2026-12-31',document_ids:'["1","2"]',saga_state:'not_sent'}]
 });
 assert(html.indexOf('CONEXIUNE SAGA WEB')>html.indexOf('data-saga-panel="history"'));
 assert(html.includes('Cheie configurată'));
 assert(html.includes('data-act="connection-service:saga"'));
 assert.equal((html.match(/<select /g)||[]).length,1);
 assert.match(html,/data-saga-panel="receipts" hidden/);
 assert.match(html,/data-saga-panel="invoices">/);
 assert.match(html,/type="hidden" name="client_id" id="client_id" value="firm-a"/);
 assert.match(html,/Cel mult 100 de facturi în lei/);
 assert(html.includes('data-act="saga-send:one"'));
 assert(html.includes('href="/api/exports/one"'));
 assert(html.includes('data-act="z-summary"'));
 assert(html.includes('Firm &amp; A'));
});
test('receipt stages route only one category and names conceal generated identifiers',()=>{
 assert.equal(receiptTitle({name:'159eb231-faa7-43bc-b6d6-d785d6c3527d.jpeg'}),'Bon fără număr');
 assert.equal(receiptTitle({number:'00011',name:'other'}),'Bon 00011');
 assert.equal(receiptTitle({name:'Factura_scan.png'}),'Factura_scan.png');
 const r={status:'approved',issues:[],classification:null,ready:false};
 assert.equal(receiptStage(r),'classify');
 assert.equal(receiptStage({...r,status:'review',issues:['Reason']}),'review');
 assert.equal(receiptStage({...r,issues:['Reason']}),'blocked');
 assert.equal(receiptStage({...r,classification:{},ready:true}),'ready');
 assert.equal(receiptStage({...r,classification:{},ready:true},true),'classify');
 assert.equal(receiptStage({...r,status:'exported'}),'done');
});

test('company workspace links can prefill an authorized SAGA firm without selecting another client',()=>{const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');assert.match(app,/requested==='exports'&&S.clients.some\(c=>c.id===params.get\('firm'\)\)/);assert.match(app,/sagaReceiptState=\{owner:m.user.id,client:params.get\('firm'\)/);});

test('SAGA shows actor and Romanian time without offering a new submission on uncertain outcomes or cooldown',()=>{
 const entries=['unknown','queued','rejected','sending','not_sent'].map((saga_state,n)=>({id:String(n),saga_state,started_at:'2026-12-30 09:55:00',started_by:'A & B'}));
 const view=retryAt=>renderSagaExportWorkspace({hero:()=>'',button:id=>id,icon:()=>'',formErr:()=>'',date:x=>x,saga:{state:'ready',retryAt},exports:entries});
 const html=view(null);
 assert.match(html,/11:55.*București/);assert.match(html,/A &amp; B/);
 assert.deepEqual(html.match(/saga-send:\d/g),['saga-send:4']);
 assert.doesNotMatch(view(1900000000),/saga-send:/);
});
