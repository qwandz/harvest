import test from 'node:test';
import assert from 'node:assert/strict';
import {TOOL_GROUPS,filterTools,allToolsCount} from '../src/tool-map.js';
import {WORKSPACE_SECTIONS} from '../src/workspace-navigation.js';
test('every tool has one place, one name and a short plain description',()=>{
 const all=TOOL_GROUPS.flatMap(g=>g.items),names=all.map(i=>i[2]);
 assert.equal(all.length,allToolsCount);assert.equal(new Set(all.map(i=>i[0])).size,all.length);assert.equal(new Set(names).size,names.length);
 for(const g of WORKSPACE_SECTIONS)for(const [route] of g.items)assert.ok(all.some(i=>i[0]===route),route);
 for(const [route,,name,text] of all){assert.ok(name.length<=42,route);assert.ok(text.length<=80,route);assert.doesNotMatch(name+text,/SHA|atomic|metadata|instantaneu|imuabil/i,route)}
 for(const g of TOOL_GROUPS)assert.ok(g.often.length>=2&&g.often.length<=5,g.id);
});
test('search answers everyday words, with the closest name first',()=>{
 const first=q=>filterTools(q).flatMap(g=>g.items)[0]?.[0];
 for(const [q,route] of [['bon','document-intake'],['casa','cashbook'],['D112','declaration-queue'],['împuternicire','spv-authority-register'],['imputernicire','spv-authority-register'],['parolă','!account-security'],['emag','marketplace-settlements'],['Numerar','cashbook'],['chat','hub']])assert.equal(first(q),route,q);
 assert.deepEqual(filterTools('zzzz'),[]);
});
