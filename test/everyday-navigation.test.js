import test from 'node:test';
import assert from 'node:assert/strict';
import {WORKSPACE_SECTIONS} from '../src/workspace-navigation.js';
import {PRESET_IDS} from '../src/workspace-presets.js';
import {allToolsCount,filterTools,mountAllTools} from '../src/workspace-preset-ui.js';
import {everydaySections,everydayDestination,everydayParent,everydayNav,everydayLabel} from '../src/everyday-navigation.js';
test('everyday navigation never displays all tools: seven top destinations, with direct connections and 2–4 topics/actions per selection',()=>{
 const canonical=WORKSPACE_SECTIONS.flatMap(g=>g.items.map(i=>i[0]));
 for(const preset of PRESET_IDS){
  const sections=everydaySections(preset),nav=everydayNav(preset);assert.equal(sections.length,5);assert.equal(nav.length,7);assert.deepEqual(nav[1],['connections','plug','Conexiuni']);
  const routes=[],topicIds=[];
  for(const section of sections){assert(section.title&&section.description);assert(section.topics.length>=2&&section.topics.length<=4);assert.equal(everydayDestination(preset,section.id).section.id,section.id);
   for(const topic of section.topics){topicIds.push(topic.id);assert(topic.title&&topic.description);assert(topic.items.length>=2&&topic.items.length<=4);assert.equal(everydayLabel(preset,topic.id),topic.title);
    for(const item of topic.items){assert(item);assert(canonical.includes(item[0])||item[0]==='accountant-control');routes.push(item[0]);assert.equal(everydayParent(preset,item[0]).section.id,section.id);assert.equal(everydayParent(preset,item[0]).topic.id,topic.id)}
   }
  }
  assert.equal(routes.length,new Set(routes).size);assert.equal(topicIds.length,new Set(topicIds).size);assert(routes.length<allToolsCount/2);
  for(const id of canonical)assert(everydayParent(preset,id)?.section.id,id);
  assert.equal(everydayDestination(preset,'__proto__'),null);
 }
 assert.equal(allToolsCount,132);assert.equal(filterTools('').flatMap(g=>g.items).length,132);
});
test('advanced catalogue groups stay closed without query and results open only on explicit search',()=>{
 const listeners={},input={value:'',addEventListener:(event,cb)=>listeners[event]=cb,removeEventListener(){}},out={innerHTML:''},result={textContent:''};
 mountAllTools({querySelector:selector=>({'#all-tools-search':input,'#all-tools-groups':out,'#all-tools-results':result}[selector])},()=> '');
 assert.equal((out.innerHTML.match(/<details /g)||[]).length,12);assert(!out.innerHTML.includes(' open>'));assert.equal((out.innerHTML.match(/class="tool-row" /g)||[]).length,132);
 input.value='SAF-T';listeners.input();assert(!out.innerHTML.includes('<details'),'results are one plain list');assert(out.innerHTML.includes('nav:saft-source'));assert(!out.innerHTML.includes('nav:clients'));
});

test('compact pilot warning remains visible and retains the exact limits and restricted services',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
 const row=source.split('\n').find(line=>line.startsWith('const pilotBanner='));
 assert(row.includes('<details class="pilot-banner pilot-banner-compact"><summary><strong>Plan Gratuit · acces de lansare</strong>'));
 for(const required of ['PILOT.clients','PILOT.documents','75 MB','Conexiunile reale ANAF/SAGA și plățile nu sunt active','href="#preturi"'])assert(row.includes(required));
});
