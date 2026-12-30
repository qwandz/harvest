import test from 'node:test';
import assert from 'node:assert/strict';
import {WORKSPACE_SECTIONS} from '../src/workspace-navigation.js';
import {moduleDesignFor,MODULE_DESIGN_ROUTES,moduleMountSlot} from '../src/dashboard-module-design.js';
test('every canonical leaf has a design family, modal and section routes are not duplicated',()=>{
 const routes=WORKSPACE_SECTIONS.flatMap(s=>s.items.filter(i=>!i[0].startsWith('!')).map(i=>i[0]));
 assert.equal(MODULE_DESIGN_ROUTES.length,128);assert.equal(new Set(MODULE_DESIGN_ROUTES).size,128);
 assert.deepEqual(new Set(MODULE_DESIGN_ROUTES),new Set([...routes,'accountant-control']));
 for(const route of routes){const d=moduleDesignFor(route);assert.equal(d.id,route);assert(d.family&&d.title&&d.icon)}
 for(const route of ['home','all-tools','focus-growth','space-documents','!team-manager','not-real'])assert.equal(moduleDesignFor(route),null);
 assert.match(moduleMountSlot('daily-review-screen'),/id="daily-review-screen".*role="status"/);
 assert.throws(()=>moduleMountSlot('<iframe>'));
});
