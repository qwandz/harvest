import test from 'node:test';
import assert from 'node:assert/strict';
import {presetChooserHTML,presetSettingsHTML,presetHomeHTML,allToolsHTML,allToolsCount,filterTools} from '../src/workspace-preset-ui.js';
import {WORKSPACE_PRESETS,PRESET_IDS} from '../src/workspace-presets.js';
import {WORKSPACE_SECTIONS,routeAction} from '../src/workspace-navigation.js';
import {profileMenuHTML} from '../src/profile-menu.js';
const ic=()=> '';
test('preset chooser only exposes three known values with exactly one explicit default selection',()=>{
 for(const id of PRESET_IDS){const html=presetChooserHTML(ic,id);
 assert.equal((html.match(/name="workspace_preset"/g)||[]).length,3);
 assert.equal((html.match(/ checked required/g)||[]).length,1);
 assert.ok(html.includes('value="'+id+'" checked required'));
 assert.match(html,/fieldset/);assert.match(html,/legend/);}
 assert.match(presetChooserHTML(ic,'<script>'),/value="accountant" checked required/);
 assert.doesNotMatch(presetChooserHTML(ic,'<script>'),/<script>/);
});
test('settings require explicit confirmation and only owner profile offers this action',()=>{
 const form=presetSettingsHTML(ic,'law');assert.match(form,/id="workspace-preset-form"/);assert.match(form,/name="confirm" required/);assert.match(form,/permisiunile/);
 for(const role of ['accountant','client','collaborator'])for(const variant of ['sidebar','top']){
 const menu=profileMenuHTML({name:'Synthetic',role},ic,variant,'Administrator');
 assert.equal(menu.includes('data-act="workspace-preset-settings"'),role==='accountant');
 assert.equal(menu.includes('Administrator'),role==='accountant');}
});
test('non-accounting dashboard shortcuts link only to tools present in the canonical catalog',()=>{
 const actions=new Set(WORKSPACE_SECTIONS.flatMap(g=>g.items.map(i=>routeAction(i[0]))));
 for(const id of ['law','business']){
 const home=presetHomeHTML(ic,id);assert.match(home,/data-act="workspace-preset-settings"/);
 for(const r of WORKSPACE_PRESETS[id].recommended){assert.ok(actions.has(r.action));assert.ok(home.includes('data-act="'+r.action+'"'));}
 assert.match(home,id==='law'?/Nu este un sistem de dosare judiciare/:/nu reprezintă contabilitate statutară/);}
});
test('complete searchable catalog has each canonical action exactly once and searches accent-insensitively',()=>{
 const rows=filterTools('').flatMap(g=>g.items);assert.equal(rows.length,allToolsCount);
 assert.equal(new Set(rows.map(i=>i[0])).size,rows.length);
 assert.equal(rows.length,132);
 assert.equal(rows.filter(i=>i[0]==='accountant-control').length,1);
 const byRoute=x=>[...x].sort((a,b)=>a[0]<b[0]?-1:1);assert.deepEqual(byRoute(rows.filter(i=>i[0]!=='accountant-control')),byRoute(WORKSPACE_SECTIONS.flatMap(g=>g.items)));
 assert.ok(filterTools('centrul de control').some(g=>g.items.some(i=>i[0]==='accountant-control')));
 assert.ok(filterTools('declaratii').some(g=>g.items.some(i=>i[0]==='declaration-work')));
 assert.ok(filterTools('stocuri').some(g=>g.items.some(i=>i[0]==='stock-work')));
 assert.deepEqual(filterTools('zzzzzzzzzz'),[]);
 assert.match(allToolsHTML(ic),/id="all-tools-search"/);
});
