// The ANAF journey a cabinet and its accountant see, on phone and desktop.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';

test('ANAF link: owner issues it, another person opens it without a Harvest account',async t=>{
 const b=await openBrowser(t,{port:8131});
 const owner=await b.page('owner',SIZES.desktop);
 await owner.goto(b.origin+'/#view=connections&service=anaf');
 await owner.getByLabel('Client ID (din Profil OAuth ANAF)').fill('synthetic-client-id');
 await owner.getByLabel('Client Secret (din Profil OAuth ANAF)').fill('synthetic-client-secret');
 await owner.getByRole('button',{name:'Salvează profilul ANAF'}).click();
 await owner.getByRole('button',{name:'Trimite link contabilului'}).click();
 const link=await owner.getByLabel('Link de autorizare pentru contabil').inputValue();
 assert.match(link,/#anaf-autorizare=[a-f0-9]{64}$/);await b.shot(owner,'anaf-owner');
 const guest=await b.page(null,SIZES.phone);
 await guest.goto(link);
 await guest.getByText('Cabinet Sintetic').waitFor();
 assert.ok(!guest.url().includes('anaf-autorizare'),'the token leaves the address bar');
 await b.noOverflow(guest);await b.shot(guest,'anaf-guest');
 let destination='';await guest.route('https://logincert.anaf.ro/**',r=>{destination=r.request().url();return r.fulfill({body:'ANAF sintetic'})});
 await guest.getByRole('checkbox').check();
 await guest.getByRole('button',{name:'Continuă la ANAF'}).click();
 await guest.getByText('ANAF sintetic').waitFor();
 assert.equal(new URL(destination).searchParams.get('redirect_uri'),b.origin+'/api/anaf/callback');
 // The accountant refuses the certificate prompt; ANAF returns with an error.
 await guest.goto(b.origin+'/api/anaf/callback?error=access_denied&state='+new URL(destination).searchParams.get('state'));
 await guest.getByRole('heading',{name:'Autorizarea nu s-a finalizat'}).waitFor();
 await owner.getByRole('button',{name:'Reîncarcă starea conexiunii'}).click();
 await owner.getByText('Încercare nereușită').waitFor();
 assert.deepEqual(b.errors,[]);
});
test('a pilot cabinet asks for real access and the operator approves it',async t=>{
 const b=await openBrowser(t,{port:8132}),pilot=await b.page('foreign',SIZES.phone);
 await pilot.goto(b.origin+'/#view=connections&service=anaf');
 await pilot.getByRole('button',{name:'Solicită acces real'}).click();
 await pilot.getByText('Solicitare trimisă').first().waitFor();await b.noOverflow(pilot);
 const operator=await b.page('owner',SIZES.phone);operator.on('dialog',d=>d.accept());
 await operator.goto(b.origin+'/#view=platform');
 await operator.getByRole('button',{name:'Aprobă accesul real'}).waitFor();
 await b.noOverflow(operator);await b.shot(operator,'platform');
 await operator.getByRole('button',{name:'Aprobă accesul real'}).click();
 await operator.getByRole('button',{name:'Revino la pilot'}).waitFor();
 await pilot.reload();assert.equal((await b.cabinet.json('/me',{cookie:b.seed.foreign})).user.access_mode,'private');
 assert.deepEqual(b.errors,[]);
});
