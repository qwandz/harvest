import test from 'node:test';
import assert from 'node:assert/strict';
import {missingPapers} from '../src/paper-requests.js';
import {paperMessage,firmsText,defaultDue} from '../src/paper-requests-ui.js';
test('only what a firm usually sends is proposed, never what arrived or was asked',()=>{
 const rows=[{kind:'bank',month:'2026-11'},{kind:'z',month:'2026-10'},{kind:'invoice',month:'2026-11'},{kind:'invoice',month:'2026-12'}];
 assert.deepEqual(missingPapers(rows,['z'],'2026-12'),{got:['invoice'],asked:['z'],missing:['bank'],history:true});
 assert.deepEqual(missingPapers([],[],'2026-12'),{got:[],asked:[],missing:[],history:false});
});
test('the message names the month, the papers and the date',()=>{
 assert.equal(paperMessage(['bank','z'],'2026-12','2027-01-05',' Mulțumim '),'Bună ziua! Pentru luna 12.2026 mai avem nevoie de: extras bancar, rapoarte z. Te rugăm să le încarci în Harvest până la 05.01.2027.\nMulțumim');
 assert.equal(firmsText(1),'1 firmă');assert.equal(firmsText(20),'20 de firme');assert.equal(defaultDue('2026-12-30'),'2027-01-04');
});
