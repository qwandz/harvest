import {liveOwner} from './close-studio.js';
import {readBoundedJSON} from './request-limits.js';
import {parseBalances,minor} from './year-opening.js';
import {validDueDate} from './workflow.js';
import {validLayouts,program} from './takeover-columns.js';
const LIMIT=1500,uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const cui=v=>v.toUpperCase().replace(/\s/g,'').replace(/^RO/,'');
const date=v=>{const m=/^(\d{1,2})\.(\d{1,2})\.(20\d\d)$/.exec(v),d=m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):v;return validDueDate(d)?d:null};
/** Pasted rows. A heading is skipped only when its first cell is not an account. */
function rows(text,columns,label){
 if(typeof text!=='string'||!text.trim())return [];
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());if(lines.length&&!/^\s*"?\d/.test(lines[0]))lines.shift();
 if(lines.length>LIMIT)throw Error(label+': maximum '+LIMIT+' rânduri.');
 return lines.map((line,i)=>{const c=line.split(line.includes('\t')?'\t':';').map(x=>x.trim().replace(/^"(.*)"$/,'$1'));if(c.length!==columns)throw Error(label+', rândul '+(i+1)+': sunt necesare '+columns+' coloane.');if(!/^\d{3,}(?:\.\w+)*$/.test(c[0]))throw Error(label+', rândul '+(i+1)+': cont neclar.');try{return {c,at:i+1,money:v=>minor(v)}}catch(e){throw e}});
}
const each=(list,label,fn)=>list.map(r=>{try{return fn(r)}catch(e){throw Error(label+', rândul '+r.at+': '+e.message)}});
export function parseTakeover(b){
 if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(b?.period||''))throw Error('Alege ultima lună închisă.');
 const source=typeof b.source==='string'?b.source.trim():'';if(source.length<2||source.length>80)throw Error('Scrie din ce program vin datele.');
 const balance=parseBalances(b.balance),control=minor(String(b.control??''));if(!control)throw Error('Scrie totalul debitor din balanța programului vechi.');
 const partners=each(rows(b.partners,5,'Parteneri'),'Parteneri',({c,money})=>{const p={account:c[0],cui:cui(c[1]),name:c[2].slice(0,160),debit:money(c[3]),credit:money(c[4])};if(!p.name)throw Error('lipsește denumirea.');return p});
 const open=each(rows(b.open,6,'Documente neachitate'),'Documente neachitate',({c,money})=>{const o={account:c[0],cui:cui(c[1]),number:c[2].slice(0,80),date:date(c[3]),due:c[4]?date(c[4]):'',amount:money(c[5])};if(!o.number||!o.date||o.due===null)throw Error('număr sau dată neclară.');return o});
 const assets=each(rows(b.assets,6,'Mijloace fixe'),'Mijloace fixe',({c,money})=>{const a={account:c[0],code:c[1].slice(0,48),name:c[2].slice(0,120),cost:money(c[3]),depreciation_account:c[4],depreciation:money(c[5])};if(!a.name||a.depreciation&&!/^28/.test(a.depreciation_account)||a.depreciation>a.cost)throw Error('valori sau cont de amortizare neclare.');return a});
 return {period:b.period,source,control,balance:[...balance.rows],partners,open,assets};
}
const under=(a,k)=>k===a||k.startsWith(a+'.');
export function checkTakeover(t){
 const map=new Map(t.balance),issues=[],add=(kind,text,difference=null)=>issues.push({kind,text,difference});
 const net=a=>[...map].filter(([k])=>under(a,k)).reduce((n,[,[d,c]])=>n+d-c,0);
 const debit=t.balance.reduce((n,[,[d]])=>n+d,0),credit=t.balance.reduce((n,[,[,c]])=>n+c,0);
 if(debit!==credit)add('balance','Balanța nu este egală',debit-credit);
 if(debit!==t.control)add('control','Totalul nu coincide cu programul vechi',debit-t.control);
 const totals=(list,value)=>{const m=new Map();for(const x of list)for(const [k,v] of value(x))m.set(k,(m.get(k)||0)+v);return m};
 const partners=totals(t.partners,p=>[[p.account,p.debit-p.credit]]);
 for(const [a,v] of partners)if(net(a)!==v)add('partners','Parteneri, cont '+a,v-net(a));
 // Partner accounts that carry a balance but have no partner list at all.
 const top=[...new Set([...map].filter(([k,[d,c]])=>/^(401|403|404|405|409|411|413|418|419|461|462)/.test(k)&&d!==c).map(([k])=>k))];
 for(const a of top)if(![...partners.keys()].some(k=>under(k,a)||under(a,k)))add('partners','Contul '+a+' are sold, dar nu are parteneri',-net(a));
 const key=x=>x.account+'|'+x.cui,owed=totals(t.partners,p=>[[key(p),p.debit-p.credit]]),items=totals(t.open,o=>[[key(o),o.amount]]),names=new Map(t.partners.map(p=>[key(p),p.name]));
 for(const [k,v] of items){const have=owed.get(k);if(have===undefined)add('open','Documente fără partener: '+k.replace('|',' · '),v);else if(Math.abs(have)!==v)add('open','Documente neachitate, '+names.get(k),v-Math.abs(have))}
 for(const [k,v] of owed)if(v&&!items.has(k))add('open',names.get(k)+' are sold, dar nu are documente neachitate',-Math.abs(v));
 const seen=new Set();for(const o of t.open){const k=[key(o),o.number,o.date].join('|');if(seen.has(k))add('duplicate','Document repetat: '+o.number);seen.add(k)}
 const assets=totals(t.assets,a=>[[a.account,a.cost],...(a.depreciation?[[a.depreciation_account,-a.depreciation]]:[])]);
 for(const [a,v] of assets)if(net(a)!==v)add('assets','Mijloace fixe, cont '+a,v-net(a));
 for(const [k,[d,c]] of map)if(/^(21|28)/.test(k)&&d!==c&&![...assets.keys()].some(a=>under(a,k)||under(k,a)))add('assets','Contul '+k+' are sold, dar nu are mijloace fixe în listă',c-d);
 return {issues,counts:{accounts:map.size,partners:t.partners.length,open:t.open.length,assets:t.assets.length},total:debit};
}
const shown=r=>{if(!r)return null;const {data,...x}=r,t=JSON.parse(data);return {...x,...checkTakeover(t)}};
export async function handleTakeover(req,env,u,h){
 const url=new URL(req.url),base='/api/takeover',act=url.pathname===base?'':url.pathname.startsWith(base+'/')?url.pathname.slice(base.length+1):null;if(act===null)return null;await liveOwner(req,env,u,h);
 const cols='id,version,state,period,source,data,reason,created_at,decided_at',read=async client=>{const r=await h.all(env,'SELECT '+cols+' FROM takeovers WHERE workspace_id=? AND client_id=? ORDER BY version DESC LIMIT 50',u.workspace_id,client);const l=await h.all(env,'SELECT program,part,version,columns FROM takeover_layouts t WHERE workspace_id=? AND version=(SELECT max(version) FROM takeover_layouts x WHERE x.workspace_id=t.workspace_id AND x.program=t.program AND x.part=t.part) ORDER BY program,part LIMIT 400',u.workspace_id);return {layouts:l.map(x=>({program:x.program,part:x.part,version:x.version,columns:JSON.parse(x.columns)})),version:r[0]?.version||0,current:shown(r.find(x=>x.state==='approved')||r.find(x=>x.state==='draft')),history:r.map(({data,...x})=>x)}};
 if(req.method==='GET'&&!act){const c=url.searchParams.get('client');h.ok(uuid(c),'Alege firma.');await h.checkClient(env,u,c);return h.json(await read(c))}
 if(req.method!=='POST'||!['','preview','approve','discard'].includes(act))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'takeover-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,500_000);h.ok(uuid(b?.client),'Alege firma.');await h.checkClient(env,u,b.client);
 const conflict=e=>{if(/takeover_guard|UNIQUE constraint|CHECK constraint/.test(String(e.message)))throw h.err(409,'Preluarea s-a schimbat sau este deja aprobată. Reîncarcă.');throw e};
 if(act==='approve'||act==='discard'){
  h.ok(uuid(b.id)&&b.confirm===true,'Confirmă decizia.');const r=await h.first(env,"SELECT data,issues FROM takeovers WHERE id=? AND workspace_id=? AND client_id=? AND state='draft'",b.id,u.workspace_id,b.client);if(!r)throw h.err(409,'Preluarea nu mai este ciornă.');
  const reason=typeof b.reason==='string'?b.reason.trim():'';h.ok(reason.length<=250&&(act==='discard'||!r.issues||reason.length>=5),'Există diferențe. Scrie de ce le accepți.');
  try{await env.DB.batch([h.sql(env,"UPDATE takeovers SET state=?,reason=?,decided_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND client_id=? AND state='draft'",act==='approve'?'approved':'discarded',reason,b.id,u.workspace_id,b.client),h.audit(env,u,act==='approve'?'takeover.approved':'takeover.discarded',b.id,'')])}catch(e){conflict(e)}
  return h.json(await read(b.client));
 }
 const layouts=validLayouts(b.layouts);h.ok(layouts,'Coloanele alese nu sunt valide.');
 let t,c;try{t=parseTakeover(b);c=checkTakeover(t)}catch(e){throw h.err(400,e.message)}
 if(act==='preview')return h.json(c);
 h.ok(b.confirm===true&&Number.isInteger(b.version),'Confirmă salvarea.');const id=h.uuid(),name=program(t.source),remember=[];
 // The layout of this program is kept once; only a different choice adds a version.
 for(const [part,cols] of Object.entries(layouts)){const old=await h.first(env,'SELECT version,columns FROM takeover_layouts WHERE workspace_id=? AND program=? AND part=? ORDER BY version DESC LIMIT 1',u.workspace_id,name,part),json=JSON.stringify(Object.fromEntries(Object.entries(cols).sort(([x],[y])=>x<y?-1:1)));if(old?.columns!==json)remember.push(h.sql(env,'INSERT INTO takeover_layouts(workspace_id,program,part,version,columns,actor) VALUES(?,?,?,?,?,?)',u.workspace_id,name,part,(old?.version||0)+1,json,u.id))}
 // A new draft replaces the old draft in the same transaction; the old one stays in history.
 try{await env.DB.batch([h.sql(env,"UPDATE takeovers SET state='discarded',reason='Înlocuită',decided_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND state='draft' AND version=?",u.workspace_id,b.client,b.version),
  h.sql(env,'INSERT INTO takeovers(id,workspace_id,client_id,version,period,source,data,issues,actor) VALUES(?,?,?,?,?,?,?,?,?)',id,u.workspace_id,b.client,b.version+1,t.period,t.source,JSON.stringify(t),c.issues.length,u.id),...remember,h.audit(env,u,'takeover.saved',id,t.period)])}catch(e){conflict(e)}
 return h.json(await read(b.client),201);
}
