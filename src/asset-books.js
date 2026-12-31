import {liveOwner} from './close-studio.js';
import {readBoundedJSON} from './request-limits.js';
import {parseBalances} from './year-opening.js';
// Tax rules: Codul fiscal art. 28 alin. (5), (6), (8), (8^1), (12) lit. a), d), k), (14), (17). Checked 31.12.2026.
export const TAX_METHODS={linear:'Liniară',accelerated:'Accelerată',super:'Superaccelerată 2026'};
export const ASSET_CLASSES={construction:'Construcție',technology:'Echipament tehnologic, computere',car:'Autoturism până la 9 locuri',other:'Alt mijloc fix'};
export const BOOK_EVENTS={modernize:'Modernizare',suspend:'Intrare în conservare',resume:'Ieșire din conservare',sell:'Vânzare',scrap:'Casare'};
export const CAR_CAP=150000;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const day=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const safeDay=v=>{try{return day(v)}catch{return false}};
export const monthIndex=v=>Number(v.slice(0,4))*12+Number(v.slice(5,7))-1;
export const monthText=n=>Math.floor(n/12)+'-'+String(n%12+1).padStart(2,'0');
const account=v=>typeof v==='string'&&/^\d{3,6}(\.\d{1,6}){0,3}$/.test(v);
export function amount(v){
 const m=typeof v==='string'&&/^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(v.trim());if(!m)throw Error('Scrie sumele ca 1234,56, fără puncte la mii.');
 return Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));
}
export function parseBook(b){
 if(!b||typeof b!=='object'||Array.isArray(b))throw Error('Fișă nevalidă.');
 const o={in_service:b.in_service,cls:b.cls,method:b.method,car_full:b.car_full===true,exit_month:b.exit_month!==false,
  cost:amount(b.cost),tax_cost:amount(b.tax_cost),residual:amount(b.residual||'0'),months:b.months,tax_months:b.tax_months,
  asset_account:b.asset_account,depreciation_account:b.depreciation_account,events:[]};
 if(!safeDay(o.in_service))throw Error('Alege data punerii în funcțiune.');
 if(!Object.hasOwn(ASSET_CLASSES,o.cls)||!Object.hasOwn(TAX_METHODS,o.method))throw Error('Alege tipul bunului și metoda fiscală.');
 if(!o.cost||!o.tax_cost||o.residual>=o.cost)throw Error('Verifică valorile: costul trebuie să fie mai mare decât valoarea reziduală.');
 for(const n of [o.months,o.tax_months])if(!Number.isInteger(n)||n<12||n>720)throw Error('Durata este între 12 și 720 de luni.');
 if(!account(o.asset_account)||!/^2/.test(o.asset_account)||!account(o.depreciation_account)||!/^28/.test(o.depreciation_account))throw Error('Scrie contul bunului (clasa 2) și contul de amortizare (28…).');
 if(o.method==='accelerated'&&o.cls!=='technology')throw Error('Amortizarea accelerată este numai pentru echipamente tehnologice și computere.');
 if(o.method==='super'&&(o.cls!=='technology'||!o.in_service.startsWith('2026-')||b.new_asset!==true))throw Error('Metoda superaccelerată cere un echipament nou din subgrupa 2.1, pus în funcțiune în 2026.');
 if(o.method==='super')o.new_asset=true;
 if(o.method!=='linear'&&o.tax_months<=12)throw Error('Metoda aleasă cere o durată fiscală mai mare de 12 luni.');
 if(!Array.isArray(b.events)||b.events.length>30)throw Error('Maximum 30 de evenimente pe bun.');
 let last=o.in_service,paused=false,gone=false;
 for(const e of b.events){
  if(!e||!Object.hasOwn(BOOK_EVENTS,e.type)||!safeDay(e.date))throw Error('Eveniment nevalid.');
  if(gone)throw Error('După ieșirea bunului nu mai pot exista evenimente.');
  if(e.date<last)throw Error('Evenimentele trebuie puse în ordinea datei, după punerea în funcțiune.');
  const x={type:e.type,date:e.date};
  if(e.type==='modernize'){x.value=amount(e.value);x.extra=Number(e.extra||0);if(!x.value||!Number.isInteger(x.extra)||x.extra<0||x.extra>720)throw Error('Verifică valoarea și lunile adăugate la modernizare.');
   if(paused)throw Error('Scoate bunul din conservare înainte de modernizare.');
   if(o.method!=='linear'&&monthIndex(e.date)<monthIndex(o.in_service)+12)throw Error('Modernizarea în primul an, cu metodă accelerată, trebuie calculată separat.');}
  if(e.type==='suspend'){if(paused)throw Error('Bunul este deja în conservare.');paused=true}
  if(e.type==='resume'){if(!paused)throw Error('Bunul nu este în conservare.');paused=false}
  if(e.type==='sell')x.price=amount(e.price);
  if(e.type==='sell'||e.type==='scrap')gone=true;
  o.events.push(x);last=e.date;
 }
 return o;
}
/** One side (accounting or tax), month by month, exact to the cent. */
function run(o,to,{total,months,first}){
 const start=monthIndex(o.in_service)+1,out=[];
 let seg=first?{total:first,months:12,i:0}:{total,months,i:0},next=first?{total:total-first,months:months-12}:null,left=total,accumulated=0,paused=false,gone=false;
 for(let m=start-1;m<=to&&!gone;m++){
  const now=o.events.filter(e=>monthIndex(e.date)===m),exit=now.find(e=>e.type==='sell'||e.type==='scrap');
  if(m>=start&&!paused&&!(exit&&!o.exit_month)){
   if(seg.i>=seg.months&&next){seg={...next,i:0};next=null}
   if(seg.i<seg.months){const at=i=>Math.round(seg.total*i/seg.months),charge=at(seg.i+1)-at(seg.i);seg.i++;left-=charge;accumulated+=charge;out.push({month:m,charge,accumulated})}
  }
  for(const e of now){
   if(e.type==='suspend')paused=true;if(e.type==='resume')paused=false;
   if(e.type==='modernize'){const remaining=seg.months-seg.i+(next?.months||0)+e.extra;if(!remaining)throw Error('Durata este încheiată. Scrie câte luni se adaugă la modernizare.');left+=e.value;seg={total:left,months:remaining,i:0};next=null}
  }
  if(exit)gone=true;
 }
 return {rows:out,accumulated};
}
export function assetPosition(o,to){
 const end=typeof to==='string'?monthIndex(to):to,events=o.events.filter(e=>monthIndex(e.date)<=end),x={...o,events},added=events.reduce((n,e)=>n+(e.value||0),0);
 const cost=o.cost+added,taxCost=o.tax_cost+added,exit=events.find(e=>e.type==='sell'||e.type==='scrap')||null,used=monthIndex(o.in_service)<=end;
 const book=run(x,end,{total:o.cost-o.residual,months:o.months}),share={accelerated:50,super:65}[o.method];
 const tax=run(x,end,{total:o.tax_cost,months:o.tax_months,first:share?Math.floor(o.tax_cost*share/100):0});
 const cap=o.cls==='car'&&!o.car_full?CAR_CAP:Infinity,by=new Map(tax.rows.map(r=>[r.month,r])),all=new Map(book.rows.map(r=>[r.month,r]));
 const rows=[...new Set([...by.keys(),...all.keys()])].sort((a,b)=>a-b).map(m=>({month:monthText(m),charge:all.get(m)?.charge||0,tax:by.get(m)?.charge||0,deductible:Math.min(cap,by.get(m)?.charge||0)}));
 const carrying=cost-book.accumulated,taxLeft=taxCost-tax.accumulated;
 return {used,cost:used?cost:0,accumulated:book.accumulated,carrying:used?carrying:0,tax_accumulated:tax.accumulated,tax_left:used?taxLeft:0,deductible:rows.reduce((n,r)=>n+r.deductible,0),rows,
  exit:exit&&{type:exit.type,date:exit.date,price:exit.price??null,carrying,tax_left:taxLeft,result:(exit.price||0)-carrying,
   // Cars under the monthly limit are the exception in art. 28 alin. (17): never computed silently.
   tax_result:cap===CAR_CAP?null:(exit.price||0)-taxLeft},
  state:!used?'future':exit?'out':book.accumulated>=cost-o.residual?'done':'active'};
}
/** What the trial balance should show: gross cost and accumulated depreciation of the assets still held. */
export function expectedAccounts(books,to){
 const map=new Map(),add=(a,side,n)=>{const r=map.get(a)||[0,0];r[side]+=n;map.set(a,r)};
 for(const o of books){const p=assetPosition(o,to);if(!p.used)continue;const held=p.exit?0:1;add(o.asset_account,0,held*p.cost);add(o.depreciation_account,1,held*p.accumulated)}
 return map;
}
export function compareAssets(books,to,text){
 const {rows}=parseBalances(text),want=expectedAccounts(books,to);
 const of=a=>rows.get(a)||[...rows].filter(([k])=>k.startsWith(a+'.')).reduce((s,[,v])=>[s[0]+v[0],s[1]+v[1]],[0,0]);
 const lines=[...want].sort().map(([a,[d,c]])=>{const [bd,bc]=of(a),sheet=d-c,balance=bd-bc;return {account:a,sheet,balance,difference:balance-sheet}});
 // Tangible asset accounts present in the balance but absent from every sheet.
 const known=a=>[...want.keys()].some(k=>a===k||a.startsWith(k+'.')||k.startsWith(a+'.'));
 const extra=[...rows].filter(([a,[d,c]])=>/^(20|21|28)/.test(a)&&d!==c&&!known(a)).map(([a,[d,c]])=>({account:a,sheet:0,balance:d-c,difference:d-c}));
 return {lines:[...lines,...extra],exact:![...lines,...extra].some(l=>l.difference)};
}
export async function handleAssetBooks(req,env,u,h){
 const url=new URL(req.url),base='/api/asset-books';if(url.pathname!==base&&url.pathname!==base+'/compare')return null;await liveOwner(req,env,u,h);
 const period=v=>typeof v==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(v);
 const load=async(client,to)=>{
  const s=[u.workspace_id,client],rows=await h.all(env,`SELECT a.id,a.code,a.name,a.archived_at,b.version,b.data,b.created_at FROM work_assets a LEFT JOIN asset_books b ON b.asset_id=a.id AND b.version=(SELECT max(version) FROM asset_books WHERE asset_id=a.id) WHERE a.workspace_id=? AND a.client_id=? ORDER BY a.code_key LIMIT 101`,...s);
  if(rows.length>100)throw h.err(409,'Prea multe bunuri pentru un singur ecran.');
  return rows.map(r=>{const book=r.data?JSON.parse(r.data):null;return {id:r.id,code:r.code,name:r.name,archived:!!r.archived_at,version:r.version||0,saved_at:r.created_at,book,position:book?assetPosition(book,to):null}});
 };
 if(req.method==='GET'&&url.pathname===base){const client=url.searchParams.get('client'),month=url.searchParams.get('month');h.ok(uuid(client)&&period(month),'Alege firma și luna.');await h.checkClient(env,u,client);return h.json({assets:await load(client,month)})}
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'asset-books-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,200_000);h.ok(uuid(b?.client),'Alege firma.');await h.checkClient(env,u,b.client);
 if(url.pathname!==base){
  h.ok(period(b.month)&&typeof b.balance==='string','Alege luna și lipește balanța.');const assets=await load(b.client,b.month),missing=assets.filter(a=>!a.book&&!a.archived).map(a=>a.code+' · '+a.name);
  try{return h.json({...compareAssets(assets.filter(a=>a.book).map(a=>a.book),b.month,b.balance),missing})}catch(e){throw h.err(400,e.message)}
 }
 h.ok(uuid(b.asset)&&Number.isInteger(b.version)&&b.confirm===true,'Confirmă fișa.');
 const a=await h.first(env,'SELECT id FROM work_assets WHERE id=? AND workspace_id=? AND client_id=? AND archived_at IS NULL',b.asset,u.workspace_id,b.client);if(!a)throw h.err(404,'Bunul nu există sau este arhivat.');
 let book;try{book=parseBook(b.book);assetPosition(book,'2099-12')}catch(e){throw h.err(400,e.message)}
 try{await env.DB.batch([h.sql(env,'INSERT INTO asset_books(id,workspace_id,client_id,asset_id,version,data,actor) VALUES(?,?,?,?,?,?,?)',h.uuid(),u.workspace_id,b.client,b.asset,b.version+1,JSON.stringify(book),u.id),h.audit(env,u,'asset.book_saved',b.asset,'v'+(b.version+1))])}
 catch(e){if(/asset_book_guard|UNIQUE constraint|CHECK constraint/.test(String(e.message)))throw h.err(409,'Fișa s-a schimbat între timp sau a atins 50 de versiuni. Reîncarcă.');throw e}
 return h.json({version:b.version+1},201);
}
