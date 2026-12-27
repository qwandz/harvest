import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {accountingDay,validDueDate} from './workflow.js';
export const BNR_URL='https://curs.bnr.ro/nbrfxrates.xml';
export const BNR_CURRENCIES=['EUR','USD','GBP'];
const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,trimValues:true,processEntities:false});
const maxBytes=32768;
export function parseBnr(xml,today=accountingDay()){
 if(typeof xml!=='string'||xml.length>maxBytes||/<!DOCTYPE|<!ENTITY/i.test(xml)||XMLValidator.validate(xml)!==true)throw Error('XML BNR invalid');
 const d=parser.parse(xml).DataSet,cube=d?.Body?.Cube,day=cube?.['@_date'];
 if(d?.Header?.Publisher!=='National Bank of Romania'||d?.Header?.MessageType!=='DR'||d?.Body?.OrigCurrency!=='RON'||!validDueDate(day)||day>today||d?.Header?.PublishingDate!==day||!Array.isArray(cube.Rate))throw Error('Set de cursuri BNR invalid');
 const rates=BNR_CURRENCIES.map(currency=>{
  const hits=cube.Rate.filter(x=>x?.['@_currency']===currency);
  if(hits.length!==1)throw Error('Curs BNR lipsă sau duplicat');
  const rate=hits[0],units=rate['@_multiplier']??'1',value=rate['#text'];
  if(units!=='1'||typeof value!=='string'||!/^\d{1,4}\.\d{4}$/.test(value)||Number(value)<=0)throw Error('Curs BNR invalid');
  return {currency,value};
 });
 return {day,rates,source:BNR_URL};
}
async function fetchBnr(fetcher,today){
 const r=await fetcher(BNR_URL,{headers:{Accept:'application/xml,text/xml','User-Agent':'HarvestConta/1.0'},redirect:'error',signal:AbortSignal.timeout(6000)});
 if(!r.ok||Number(r.headers.get('content-length')||0)>maxBytes||!r.body)throw Error('Sursa BNR indisponibilă');
 const reader=r.body.getReader(),decoder=new TextDecoder();let length=0,xml='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>maxBytes){await reader.cancel();throw Error('Răspuns BNR prea mare')}xml+=decoder.decode(value,{stream:true});}xml+=decoder.decode();}
 finally{reader.releaseLock()}
 return parseBnr(xml,today);
}
// Shared, account-independent cache. Atomic lease prevents concurrent external fetches.
// On a holiday or outage keep the actual last publication date, never invent today's rate.
export async function getBnrRates(db,{fetcher=fetch,now=Math.floor(Date.now()/1000),today=accountingDay(new Date(now*1000))}={}){
 const first=(s,...a)=>db.prepare(s).bind(...a).first();
 const run=(s,...a)=>db.prepare(s).bind(...a).run();
 const result=row=>row?.payload?{...JSON.parse(row.payload),status:row.state==='ok'?'ok':'cached'}:{day:null,rates:[],source:BNR_URL,status:'unavailable'};
 const row=await first('SELECT payload,refresh_after,state FROM bnr_rates_cache WHERE id=1');
 if(row?.refresh_after>now)return result(row);
 const lease=await first("UPDATE bnr_rates_cache SET refresh_after=?,state='pending' WHERE id=1 AND refresh_after<=? RETURNING payload,refresh_after,state",now+60,now);
 if(!lease)return result(await first('SELECT payload,refresh_after,state FROM bnr_rates_cache WHERE id=1'));
 try{
  const quotes=await fetchBnr(fetcher,today);
  if(lease.payload&&JSON.parse(lease.payload).day>quotes.day)throw Error('Publicație mai veche');
  await run("UPDATE bnr_rates_cache SET payload=?,refresh_after=?,state='ok' WHERE id=1 AND refresh_after=? AND state='pending'",JSON.stringify(quotes),now+1800,lease.refresh_after);
  return {...quotes,status:'ok'};
 }catch{
  await run("UPDATE bnr_rates_cache SET refresh_after=?,state='error' WHERE id=1 AND refresh_after=? AND state='pending'",now+600,lease.refresh_after);
  return result({...lease,state:'error'});
 }
}
