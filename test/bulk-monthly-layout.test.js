import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/bulk-monthly.css',import.meta.url),'utf8');
const form=app.slice(app.indexOf('async function bulkTemplateModal('),app.indexOf('function templateModal('));
test('monthly batch has distinct responsive panels, native bounded choices and scoped search',()=>{
 assert(app.includes("import './bulk-monthly.css'"));
 for(const label of ['Perioadă și profil','Alege firmele','Alege sarcinile','Verifică previzualizarea'])assert(form.includes(label));
 for(const name of ['client_ids','task_keys','confirm'])assert.match(form,new RegExp('class="bulk-choice"[^>]*>\\s*<input[^>]*name="'+name+'"'));
 assert.match(form,/f\.querySelectorAll\('\[data-client-search\]'\)/);assert.match(form,/bulk-client-empty'\)\.hidden=count!==0/);
 assert.match(css,/label\.bulk-choice\[hidden\]\{display:none!important\}/);assert.match(css,/label\.bulk-choice>input\[type=checkbox\]\{width:20px;min-width:20px;max-width:20px;height:20px/);
 assert.match(css,/grid-template-columns:22px minmax\(0,1fr\)/);assert.match(css,/@media\(max-width:680px\)/);
 assert.match(form,/post\('\/tasks\/bulk-preview',payload\)/);assert.match(form,/post\('\/tasks\/bulk-template',\{\.\.\.snapshot\.payload,confirm:true\}\)/);
});
