// Every client screen on a phone: opens, fits, and nothing spills out of a button with the folds open.
import test from 'node:test';import assert from 'node:assert/strict';import {openBrowser,SIZES} from './support.js';
test('client screens on phone',{timeout:60000},async t=>{
 const b=await openBrowser(t,{port:8237}),page=await b.page('client',SIZES.phone),problems=[];await page.goto(b.origin);
 for(const [name,act] of [['home','client-screen:home'],['docs','client-screen:docs'],['assistant','client-screen:assistant'],['messages','client-chat'],['firm','client-screen:firm']]){
  await page.locator('.client-portal-nav [data-act="'+act+'"]').click();await page.locator('.client-portal-nav [aria-current=page][data-act="'+act+'"]').waitFor();await page.waitForLoadState('networkidle');
  await b.noOverflow(page);await b.shot(page,'client-'+name);await b.openFolds(page);const out=await b.spills(page);if(out.length)problems.push(name+': '+out.join(' | '));
 }
 assert.deepEqual(problems,[]);assert.deepEqual(b.errors,[]);
});
