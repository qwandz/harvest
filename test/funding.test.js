import test from 'node:test';
import assert from 'node:assert/strict';
import {unzipSync,strFromU8} from 'fflate';
import {PROGRAMMES,NETWORK,SOON,QUESTIONS,COUNTIES,matchProgramme,matchFirm,formFromName,countyFromAddress} from '../src/funding-programmes.js';
import {planFor,plainSection} from '../src/funding-plan.js';
import {docxFile} from '../src/docx-file.js';
import {openCabinet,PASSWORD,SECRET} from './support/cabinet.js';
const at=Date.parse('2027-01-02T09:00:00Z'),all={form:'srl',county:'Cluj',size:'micro',trouble:'no',hiring:'yes',staff:'yes',credit:'yes',equity:'yes',fleet:'yes',digital:'yes',park:'yes',research:'yes',project:'yes',domain:'build',deep:'yes',partner:'yes',women:'yes',age:'y3',cyber:'yes',audit:'yes',abroad:'yes'},p=id=>PROGRAMMES.find(x=>x.id===id);
test('the programme list is complete, sourced and free of double ids',()=>{
 assert.equal(new Set(PROGRAMMES.map(x=>x.id)).size,PROGRAMMES.length);assert.equal(Object.keys(COUNTIES).length,42);
 for(const x of PROGRAMMES){assert.match(x.source.url,/^https:\/\/(www\.anofm\.ro|www\.fngcimm\.ro|regionordvest\.ro|regiosudest\.ro|ec\.europa\.eu|www\.erasmus-entrepreneurs\.eu)\//);assert.match(x.checked,/^20\d\d-\d\d-\d\d$/);assert(x.firm.length&&x.cabinet.length&&x.confirm.length&&x.where&&x.how&&x.limit&&planFor(x.kind),x.id);assert(x.rules.every(r=>r.region||QUESTIONS[r.fact]&&r.in.every(v=>QUESTIONS[r.fact].options.some(o=>o[0]===v))),x.id)}
 for(const x of [...NETWORK.map(n=>n.url),...SOON.map(s=>s.source.url)])assert.match(x,/^https:\/\//);
});
test('a programme shows only when every known condition is met; a missing answer is asked, never assumed',()=>{
 const missing=PROGRAMMES.map(x=>x.id).filter(id=>!matchFirm(all,at).yes.includes(id));assert.deepEqual(missing,['eu-mat4eu','eu-farm360','eu-nascha','fng-centru','se-delta-micro']);
 assert.deepEqual(matchFirm({},at).yes,[]);assert.equal(matchFirm({trouble:'yes'},at).ask.length,0);
 assert.deepEqual(matchProgramme(p('anofm-someri'),{trouble:'no'},at),{state:'ask',ask:'hiring'});assert.equal(matchProgramme(p('fng-instant'),{...all,size:'large'},at).state,'no');
 assert.equal(matchProgramme(p('fng-garantis'),{...all,equity:'no'},at).state,'no');assert.equal(matchProgramme(p('fng-garantis'),{...all,form:'pfa',equity:'no'},at).state,'yes');
 assert.equal(matchProgramme(p('nv-114'),all,Date.parse('2027-01-18T08:00:00Z')).state,'closed');assert.equal(matchProgramme(p('nv-114'),all,Date.parse('2027-01-18T07:59:59Z')).state,'yes');
 assert.equal(matchFirm({county:'Ilfov'},at).soon.length,4);assert.equal(matchFirm({county:'Ilfov',trouble:'yes'},at).soon.length,0);
 assert.deepEqual(matchFirm({county:'Iași'},at).soon.map(s=>s.name),['Cercetare în colaborare cu IMM, apelul 2']);
 assert.equal(matchFirm({county:'Galați'},at).soon.length,6);assert.equal(matchFirm({county:'Tulcea'},at).soon.length,8);assert.equal(matchFirm({county:'Tulcea',size:'large'},at).soon.length,0);
 const delta={form:'srl',county:'Tulcea',size:'micro',trouble:'no',delta:'yes',staff:'yes',profit:'yes',age:'y3'},d=(f,t=at)=>matchProgramme(p('se-delta-micro'),{...delta,...f},t).state;
 assert.equal(d({}),'yes');assert.equal(d({county:'Constanța'}),'yes');for(const f of [{county:'Galați'},{size:'small'},{delta:'no'},{profit:'no'},{staff:'no'},{age:'m6'},{form:'pfa'}])assert.equal(d(f),'no',JSON.stringify(f));
 assert.equal(d({profit:undefined}),'ask');assert.equal(d({},Date.parse('2027-01-29T12:00:00Z')),'closed');assert.equal(d({},Date.parse('2027-01-29T11:59:59Z')),'yes');
 const tech={form:'srl',project:'yes',deep:'yes'},names=f=>matchFirm(f,at).soon.map(s=>s.name);assert(names(tech).includes('TechUp România, tehnologii avansate'));assert.deepEqual(names({...tech,deep:'no'}),[]);assert.deepEqual(names({...tech,form:'pfa'}),[]);
 assert.deepEqual(matchFirm({project:'yes',domain:'transport',size:'small'},at).soon.map(s=>s.name),['RESIST II, inovare în transport și auto']);
 assert(!matchFirm({...all,project:'no'},at).yes.some(id=>['eu-eic','eu-womentech','eu-eurostars','eu-amaltea'].includes(id)));assert(!matchFirm({...all,age:'y5'},at).yes.includes('eu-womentech'));assert(!matchFirm({...all,form:'pfa'},at).yes.includes('eu-eic'));assert.equal(matchFirm({county:'Ilfov'},Date.parse('2027-07-01T00:00:00Z')).soon.length,0);
});
test('form and county come from the data only when they are clear',()=>{
 assert.deepEqual(['X S.R.L.','ION P.F.A.','BETA S.A.','ION I.I.','SA FIE BINE','Atelier'].map(formFromName),['srl','pfa','sa','ii','','']);
 assert.deepEqual(['JUD. CLUJ, CLUJ-NAPOCA','MUNICIPIUL BUCUREŞTI, SECTOR 2','Str. Brașov 3, Jud. Sibiu','str Alba, Oradea Bihor','Jud. Caraș-Severin',''].map(countyFromAddress),['Cluj','București','Sibiu','','Caraș-Severin','']);
});
test('the Word file opens as a package, escapes text and marks what is missing',()=>{
 const z=unzipSync(docxFile({title:'Plan & <test>',sections:[['Firma','Rând **important**\n- punct\n[de completat: suma]\u0001']]})),d=strFromU8(z['word/document.xml']);
 assert(z['[Content_Types].xml']&&z['_rels/.rels']&&z['word/styles.xml']);assert.match(d,/Plan &amp; &lt;test&gt;/);assert.match(d,/<w:b\/><\/w:rPr><w:t xml:space="preserve">important/);assert.match(d,/highlight w:val="yellow"\/><\/w:rPr><w:t xml:space="preserve">\[de completat: suma\]/);assert.doesNotMatch(d,/\u0001/);
});
test('without the AI the draft keeps the answers and says what is missing',()=>{
 const t=plainSection(p('fng-instant'),'costs',{name:'X',facts:{}},{amount:'100.000'});assert.match(t,/100\.000/);assert.match(t,/\[de completat: pe ce se cheltuiesc/);
});
test('firm page, file, client requests and drafts stay inside the cabinet',{timeout:60000},async()=>{
 const sent=[];let reply='Firma F1 cere 150.000 lei. [de completat: piața]';
 const c=await openCabinet({env:{AI:{run:async(m,i)=>{sent.push(i);return {choices:[{message:{content:reply}}],usage:{prompt_tokens:10,completion_tokens:10}}}}}});try{
  const owner=await c.enter('/setup',{workspace:'Synthetic',name:'Owner',username:'funding',email:'funding@example.invalid',secret:SECRET,password:PASSWORD}),firm=(await c.post('/clients',{name:'DEMO SRL',cui:'12345678'},owner,201)).client.id;
  const stranger=await c.enter('/register',{username:'strain',workspace:'Alt cabinet',name:'Alt',password:PASSWORD,password_confirmation:PASSWORD,pilot_ack:true},'192.0.2.22');
  let d=await c.json('/funding?client='+firm,{cookie:owner});assert.equal(d.facts.form,'srl');assert.deepEqual([d.yes.length,d.revision,d.questions[0]],[0,0,'trouble']);
  await c.json('/funding?client='+firm,{cookie:stranger,code:404});await c.post('/funding/facts',{client:firm,facts:{trouble:'no'},revision:0},stranger,404);
  await c.post('/funding/open',{client:firm,programme:'fng-instant'},owner,400);await c.post('/funding/facts',{client:firm,facts:{size:'huge'},revision:0},owner,400);
  d=await c.post('/funding/facts',{client:firm,facts:{trouble:'no',credit:'yes',size:'micro'},revision:0},owner);await c.post('/funding/facts',{client:firm,facts:{equity:'yes'},revision:0},owner,409);
  d=await c.post('/funding/facts',{client:firm,facts:{equity:'yes'},revision:1},owner);assert.equal(d.facts.credit,'yes');assert(d.yes.includes('fng-instant'));
  const o=await c.post('/funding/open',{client:firm,programme:'fng-instant'},owner,201);assert.equal((await c.post('/funding/open',{client:firm,programme:'fng-instant'},owner,201)).case,o.case);
  const id=o.case,rev=async()=>(await c.DB.prepare('SELECT revision r FROM funding_cases WHERE id=?').bind(id).first()).r,save=async(x,code=200,cookie=owner)=>c.post('/funding/save',{id,revision:await rev(),...x},cookie,code);
  await save({done:['f-imm']},404,stranger);await save({done:['x']},400);d=await save({done:['f-imm','k-0']});assert.deepEqual(d.cases[0].done,['f-imm','k-0']);
  await save({project:{amount:'150.000',goal:'Scrie la ana@exemplu.ro'}});
  const due=new Date(Date.now()+9*864e5).toISOString().slice(0,10);await c.post('/funding/request',{id,items:['crc'],due_date:due},owner,409);
  const invite=await c.post('/invite',{client_id:firm,email:'client@example.invalid'},owner),client=await c.enter('/invite/redeem',{code:new URL(invite.link).hash.split('=')[1],name:'Client',username:'client',password:PASSWORD},'192.0.2.21');
  await c.json('/funding?client='+firm,{cookie:client,code:403});
  d=await c.post('/funding/request',{id,items:['crc'],due_date:due},owner);assert.equal(d.cases[0].asked.crc.status,'open');await c.post('/funding/request',{id,items:['crc'],due_date:due},owner);
  assert.equal((await c.DB.prepare("SELECT count(*) n FROM workflow_tasks WHERE template_key LIKE 'funding:%'").first()).n,1);assert.equal((await c.DB.prepare('SELECT count(*) n FROM client_messages').first()).n,1);
  let r=await c.post('/funding/draft',{id,section:'summary'},owner);assert.equal(r.mode,'ai');assert.match(r.text,/DEMO SRL cere 150\.000 lei/);const asked=JSON.stringify(sent[0]);assert.doesNotMatch(asked,/DEMO SRL|ana@exemplu/);assert.match(asked,/150\.000/);
  reply='Firma F1 va câștiga 987.654 lei.';r=await c.post('/funding/draft',{id,section:'summary'},owner);assert.deepEqual([r.mode,r.reason],['local','figures']);assert.doesNotMatch(r.text,/987/);
  // The chat knows the same answers, and only the accountant gets them.
  reply='Firma F1 poate cere Garanția Instant IMM.';sent.length=0;r=await c.post('/assistant/ask',{question:'Ce finanțare poate lua DEMO SRL?'},owner);assert.match(r.answer,/DEMO SRL poate cere/);assert.equal(r.links[0].act,'client-funding');assert.match(JSON.stringify(sent),/Garanția Instant IMM/);assert.doesNotMatch(JSON.stringify(sent),/DEMO SRL/);
  sent.length=0;await c.post('/assistant/ask',{question:'Ce finanțare poate lua firma mea?'},client);assert.doesNotMatch(JSON.stringify(sent),/Instant IMM/);
  let v=(await c.json('/funding?client='+firm,{cookie:owner})).revision;for(let i=0;i<60;i++)v=(await c.post('/funding/facts',{client:firm,facts:{age:i%2?'y1':'y3'},revision:v},owner)).revision;
  await save({state:'submitted'},400);await save({state:'submitted',submitted_on:'2026-12-31',reference:'12/2027'});await c.post('/funding/draft',{id,section:'summary'},owner);
  await save({state:'refused'});await c.post('/funding/draft',{id,section:'summary'},owner,409);await assert.rejects(c.DB.prepare("UPDATE funding_cases SET programme='zz'").run(),/funding_guard/);
  assert.equal((await c.json('/funding',{cookie:owner})).firms[0].cases,0);
 }finally{await c.close()}
});
