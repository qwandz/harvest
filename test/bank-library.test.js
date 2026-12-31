import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectBankCSV,parseBankCSV,parseBankCamt,validIban} from '../src/bank.js';
const read=f=>readFileSync(new URL('./fixtures/banks/'+f,import.meta.url),'utf8'),library=JSON.parse(read('library.json'));
const open=(raw,change={})=>{const {map,account}=inspectBankCSV(raw),split=map.amount==='-1';return {account,rows:parseBankCSV(raw,{...map,mode:split?'split':'signed',decimal:/;/.test(raw)?',':'.',...change})}};
for(const x of library)test('bank sample '+x.file+': account, direction, fees and balances',()=>{
 const raw=read(x.file),r=x.format==='camt'?parseBankCamt(raw):open(raw);assert.equal(r.account,x.account);assert.equal(r.rows.length,x.rows);assert.equal(r.rows.reduce((n,y)=>n+y.cents,0),x.net);
 assert(r.rows.some(y=>/^Comision/.test(y.description)&&y.cents<0),'the bank fee stays a separate payment');assert(['inventat','real'].includes(x.origin)&&(x.origin==='inventat')===(x.bank===null),'an invented sample never names a bank');
});
test('a missing row, a wrong sign and a broken closing balance are refused; unknown balances are not called checked',()=>{
 const csv=read('antet-debit-credit-sold.csv'),camt=read('solduri.camt.xml');
 assert.throws(()=>open(csv.replace(/18\.12\.2026.*\n/,'')),/Soldul tipărit/);assert.throws(()=>open(csv,{debit:'4',credit:'3'}),/Soldul tipărit/);
 assert.equal(open(csv.replace(/18\.12\.2026.*\n/,''),{balance:'-1'}).rows.length,3);
 assert.throws(()=>parseBankCamt(camt.replace('1495.00','1496.00')),/incomplet/);assert.equal(parseBankCamt(camt).checked,true);assert.equal(parseBankCamt(camt.replace(/<Bal>[\s\S]*<\/Bal>/,'')).checked,false);
});
test('IBAN control digits are checked and an ordinary table without title lines still opens',()=>{
 assert(validIban('RO49 AAAA 1B31 0075 9384 0000'));assert(!validIban('RO48AAAA1B31007593840000'));assert(!validIban('DE89370400440532013000'));
 assert.equal(inspectBankCSV('Data;Descriere;Suma\n01.12.2026;x;1,00').skipped,0);
});
