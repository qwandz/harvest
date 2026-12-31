import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import {DATA_CATEGORIES,DATA_RECIPIENTS,categoryOf,inventoryPage} from '../src/data-inventory.js';
const dir=new URL('../migrations/',import.meta.url),db=new DatabaseSync(':memory:');for(const n of readdirSync(dir).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL(n,dir),'utf8'));
const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(x=>x.name);
test('every table is in exactly one category of the personal-data inventory, so a new one cannot be forgotten',()=>{
 assert.deepEqual(tables.map(t=>[t,categoryOf(t).map(c=>c.id).join('+')]).filter(([,c])=>!c||c.includes('+')),[]);
 for(const c of DATA_CATEGORIES)assert(tables.some(t=>c.tables.test(t)),c.id);
});
test('no table called technical holds a person, a firm, a name or an email',()=>{
 const system=DATA_CATEGORIES.find(c=>c.id==='system'),found=[];
 for(const t of tables.filter(t=>system.tables.test(t)))for(const {name} of db.prepare('PRAGMA table_info("'+t+'")').all())if(/client_id|email|phone|iban|cnp|user_id|body|password/.test(name)&&!(t.startsWith('law_passages')&&name==='body'))found.push(t+'.'+name);
 assert.deepEqual(found,[]);
});
test('the page for the lawyer leaves the legal decisions open',()=>{
 const h=inventoryPage('31.12.2026');for(const c of DATA_CATEGORIES)assert.equal(h.includes('<td>'+c.name+'</td>'),c.people);for(const [n] of DATA_RECIPIENTS)assert(h.includes(n));
 assert(h.includes('<th>Temei legal</th>')&&h.includes('<td></td><td></td></tr>'));
});
test('server logs and the support record never carry the message, the query or the body of a failed request',async()=>{
 const {recordFailure}=await import('../src/platform-admin.js'),saved=[];
 const env={DB:{prepare:q=>({bind:(...a)=>{saved.push(a);return{}}}),batch:async()=>{}}};
 const secret='1960101410019 RO49AAAA1B31007593840000 salariu 9876';
 const code=await recordFailure(env,new Request('https://harvest.invalid/api/documents/1960101410019?q='+encodeURIComponent(secret),{method:'POST',body:secret}),new Error(secret));
 assert.match(code,/^HV-[0-9A-F]{10}$/);assert.doesNotMatch(JSON.stringify(saved),/1960101410019|RO49|9876/);assert(saved.some(a=>a.includes('/api/documents/:id')));
 const src=new URL('../src/',import.meta.url),server=readdirSync(src).filter(n=>n.endsWith('.js')&&!n.endsWith('-ui.js'));
 for(const n of server)for(const [call] of readFileSync(new URL(n,src),'utf8').matchAll(/console\.\w+\([^\n]*?\)/g))assert.match(call,/^console\.error\('Harvest [a-z ]+',code,e\.name\)$/,n+': '+call);
});
