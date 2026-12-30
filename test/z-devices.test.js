import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {deviceCalendar,handleZDevices} from '../src/z-devices.js';
import {zIdentity} from '../src/paperwork.js';
const day='2025-01-02';
test('device calendar keeps two shifts, serial isolation, missing days and later evidence distinct',()=>{
 const device={id:'a',serial:'AB123',first_day:day,last_day:'2025-01-05'};
 const days=Array.from({length:7},(_,i)=>({date:'2025-01-0'+(i+1)}));
 const report={calendar_date:day,device:'ab123',number:'1',flags:[],cents:100};
 const other={...report,device:'AB124'};
 assert.notEqual(zIdentity(report),zIdentity(other));
 const sources=[report,other,{...report,number:'2'},{...report,calendar_date:'2025-01-05',flags:['duplicate'],cents:null}];
 const notes=[{device_id:'a',day:'2025-01-04',classification:'inactive',reason:'Pauză'}];
 const rows=deviceCalendar(device,days,sources,notes);
 assert.deepEqual(rows.map(x=>x.state),['verified','review','inactive','unclear']);
 assert.equal(rows[0].cents,200);assert.equal(rows[1].cents,null);assert.equal(rows[2].cents,null);
 sources.push({...report,calendar_date:'2025-01-04'});
 assert.equal(deviceCalendar(device,days,sources,notes)[2].state,'conflict');
});
test('device register blocks overlapping assignments and cross-company decisions',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec("CREATE TABLE workspaces(id TEXT PRIMARY KEY); CREATE TABLE clients(id TEXT PRIMARY KEY); CREATE TABLE users(id TEXT PRIMARY KEY);INSERT INTO workspaces VALUES('w'); INSERT INTO users VALUES('u');INSERT INTO clients VALUES('a'),('b');");
 db.exec(readFileSync(new URL('../migrations/0115_z_devices.sql',import.meta.url),'utf8'));
 const h={accountant:u=>assert.equal(u.role,'accountant'),ok:(x,msg)=>{if(!x)throw Error(msg)},err:(s,msg)=>Error(msg),checkClient:(_,u,id)=>({id}),json:x=>x,uuid:()=>crypto.randomUUID(),all:(_,sql,...args)=>db.prepare(sql).all(...args),run:(_,sql,...args)=>({meta:db.prepare(sql).run(...args)})};
 const call=body=>handleZDevices(new Request('https://example.invalid/api/z-devices?client=a&period=2025-01',{method:body?'POST':'GET'}),{},{workspace_id:'w',id:'u',role:'accountant'},{...h,body:async()=>({client:'a',period:'2025-01',confirm:true,...body})});
 const add={action:'add',serial:'abc123',driver:'T01',start:'2025-01-01'};
 await call(add);await assert.rejects(call(add),/interval activ/);
 const [{id,revision}]=(await call()).devices;
 const note={id,revision,day,previous:0,reason:'atelier',action:'inactive'};
 await assert.rejects(call({...note,client:'b'}));await call(note);
 assert.equal((await call()).notes.length,1);await assert.rejects(call(note));
 await call({...note,action:'review',previous:(await call()).notes[0].id});assert.equal((await call()).notes[0].classification,'review');
 await call({...note,action:'end'});await assert.rejects(call(note));
 await call({...add,start:'2025-01-03',driver:'T02'});
 assert.equal((await call()).devices.length,2);
 }finally{db.close()}
});
