import test from 'node:test';
import assert from 'node:assert/strict';
import {mountSupplierGapSuggestions} from '../src/supplier-gap-suggestions-ui.js';
import {mountActivityTariffAnnex,tariffMoneyInput} from '../src/activity-tariff-annex-ui.js';
import {mountOwnerTaskTimer,timerDuration} from '../src/owner-task-timer-ui.js';
import {mountPracticeLifecycleEvidence} from '../src/practice-lifecycle-evidence-ui.js';
const fake=()=>({isConnected:true,innerHTML:'',listeners:new Map(),addEventListener(k,v){this.listeners.set(k,v)},removeEventListener(k){this.listeners.delete(k)},querySelectorAll(){return []}});
test('five C workflows start with no firm, no mutation or network, and escape client labels',()=>{for(const [mount,mode] of [[mountSupplierGapSuggestions,''],[mountActivityTariffAnnex,''],[mountOwnerTaskTimer,''],[mountPracticeLifecycleEvidence,'engagements'],[mountPracticeLifecycleEvidence,'runbooks']]){const root=fake(),never=()=>assert.fail('Unexpected initial network');const dispose=mount(root,{mode,clients:[{id:'test',name:'<script>x</script>'}],api:never,post:never});assert.match(root.innerHTML,/value=""/);assert.match(root.innerHTML,/&lt;script&gt;/);assert.doesNotMatch(root.innerHTML,/<script>/);assert.doesNotMatch(root.innerHTML,/name="confirm"/);dispose();assert.equal(root.listeners.size,0)}});
test('tariff amount exact and timer unknown distinct from zero',()=>{assert.equal(tariffMoneyInput(0),'0,00');assert.equal(tariffMoneyInput(10001),'100,01');assert.equal(tariffMoneyInput(null),'');assert.equal(timerDuration(3661),'01:01:01');assert.equal(timerDuration(0),'00:00:00');assert.equal(timerDuration(null),'Nespecificat');assert.equal(timerDuration(-1),'Nespecificat')});
