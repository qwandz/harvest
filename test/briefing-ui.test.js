import test from 'node:test';
import assert from 'node:assert/strict';
import {briefingHTML,currentBriefingItems,getBriefingRead} from '../src/briefing-ui.js';

const now=new Date('2027-01-15T12:00:00.000Z');
const item=(id,topic,publishedAt,extra={})=>({id,title:'Știre '+id,topic,publishedAt,url:'https://www.anaf.ro/example',sourceId:'synthetic',sourceTitle:'Instituție fictivă',type:'announcement',reason:'Indiciu din titlu',nextCheck:'Consultă originalul',relevant:true,...extra});
const sources=[{id:'synthetic',title:'Sursă <img>',url:'https://www.anaf.ro/',status:'unavailable',attribution:'Sursă publică',licenseNote:'Notă <script>',relevantCount:2}];
const data={items:[
 item('fiscal','fiscal','2027-01-15T11:00:00.000Z',{title:'Titlu <script>fiscal</script>',url:'javascript:alert(1)'}),
 item('boundary','business','2027-01-01T12:00:00.000Z'),
 item('expired','fiscal','2027-01-01T11:59:59.999Z'),
 item('future','funding','2027-01-15T12:00:00.001Z'),
 item('funding','funding','2027-01-14T12:00:00.000Z'),
 item('other','other','2027-01-14T12:00:00.000Z'),
 item('irrelevant','business','2027-01-14T12:00:00.000Z',{relevant:false}),
 item('ambiguous','fiscal','2027-01-14'),
 item('bad','fiscal','2027-01-32T12:00:00.000Z')
],sources,truncated:true,asOf:'2027-01-15T12:00:00.000Z'};
test('strict rolling window shared by badge and page: exact boundary inclusive, old/future/ambiguous excluded',()=>{
 assert.deepEqual(currentBriefingItems(data,now).map(i=>i.id),['fiscal','funding','boundary']);
 assert.deepEqual(currentBriefingItems(data,now.getTime()+1).map(i=>i.id),['future','fiscal','funding']);
 assert.deepEqual(currentBriefingItems(data,new Date('invalid')),[]);
});
test('fiscal/business and funding tabs, safe source links, uncertainty and current-tab marking',()=>{
 const html=briefingHTML(data,new Set(['fiscal']),{now,tab:'fiscal'});
 assert.match(html,/role="tablist"/);assert.match(html,/Fiscal și afaceri/);
 assert.match(html,/id="briefing-tab-fiscal"[^>]+aria-selected="true"/);
 assert.match(html,/data-brief-id="boundary"/);assert.match(html,/Marchează necitită/);
 assert.doesNotMatch(html,/data-brief-id="funding"|data-brief-id="expired"|data-brief-id="future"|data-brief-id="ambiguous"/);
 assert.doesNotMatch(html,/data-act="nav:grant-finder"/);
 assert.match(html,/Portal legislativ|Monitorul Oficial/);
 assert.match(html,/De ce apare aici/);assert.match(html,/Ce verifici în sursa originală/);
 assert.match(html,/Sursă indisponibilă/);assert.match(html,/Listă limitată/);
 assert.match(html,/Nu depunem cereri/);
 assert.match(html,/Titlu &lt;script&gt;fiscal/);assert.doesNotMatch(html,/<script>|href="javascript/);
 const fund=briefingHTML(data,new Set(),{now,tab:'funding'});
 assert.match(fund,/data-act="nav:grant-finder"/);
 assert.match(fund,/id="briefing-tab-funding"[^>]+aria-selected="true"/);
 assert.match(fund,/data-brief-id="funding"/);assert.doesNotMatch(fund,/data-brief-id="fiscal"|data-brief-id="boundary"/);
});
test('loading and error never presented as no-news confirmation; source-free list remains uncertain',()=>{
 const loading=briefingHTML(null,new Set(),{now,loading:true});
 assert.match(loading,/Se verifică sursele oficiale/);assert.doesNotMatch(loading,/Nicio publicație/);
 const failed=briefingHTML(null,new Set(),{now,error:'failed'});
 assert.match(failed,/nu a putut fi încărcat/);assert.doesNotMatch(failed,/Nicio publicație/);
 const cached=briefingHTML(data,new Set(),{now,error:'failed'});
 assert.match(cached,/Actualizarea nu a reușit/);assert.match(cached,/data-brief-id="fiscal"/);
 const empty=briefingHTML({items:[],sources},new Set(),{now});
 assert.match(empty,/Nu înseamnă că nu există noutăți/);
});
test('local read IDs stay isolated by owner; malformed storage fails closed',()=>{
 const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 const values={'harvest-fiscal-read:one':'["x","y",17,null]','harvest-fiscal-read:two':'["z"]','harvest-fiscal-read:bad':'not json'};
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>values[key]??null}});
 try{assert.deepEqual([...getBriefingRead('one')],['x','y']);assert.deepEqual([...getBriefingRead('two')],['z']);assert.deepEqual([...getBriefingRead('bad')],[]);assert.deepEqual([...getBriefingRead('')],[])}
 finally{if(before)Object.defineProperty(globalThis,'localStorage',before);else delete globalThis.localStorage}
});
test('bounded pages keep category counts and render only ten current headlines',()=>{
 const many={items:Array.from({length:24},(_,i)=>item('p'+i,'fiscal','2027-01-14T12:00:00Z')),sources};
 const first=briefingHTML(many,new Set(),{now,page:0}),last=briefingHTML(many,new Set(),{now,page:2});
 assert.equal((first.match(/data-brief-id=/g)||[]).length,10);
 assert.equal((last.match(/data-brief-id=/g)||[]).length,4);
 assert.match(first,/Pagina 1 \/ 3/);assert.match(last,/Pagina 3 \/ 3/);
 assert.match(first,/24 necitite/);
});
test('editorial masthead integrates real counts and semantic topic cards with accessible icons',()=>{
 const html=briefingHTML(data,new Set(['fiscal']),{now,tab:'fiscal'});
 assert.match(html,/<header class="briefing-masthead">.*role="tablist".*<\/header>/);
 assert.match(html,/data-topic="fiscal"[^>]*role="tab"/);
 assert.match(html,/briefing-tab-count">1 necitite/);
 assert.match(html,/data-brief-topic="fiscal"/);
 assert.match(html,/briefing-publication/);
 assert.match(html,/aria-hidden="true" focusable="false"/);
 assert.doesNotMatch(html,/↗/);
 const pending=briefingHTML(data,new Set(),{now,loading:true});
 assert.match(pending,/briefing-masthead is-refreshing/);
 assert.match(pending,/data-briefing="refresh" disabled/);
});
