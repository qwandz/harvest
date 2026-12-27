import test from 'node:test';import assert from 'node:assert/strict';
import {HERO_PREFIX,HERO_SUFFIX,HERO_COMPLETE,landingHTML,animateHeadline} from '../src/landing.js';
test('Harvest Conta wordplay continues the name rather than adding a separate tagline',()=>{
 assert.equal(HERO_PREFIX,'Harvest conta');
 assert.equal(HERO_SUFFIX,'bilitate fără hârtii.');
 assert.equal(HERO_COMPLETE,'Harvest contabilitate fără hârtii.');
 const markup=landingHTML(()=>'',false);
 assert.match(markup,/class="wordplay-live"[^>]*><strong class="wordplay-brand">Harvest conta<\/strong><span class="wordplay-suffix"><span id="market-type-text">bilitate fără hârtii\.<\/span>/);
 assert.match(markup,/aria-label="Harvest contabilitate fără hârtii\."/);
 assert.match(markup,/#inscriere/);
});
test('reduced motion displays only the completed suffix and hides the cursor',()=>{
 const previous=globalThis.window;globalThis.window={matchMedia:()=>({matches:true})};
 const title={textContent:''},caret={hidden:false};
 try { animateHeadline({querySelector:q=>q==='#market-type-text'?title:caret});assert.equal(title.textContent,HERO_SUFFIX);assert.equal(caret.hidden,true); }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});
