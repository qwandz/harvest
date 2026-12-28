import test from 'node:test';import assert from 'node:assert/strict';
import {unzipSync,strFromU8} from 'fflate';
import {emptyGrantStudio,calculateGrantStudio} from '../src/grant-studio-model.js';
import {grantPackPath,GRANT_PACK_MAX_BYTES,GRANT_PACK_MAX_FILES} from '../src/grant-pack-common.js';
import {buildGrantPack,grantPackCSVCell,grantPackReport,validateGrantPackPreview} from '../src/grant-pack-report.js';
import {prepareGrantPack} from '../src/grant-pack-client.js';
const id='a1234567-1234-1234-1234-123456789abc',rev='b1234567-1234-1234-1234-123456789abc';
const bytes=new TextEncoder().encode('Private synthetic file');
const digest=async b=>Buffer.from(await crypto.subtle.digest('SHA-256',b)).toString('hex');
async function fixture(){
 const data=emptyGrantStudio();
 Object.assign(data.budget.guide,{url:'https://ec.europa.eu/synthetic-guide',version:'v1',date:'2025-01-01',reviewedDate:'2025-02-01',rateBps:5025,capCents:6000,capRule:'capped',vatRule:'ineligible',rateReference:'p1',capReference:'p2',vatReference:'p3',conditions:'uniform',conditionsReference:'p4',verified:true,requirementsComplete:true,currentReviewConfirmed:true,ownWritingRule:'prohibited',ownWritingReference:'p5',evidenceReferences:[id]});
 data.budget.lines=[{id:'l',label:'=HYPERLINK("https://evil.invalid")',netCents:15001,vatCents:2850,eligibility:'eligible',reference:'p6',evidenceReferences:[id]}];
 data.forecast={months:[{month:'2025-01',revenueCents:10001,costCents:7000,cashInCents:5000,cashOutCents:8000}],openingCashCents:2000,revenueChangeBps:0,costChangeBps:0,cashInChangeBps:0,cashOutChangeBps:0,assumptions:'User supplied assumptions'};
 for(const k of Object.keys(data.project))data.project[k]='<script>alert(1)</script>';
 data.checklist=[{id:'r1',label:'\t=1+1',status:'confirmed',reference:'p8',rationale:'',evidenceReferences:[id]}];
 const source_hash=await digest(bytes),source_version='a'.repeat(64),file={document_id:id,name:'../../evil<script>.pdf',mime:'application/pdf',path:grantPackPath(id,'application/pdf'),kind:'other',status:'review',size:bytes.length,etag:'opaque-etag',source_hash,source_version};
 const manifest={schema:1,review:{id:rev,title:'<img onerror=alert(1)>',source_url:'https://ec.europa.eu/synthetic-guide',deadline:'2025-03-01'},frozen_revision:rev,match_revision:'c',frozen_at:'2025-02-01T00:00:00Z',data,readiness:calculateGrantStudio(data),evidence:[{document_id:id,source_hash,source_version}]};
 return {schema:1,revision:rev,firm:{id,name:'Synthetic firm',cui:'12345678'},manifest,match:{criteria:[{category:'guide',criterion:'=formula',rule_reference:'p1',status:'met',evidence:'Synthetic',evidence_reviewed_on:'2025-02-01',reason:''}]},legacy_checklist:{guide:{status:'verified',evidence:'p1'}},files:[file],total_bytes:bytes.length,max_files:GRANT_PACK_MAX_FILES,max_bytes:GRANT_PACK_MAX_BYTES};
}
test('packet exact paths, report escapes, spreadsheet formulas neutralized, local original hash required',async()=>{
 const p=await fixture();assert.equal(p.manifest.readiness.readyToFreeze,true);
 assert.throws(()=>grantPackPath('../path','application/pdf'));assert.equal(grantPackPath(id,'text/html'),'originale/'+id+'.bin');
 const report=grantPackReport(p);assert.ok(report['raport-pregatire.html'].includes('&lt;script&gt;'));assert.ok(!report['raport-pregatire.html'].includes('<script>'));assert.ok(!report['raport-pregatire.html'].includes('<img'));assert.match(report['raport-pregatire.html'],/Content-Security-Policy/);assert.match(report['raport-pregatire.html'],/50\.25 %/);
 assert.match(report['buget.csv'],/"'=HYPERLINK/);assert.match(report['cerinte.csv'],/"'\t=1\+1/);assert.match(report['buget.csv'],/150\.01/);assert.match(report['prognoza.csv'],/User supplied assumptions/);assert.equal(grantPackCSVCell('-1.00'),'"-1.00"');
 for(const x of ['=x','  +x','\uFEFF@x','\rfoo','-x','\x01=bad'])assert.ok(grantPackCSVCell(x).startsWith('"\''));
 const zip=await buildGrantPack(p,new Map([[id,bytes]])),entries=unzipSync(zip);
 assert.deepEqual(Object.keys(entries).sort(),['manifest.json','raport-pregatire.html','cerinte.csv','criterii.csv','buget.csv','prognoza.csv',p.files[0].path].sort());
 assert.deepEqual(entries[p.files[0].path],bytes);const m=JSON.parse(strFromU8(entries['manifest.json']));assert.equal(m.firm_current.id,id);assert.equal(m.originals[0].name,'../../evil<script>.pdf');assert.equal('etag' in m.originals[0],false);
 await assert.rejects(buildGrantPack(p,new Map([[id,new Uint8Array(bytes.length)]])),/SHA-256/);
 await assert.rejects(buildGrantPack(p,new Map()),/complete/);
});
test('preview rejects malformed, duplicate, oversized or unsealed entries; all-or-nothing on stale final preview',async()=>{
 const p=await fixture();
 for(const change of [x=>x.files[0].path='../evil.pdf',x=>x.files[0].source_hash='b'.repeat(64),x=>x.files.push({...x.files[0]}),x=>x.total_bytes=GRANT_PACK_MAX_BYTES+1,x=>x.files[0].size=0,x=>x.manifest.frozen_revision=id]){const bad=structuredClone(p);change(bad);assert.throws(()=>validateGrantPackPreview(bad));}
 const scope={client:id,review:rev,revision:rev};let calls=0,fetches=0;
 const response=()=>new Response(bytes,{headers:{'Content-Length':String(bytes.length)}});
 await assert.rejects(prepareGrantPack({api:async()=>{calls++;return p},scope,preview:p,confirm:false,fetcher:async()=>{fetches++;return response()}}),/Confirmă/);assert.equal(calls,0);assert.equal(fetches,0);await assert.rejects(prepareGrantPack({api:async()=>p,scope:{...scope,client:rev},preview:p,confirm:true}),/reviziei/);
 const zip=await prepareGrantPack({api:async()=>{calls++;return p},scope,preview:p,confirm:true,fetcher:async(_url,opt)=>{assert.equal(JSON.parse(opt.body).confirm,true);fetches++;return response()}});
 assert.equal(calls,2);assert.equal(fetches,1);assert.deepEqual(unzipSync(zip)[p.files[0].path],bytes);
 let n=0;
 await assert.rejects(prepareGrantPack({api:async()=>{const next=structuredClone(p);if(++n===2)next.files[0].etag='changed';return next;},scope,preview:p,confirm:true,fetcher:async()=>response()}),/Sursele s-au modificat/);
 await assert.rejects(prepareGrantPack({api:async()=>p,scope,preview:p,confirm:true,fetcher:async()=>new Response(new Uint8Array(bytes.length+1))}),/depășește/);
 await assert.rejects(prepareGrantPack({api:async()=>p,scope,preview:p,confirm:true,fetcher:async()=>new Response(new Uint8Array(bytes.length-1))}),/incomplet/);
});
