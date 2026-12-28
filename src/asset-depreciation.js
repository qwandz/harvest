import {readBoundedJSON} from './request-limits.js';
export const ASSET_PLAN_CURRENCIES=['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN'];
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const money=x=>{if(typeof x!=='string'||/^\d{1,10}([.,]\d{1,2})?$/.exec(x)?.[0]!==x)throw Error('Introdu valori monetare explicite, maximum 10 cifre și 2 zecimale.');const [w,f='']=x.split(/[.,]/);return Number(w)*100+Number(f.padEnd(2,'0'))};
export const depreciationMoney=n=>Math.floor(n/100)+'.'+String(n%100).padStart(2,'0');
const monthNumber=x=>typeof x==='string'&&x.length===7&&/^20\d\d-(0[1-9]|1[0-2])$/.test(x)?Number(x.slice(0,4))*12+Number(x.slice(5))-1:null;
const monthLabel=n=>Math.floor(n/12)+'-'+String(n%12+1).padStart(2,'0');
export function parseDepreciationPlan(b){
 const cost=money(b.cost),residual=money(b.residual),opening_accumulated=money(b.opening_accumulated),start=monthNumber(b.start_month),remaining_months=b.remaining_months;
 if(!ASSET_PLAN_CURRENCIES.includes(b.currency)||!cost||residual+opening_accumulated>cost||start===null||!Number.isInteger(remaining_months)||remaining_months<1||remaining_months>120||start+remaining_months-1>2099*12+11)throw Error('Monedă, valori, lună sau durată nevalide. Valoarea reziduală plus amortizarea deja acumulată nu poate depăși costul.');
 return {cost,residual,opening_accumulated,currency:b.currency,start_month:b.start_month,remaining_months};
}
export function depreciationSchedule(plan){
 const {cost,residual,opening_accumulated,start_month,remaining_months}=plan,start=monthNumber(start_month);
 if(![cost,residual,opening_accumulated,remaining_months].every(Number.isSafeInteger)||cost<=0||cost>999999999999||residual<0||opening_accumulated<0||residual+opening_accumulated>cost||remaining_months<1||remaining_months>120||start===null||start+remaining_months-1>2099*12+11||!ASSET_PLAN_CURRENCIES.includes(plan.currency))throw Error('Plan nevalid.');
 const total=cost-residual-opening_accumulated,q=Math.floor(total/remaining_months),r=total%remaining_months;
 let accumulated=opening_accumulated;
 return Array.from({length:remaining_months},(_,i)=>{const opening=cost-accumulated,charge=q+(i<r?1:0);accumulated+=charge;return {month:monthLabel(start+i),opening,charge,accumulated,carrying:cost-accumulated}});
}
const csv=v=>'"'+String(v??'').replace(/^[\s\uFEFF]*[=+\-@]/,m=>"'"+m).replace(/"/g,'""')+'"';
export function depreciationCSV(p){return '\uFEFF'+[['Plan intern nefiscal','Cod bun','Denumire','Monedă','Lună','Valoare la început','Amortizare proiectată','Acumulat proiectat','Valoare la final'],...depreciationSchedule(p).map(x=>['Proiecție',p.asset_code,p.asset_name,p.currency,x.month,...[x.opening,x.charge,x.accumulated,x.carrying].map(depreciationMoney)])].map(r=>r.map(csv).join(';')).join('\r\n')+'\r\n'}
export async function handleAssetDepreciation(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/asset-depreciation')return null;if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(req.method==='GET'){
  const client=url.searchParams.get('client'),asset=url.searchParams.get('asset')||'';
  h.ok([...url.searchParams.keys()].length===2&&url.searchParams.has('asset')&&uuid(client)&&(!asset||uuid(asset)),'Alege firma și bunul.');await h.checkClient(env,u,client);
  const assets=await h.all(env,'SELECT id,code,name,revision,archived_at FROM work_assets WHERE workspace_id=? AND client_id=? ORDER BY code_key LIMIT 101',u.workspace_id,client);
  if(assets.length>100)throw h.err(409,'Prea multe bunuri.');if(asset&&!assets.some(a=>a.id===asset))throw h.err(404,'Bun inexistent.');
  const history=asset?await h.all(env,'SELECT id,ordinal,asset_revision,asset_code,asset_name,currency,cost,residual,opening_accumulated,start_month,remaining_months,created_at FROM asset_depreciation_plans WHERE workspace_id=? AND client_id=? AND asset_id=? ORDER BY ordinal DESC LIMIT 20',u.workspace_id,client,asset):[];
  return h.json({assets,history});
 }
 if(req.method!=='POST'||url.search)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'asset-depreciation-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096);
 h.ok(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>['client','asset','asset_revision','revision','cost','residual','opening_accumulated','currency','start_month','remaining_months','confirm'].includes(k))&&uuid(b.client)&&uuid(b.asset)&&uuid(b.asset_revision)&&(b.revision===''||uuid(b.revision))&&b.confirm===true,'Confirmă firma, bunul și valorile planului.');
 await h.checkClient(env,u,b.client);let p;try{p=parseDepreciationPlan(b)}catch(e){throw h.err(400,e.message)}
 const token=h.tokenFrom(req);if(!token)throw h.err(401,'Autentificare necesară.');
 const id=h.uuid(),scope=[u.workspace_id,b.client,b.asset];
 const stmt=h.sql(env,`INSERT INTO asset_depreciation_plans(id,workspace_id,client_id,asset_id,ordinal,asset_revision,asset_code,asset_name,currency,cost,residual,opening_accumulated,start_month,remaining_months,created_by)
 SELECT ?,a.workspace_id,a.client_id,a.id,COALESCE((SELECT max(ordinal) FROM asset_depreciation_plans WHERE workspace_id=? AND client_id=? AND asset_id=?),0)+1,a.revision,a.code,a.name,?,?,?,?,?,?,?
 FROM work_assets a WHERE a.workspace_id=? AND a.client_id=? AND a.id=? AND a.revision=? AND a.archived_at IS NULL
 AND COALESCE((SELECT id FROM asset_depreciation_plans WHERE workspace_id=? AND client_id=? AND asset_id=? ORDER BY ordinal DESC LIMIT 1),'')=?
 AND (SELECT count(*) FROM asset_depreciation_plans WHERE workspace_id=? AND client_id=? AND asset_id=?)<20
 AND EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))`,id,...scope,p.currency,p.cost,p.residual,p.opening_accumulated,p.start_month,p.remaining_months,u.id,...scope,b.asset_revision,...scope,b.revision,...scope,await h.sha(token),u.id,h.now(),u.workspace_id);
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'asset.depreciation_plan_created',b.asset);
 const results=await env.DB.batch([stmt,audit]);
 if(results[0]?.meta?.changes!==1)throw h.err(409,'Bunul, planul sau sesiunea s-a modificat (sau limita de 20 planuri a fost atinsă). Actualizează.');
 return h.json({id},201);
}
