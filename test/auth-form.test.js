import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {presetChooserHTML} from '../src/workspace-preset-ui.js';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const authSource=source.slice(source.indexOf('function authView('),source.indexOf('function busy('));
function harness(values){
 let disabled=false, request=null;
 const root={innerHTML:''}, err={textContent:''};
 const form={querySelector:()=>err,onsubmit:null};
 const ctx={root,presetChooserHTML,ic:()=>'',brand:()=>'',field:(name)=>'<input name="'+name+'">',formErr:()=>'',document:{querySelector:()=>form},busy:(_f,on)=>{disabled=on},FormData:class{*[Symbol.iterator](){if(!disabled)yield*Object.entries(values)}},post:async(path,data)=>{request={path,data};return {}},history:{replaceState:()=>{}},location:{pathname:'/'},init:async()=>{}};
 vm.createContext(ctx);vm.runInContext(authSource,ctx);
 return {ctx,root,form,getRequest:()=>request};
}
test('private activation link removes key field and sends enabled form values',async()=>{
 const h=harness({workspace:'Test',workspace_preset:'law',name:'Contabil',username:'contabil',email:'demo@example.test',password:'synthetic-long-password'});
 h.ctx.authView({needsSetup:true},'','synthetic-activation-key');
 assert.doesNotMatch(h.root.innerHTML,/name="secret"/);
 await h.form.onsubmit({preventDefault(){},currentTarget:h.form});
 assert.equal(h.getRequest().path,'/setup');
 assert.equal(h.getRequest().data.secret,'synthetic-activation-key');
 assert.equal(h.getRequest().data.email,'demo@example.test');
 assert.equal(h.getRequest().data.workspace,'Test');
 assert.equal(h.getRequest().data.workspace_preset,'law');
 assert.match(h.root.innerHTML,/name="workspace_preset" value="accountant" checked required/);
});
test('unclaimed cabinet cannot be activated via public form without link',()=>{
 const h=harness({});h.ctx.authView({needsSetup:true});assert.equal(h.form.onsubmit,null);assert.doesNotMatch(h.root.innerHTML,/auth-form/);
});
test('login and invitation submit form values before disabling controls',async()=>{
 for(const invite of ['', 'test-invite']){
  const h=harness({username:'client-test',password:'synthetic-long-password',code:invite});
  h.ctx.authView({needsSetup:false},invite);await h.form.onsubmit({preventDefault(){},currentTarget:h.form});
  assert.equal(h.getRequest().path,invite?'/invite/redeem':'/login');
  assert.equal(h.getRequest().data.password,'synthetic-long-password');
  assert.equal(h.getRequest().data.username,'client-test');
  assert.match(h.root.innerHTML,/name="username"/);
  assert.doesNotMatch(h.root.innerHTML,/name="email"/);
 }
});
