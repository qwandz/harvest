import test from 'node:test';
import assert from 'node:assert/strict';
import {profileInitials,profileMenuHTML} from '../src/profile-menu.js';
import {landingHTML,PUBLIC_ROUTES,signupHTML} from '../src/landing.js';
test('profile disclosure includes dashboard, public presentation, account security and actual logout action for every role',()=>{
 for(const role of ['accountant','client','collaborator']){
  for(const variant of ['top','sidebar']){
   const html=profileMenuHTML({name:'Cosma Beniamin',role},()=>'',variant);
   assert.match(html,/<details class="profile-menu /);assert.match(html,/aria-label="Meniul contului"/);assert.ok(html.includes('CB'));
   assert.match(html,/href="#cabinet"/);assert.match(html,/href="#prezentare"/);assert.match(html,/data-act="account-security"/);assert.match(html,/data-act="logout"[^>]*> Deconectare/);
  }
 }
 assert.equal(profileInitials(' Ștefan   Ionescu '),'ȘI');assert.equal(profileInitials(''),'HC');
 const unsafe=profileMenuHTML({name:'<script>alert(1)</script>',role:'unexpected'},()=>'', 'sidebar');
 assert.ok(!unsafe.includes('<script>'));assert.ok(unsafe.includes('&lt;script&gt;'));
});
test('signed-in public pages always include visible-header dashboard destination; anonymous pages do not',()=>{
 for(const route of PUBLIC_ROUTES){
  assert.match(landingHTML(()=>'',true,route),/class="market-dashboard-shortcut" href="#cabinet" aria-label="Panou principal"/);
  assert.ok(!landingHTML(()=>'',false,route).includes('class="market-dashboard-shortcut"'));
 }
 assert.match(signupHTML(()=>'',{loggedIn:true}),/class="market-dashboard-shortcut" href="#cabinet"/);
});
