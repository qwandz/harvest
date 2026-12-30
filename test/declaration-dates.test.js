import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {decemberCandidate,declarationSchedule} from '../src/declaration-dates.js';
import {dateSummary} from '../src/declaration-dates-ui.js';
import {handleDeclarationRegister} from '../src/declaration-register.js';

const calendar={nominal:'2026-12-25',payment:'2026-12-21',target:'2026-12-18',scope:'both',closed:[],basis:'CPF art. 155 alin. (2)'};
test('December special rule is scoped, handles weekends and extra closures, and never rewrites the nominal field',()=>{
 assert.equal(decemberCandidate('2026-12-25'),'2026-12-21');
 assert.equal(decemberCandidate('2025-12-25'),'2025-12-19');
 assert.equal(decemberCandidate('2024-12-25'),'2024-12-20');
 assert.equal(decemberCandidate('2026-12-25',['2026-12-21']),'2026-12-18');
 assert.equal(decemberCandidate('2027-01-25'),null);
 const original=declarationSchedule(calendar,'2026-12-21');
 assert.equal(original.nominal,'2026-12-25');
 assert.throws(()=>declarationSchedule(calendar,'2026-12-25'));
 assert.throws(()=>declarationSchedule({...calendar,scope:'exception',basis:''},'2026-12-22'));
 assert.equal(declarationSchedule({...calendar,scope:'exception',basis:'Act specific'},'2026-12-22').filing,'2026-12-22');
 assert.equal(declarationSchedule({...calendar,scope:'filing',payment:null},'2026-12-21').payment,null);
 assert.throws(()=>declarationSchedule({...calendar,target:'2026-12-22'},'2026-12-21'));
});

test('register persists separate dates and revisions and refuses stale changes',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const dir=new URL('../migrations/',import.meta.url);
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL(f,dir),'utf8'));
 db.exec(`INSERT INTO workspaces(id,name) VALUES('w','Cabinet');
 INSERT INTO users(id,workspace_id,email,name,role,password_hash) VALUES('u','w','test@example.invalid','Test','accountant','x');
 INSERT INTO clients(id,workspace_id,name,cui) VALUES('a','w','Firma','123');
 INSERT INTO sessions(hash,user_id,expires) VALUES('h','u',9999999999);`);
 db.batch=ops=>{db.exec('BEGIN');try{const results=ops.map(f=>f());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}};
 const h={accountant:()=>{},limit:()=>{},checkClient:()=>{},ok:(x,m)=>{if(!x)throw Error(m)},err:(_,m)=>Error(m),tokenFrom:()=>'h',sha:x=>x,uuid:()=>crypto.randomUUID(),now:()=>1,sql:(_,sql,...args)=>()=>db.prepare(sql).run(...args),all:(_,sql,...args)=>db.prepare(sql).all(...args),first:(_,sql,...args)=>db.prepare(sql).get(...args),json:x=>x};
 const call=(body,path='?client=a&month=2026-12')=>handleDeclarationRegister(new Request('https://example.invalid/api/declaration-work'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),{DB:db},{workspace_id:'w',id:'u'},h);
 const base={client:'a',confirm:true,due_date:'2026-12-21',note:'Sursă',calendar};
 await call({...base,form_code:'D100',variant:'initiala',report_period:'2026-11',work_month:'2026-12'},'/create');
 const r=(await call()).records[0];assert.match(dateSummary(r),/2026-12-25/);
 const edit={...base,record:r.id,revision:r.revision,state:'planned',calendar:{...calendar,target:'2026-12-17'}};
 await call(edit,'/update');await assert.rejects(call(edit,'/update'));
 assert.equal((await call()).records[0].calendar.target,'2026-12-17');
 assert.equal(db.prepare('SELECT count(*) n FROM declaration_dates').get().n,2);
 assert.throws(()=>db.exec('DELETE FROM declaration_dates'),/immutable/);
});
