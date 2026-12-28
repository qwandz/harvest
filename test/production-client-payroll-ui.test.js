import test from 'node:test';
import assert from 'node:assert/strict';
import {mountProductionVarianceEvidence,milliInput} from '../src/production-variance-evidence-ui.js';
import {mountProductContributionEvidence,minorInput} from '../src/product-contribution-evidence-ui.js';
import {mountPayrollVariableEvidence} from '../src/payroll-variable-evidence-ui.js';
import {mountPrivateClientDigest} from '../src/private-client-digest-ui.js';
test('E private evidence starts blank, no initial API, escapes firm label',()=>{for(const mount of [mountProductionVarianceEvidence,mountProductContributionEvidence,mountPayrollVariableEvidence,mountPrivateClientDigest]){const listeners=new Map(),root={isConnected:true,innerHTML:'',addEventListener(k,v){listeners.set(k,v)},removeEventListener(k){listeners.delete(k)},querySelectorAll(){return []}};const no=()=>assert.fail('Unexpected initial network');const dispose=mount(root,{clients:[{id:'abc',name:'<script>x</script>'}],api:no,post:no});assert.match(root.innerHTML,/value=""/);assert.match(root.innerHTML,/&lt;script&gt;/);assert.doesNotMatch(root.innerHTML,/<script>/);assert.doesNotMatch(root.innerHTML,/name="confirm"/);dispose();assert.equal(listeners.size,0)}});
test('exact minor and milli values distinguish unknown from zero',()=>{assert.equal(minorInput(-1),'-0,01');assert.equal(minorInput(null),'');assert.equal(minorInput(0),'0,00');assert.equal(milliInput(1001),'1,001');assert.equal(milliInput(null),'');assert.equal(milliInput(0),'0,000')});
