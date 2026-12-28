import test from 'node:test';
import assert from 'node:assert/strict';
import {mailEmlForm,mailGraphFilePayload,safeMailAuthURL,mailMetadataCard,mountMailInbox} from '../src/mail-inbox-ui.js';
const part={part_index:2,name:'synthetic.pdf',mime:'application/pdf',part_encoding:'decoded_local',size_bytes:6,sha256:'b'.repeat(64),bytes:Uint8Array.from([37,80,68,70,45,49])};
const parsed={source_sha256:'a'.repeat(64),sender:'<img src=https://example.invalid>',subject:'private subject',date:'private date',attachments:[part],rejected:[]};
const selection={client_id:'synthetic-firm',kind:'invoice',period:'2026-02',confirm:true};
test('selected bytes only; no source mailbox metadata or message content in filing requests',async()=>{
 const f=mailEmlForm(parsed,part,selection);
 assert.deepEqual([...f.keys()].sort(),['attachment','attachment_sha256','client_id','confirm','kind','part_encoding','part_index','part_mime','period','source_sha256'].sort());
 assert.equal(f.get('source_sha256'),parsed.source_sha256);
 assert.equal(f.get('part_encoding'),'decoded_local');
 assert.deepEqual(new Uint8Array(await f.get('attachment').arrayBuffer()),part.bytes);
 assert.equal(f.get('attachment').name,'synthetic.pdf');
 assert.throws(()=>mailEmlForm(parsed,{...part},selection));
 assert.throws(()=>mailEmlForm(parsed,part,{...selection,confirm:false}));
 assert.deepEqual(mailGraphFilePayload({message_id:'M',subject:'private'},{attachment_id:'A',name:'test'},'rev',selection),{...selection,message_id:'M',attachment_id:'A',connection_revision:'rev'});
 assert.throws(()=>mailGraphFilePayload({message_id:'M'},{attachment_id:'A'},'',selection));
 const xml={...part,name:'synthetic.xml',mime:'application/xml'};
 assert.throws(()=>mailEmlForm({...parsed,attachments:[xml]},xml,{...selection,kind:'other'}));
 assert.throws(()=>mailGraphFilePayload({message_id:'M'},{attachment_id:'A',name:'invoice.xml'},'rev',{...selection,kind:'other'}));
});
test('authorization URL is restricted to official HTTPS Microsoft login',()=>{
 const url='https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=synthetic';
 assert.equal(safeMailAuthURL(url),url);
 for(const bad of ['https://login.microsoftonline.com.evil.invalid/common/oauth2/v2.0/authorize','http://login.microsoftonline.com/common/oauth2/v2.0/authorize','https://evil@login.microsoftonline.com/common/oauth2/v2.0/authorize','javascript:alert(1)','https://login.microsoftonline.com/common/other'])assert.equal(safeMailAuthURL(bad),null);
});
class Node{
 constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.isConnected=true;this.textContent='';this.value='';this.disabled=false}
 append(...children){this.children.push(...children)}
 prepend(...children){this.children.unshift(...children)}
 replaceChildren(...children){this.children=children}
 setAttribute(k,v){this.attrs[k]=v}
 get elements(){return Object.fromEntries(this.desc().filter(x=>x.attrs.name).map(x=>[x.attrs.name,x]))}
 desc(){return [this,...this.children.flatMap(c=>c.desc())]}
 querySelectorAll(selector){const tags=selector.split(',');return this.desc().filter(x=>tags.includes(x.tag))}
 get innerHTML(){throw Error('HTML parsing forbidden')}
 set innerHTML(_){throw Error('HTML rendering forbidden')}
}
test('DOM markup renders untrusted metadata only as literal text and no links/images',()=>{
 const old=globalThis.document;globalThis.document={createElement:t=>new Node(t)};
 try{const root=new Node('div'),evil='<img src="https://example.invalid/tracker">';mailMetadataCard(root,'Message',[['Subject',evil]]);
 assert.ok(root.desc().some(n=>n.textContent.includes(evil)));assert.ok(root.desc().every(n=>!['a','img','iframe','script'].includes(n.tag)));
 }finally{globalThis.document=old}
});
test('mount requests only Graph status; unconfigured does not present active controls or request mailbox',async()=>{
 const old=globalThis.document;globalThis.document={createElement:t=>new Node(t)};
 const root=new Node('div'),calls=[];
 try{const cleanup=mountMailInbox(root,{api:async p=>{calls.push(p);return {configured:false,connected:false,connection:null}},post:async()=>{throw Error('unexpected POST')},clients:[{id:'synthetic',name:'Fictiv'}]});
 await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(calls,['/mail-graph/status']);
 const text=root.desc().map(n=>n.textContent);assert.ok(text.some(t=>t.includes('neconfigurat')));assert.ok(!text.includes('Conectează Microsoft'));assert.ok(!text.includes('Citește lista mesajelor'));
 cleanup();assert.equal(root.children.length,0);
 }finally{globalThis.document=old}
});
