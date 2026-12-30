import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseFor,releaseReview,releases} from '../src/anaf-releases.js';
import {coverageHTML} from '../src/form-directory.js';

test('select only the exact indexed release by reporting month and keep real links on the official origin',()=>{
 for(const r of releases)for(const link of r.links)assert.equal(new URL(link.href).origin,'https://static.anaf.ro');
 assert.match(releaseFor('D112','2026-06').links[0].href,/0126/);
 assert.match(releaseFor('D112','2026-07').links[0].href,/0726/);
 assert.match(releaseFor('D300','2025-12').links[0].href,/v11/);
 assert.match(releaseFor('D300','2026-01').links[0].href,/v12/);
 assert.equal(releaseFor('D394','2026-12').links.length,3);
 assert.equal(releaseFor('D100','2027-01'),null);
 assert.equal(releaseFor('D112','2026-T1'),null);
 assert.doesNotMatch(coverageHTML('2027-01'),/D300Validator_/);
});
test('withdrawals and ambiguous revisions give a review request while preserving saved version',()=>{
 const r=releaseFor('D300','2026-12');
 assert.equal(releaseReview(r.code,r.through,r.id),'current');
 assert.equal(releaseReview(r.code,r.through,r.id,[{...r,withdrawn:true}]),'review');
 assert.equal(releaseReview(r.code,r.through,r.id,[r,{...r,id:'revision'}]),'review');
 assert.equal(releaseReview(r.code,r.through,null),'manual');
});
