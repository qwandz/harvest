import test from 'node:test';
import assert from 'node:assert/strict';
import {mountPaymentInstrumentEvidence,minorInput} from '../src/payment-instrument-evidence-ui.js';
import {mountDocumentSecurityReview} from '../src/document-security-review-ui.js';
test('F private evidence has no initial request or confirmation and escapes company labels',()=>{for(const mount of [mountPaymentInstrumentEvidence,mountDocumentSecurityReview]){const listeners=new Map(),root={isConnected:true,innerHTML:'',addEventListener(k,v){listeners.set(k,v)},removeEventListener(k){listeners.delete(k)},querySelectorAll(){return []}};const no=()=>assert.fail('Unexpected initial network');const dispose=mount(root,{clients:[{id:'abc',name:'<script>x</script>'}],api:no,post:no});assert.match(root.innerHTML,/value=""/);assert.match(root.innerHTML,/&lt;script&gt;/);assert.doesNotMatch(root.innerHTML,/<script>/);assert.doesNotMatch(root.innerHTML,/name="confirm"/);dispose();assert.equal(listeners.size,0)}});
test('exact amount unknown remains distinct from zero',()=>{assert.equal(minorInput(-1),'-0,01');assert.equal(minorInput(null),'');assert.equal(minorInput(0),'0,00')});
