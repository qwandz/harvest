import test from 'node:test';
import assert from 'node:assert/strict';
import {tileState} from '../src/connection-tiles.js';
import {navCommands} from '../src/accountant-nav.js';
test('a connection tile says who is being waited for and never claims an unverified firm',()=>{
 const soon=Math.floor(Date.now()/1000)+900;
 assert.equal(tileState('anaf',{anaf:{}})[0],'De configurat');
 assert.equal(tileState('anaf',{anaf:{configured:true}})[0],'Lipsește certificatul');
 assert.equal(tileState('anaf',{anaf:{configured:true,link:{stage:'sent',expires:soon}}})[0],'Așteaptă contabilul');
 assert.equal(tileState('anaf',{anaf:{configured:true,link:{stage:'sent',expires:1}}})[0],'Lipsește certificatul');
 assert.equal(tileState('anaf',{anaf:{configured:true,connected:true}})[0],'Conectat · verifică o firmă');
 assert.equal(tileState('anaf',{anaf:{configured:true,connected:true},checks:[{provider:'anaf',client_id:'a',state:'verified'}]})[0],'Conectat · 1 firmă verificată');
 assert.equal(tileState('anaf',{anaf:{configured:true,connected:true,callbackMatches:false}})[1],'failed');
 assert.equal(tileState('anaf',{anaf:{configured:true},pilot:true})[0],'Cont de probă');
 assert.equal(tileState('vendors',{savedConnections:[{provider:'fgo',state:'failed'}]})[1],'failed');
});
test('the Conexiuni icon is on every screen and its dot is also said in words',()=>{
 const ic=()=>'';assert.match(navCommands(ic,'home',{connected:false}),/data-act="nav:connections" aria-label="Conexiuni, ANAF neconectat"/);
 assert.match(navCommands(ic,'connections',{connected:true}),/aria-current="page" aria-label="Conexiuni, ANAF conectat"/);assert.doesNotMatch(navCommands(ic),/data-tone/);
});
