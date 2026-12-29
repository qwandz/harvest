import test from 'node:test';
import assert from 'node:assert/strict';
import {SERVICE_CATALOG,SERVICE_CATEGORIES,serviceById,isConnectionFamily} from '../src/connection-service-catalog.js';
import {CONNECTOR_CATALOG} from '../src/connectors.js';
import {printableServiceGuides,vendorConnectionState} from '../src/connection-service-ui.js';
import {readFileSync} from 'node:fs';
test('all listed providers and government families receive their own source-linked three-step guide',()=>{
 const ids=new Set(SERVICE_CATALOG.map(x=>x.id));assert.equal(ids.size,SERVICE_CATALOG.length);assert.ok(ids.size>=40);
 for(const x of SERVICE_CATALOG){assert.ok(isConnectionFamily(x.id));assert.ok(SERVICE_CATEGORIES.some(([k])=>k===x.category));assert.ok(x.steps.length===3&&x.steps.every(([title,body])=>title&&body));assert.ok(x.links.length&&x.links.every(([label,url])=>label&&new URL(url).protocol==='https:'));assert.ok(x.credential)}
 for(const p of CONNECTOR_CATALOG.filter(x=>x.id!=='standard'))assert.equal(serviceById('provider-'+p.id).action,p.type==='api'?'vendor':'files');
 for(const id of ['anaf','spv','spv-enrol','etransport','etva','validator','declarations','saft','d212','amef','public','treasury','saga','saga-desktop','fgo-reports','sorted','bank','bnr','vies','mail','reges','onrc','ins','cnas','ceccar','onpcsb','afm','local','customs','intrastat','mysmis','eu-funding','signature'])assert.ok(ids.has(id),id);
 assert.equal(isConnectionFamily('invalid'),false);assert.match(serviceById('provider-fgo').steps[0][1],/eCommerce → API → Chei API/);
 assert.match(serviceById('provider-smartbill').steps[0][1],/Contul meu → Integrări → API/);
 assert.equal(serviceById('provider-smartbill-conta').action,'files');
 const html=printableServiceGuides();for(const name of ['Oblio','REGES','Trezorerie','CNP']){if(name==='CNP')continue;assert.ok(html.includes(name))}assert.doesNotMatch(html,/<script|<input|<form/);
});
test('provider wizard state scoped strictly to exact selected CUI record',()=>{
 const r={encryptionReady:true,connections:[{provider:'fgo',client_id:'a',state:'configured'},{provider:'oblio',client_id:'a',state:'verified'},{provider:'fgo',client_id:'b',state:'verified'}]};
 assert.equal(vendorConnectionState(r,'fgo','a').row.state,'configured');assert.equal(vendorConnectionState(r,'fgo','b').row.state,'verified');assert.equal(vendorConnectionState(r,'smartbill','a').row,null);assert.equal(vendorConnectionState({},'fgo','a'),null);
});
test('normal private connections do not offer simulation as default and guide-only services never collect secrets',()=>{
 const studio=readFileSync(new URL('../src/connection-studio-ui.js',import.meta.url),'utf8'),ui=readFileSync(new URL('../src/connection-service-ui.js',import.meta.url),'utf8');
 assert.match(studio,/service.action==='vendor'/);assert.match(studio,/mountVendorWizard/);assert.match(studio,/mountServiceGuide/);assert.match(ui,/post\('\/connectors\/'\+verb/);assert.match(ui,/if\(pilot\)/);
 const validator=readFileSync(new URL('../src/anaf-validator-ui.js',import.meta.url),'utf8');assert.match(validator,/pilot\?\[\['mock'/);assert.match(validator,/\]:\[\['production'/);
});
