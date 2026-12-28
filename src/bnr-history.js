import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {readBoundedBytes} from './request-limits.js';
import {inspectInvoiceXML} from './safe-invoice-xml.js';
import {validDueDate} from './workflow.js';
const error=(status,message)=>Object.assign(Error(message),{status});
export const BNR_HISTORY_ROOT='https://curs.bnr.ro/files/xml/years/';
export const BNR_HISTORY_MAX=1048576;
const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,trimValues:true,processEntities:false});
export function bnrHistoryURL(day){if(!validDueDate(day)||day<'2014-01-01')throw error(400,'Data BNR nu este acceptată.');return BNR_HISTORY_ROOT+'nbrfxrates'+day.slice(0,4)+'.xml';}
export function parseBnrHistory(xml,day,today){
 const source=bnrHistoryURL(day);if(day>today||typeof xml!=='string'||xml.length>BNR_HISTORY_MAX||/<!DOCTYPE|<!ENTITY|<\?(?!xml\s)/i.test(xml)||XMLValidator.validate(xml)!==true)throw error(502,'Arhiva BNR invalidă.');
 try{const root=inspectInvoiceXML(xml);if(root.local!=='DataSet')throw Error();}catch{throw error(502,'Structură XML BNR neconfirmată.');}
 const d=parser.parse(xml).DataSet,body=d?.Body,pub=d?.Header?.PublishingDate,year=day.slice(0,4);let cubes=body?.Cube;if(cubes&&!Array.isArray(cubes))cubes=[cubes];
 if(!['https://www.bnr.ro/xsd','http://www.bnr.ro/xsd'].includes(d?.['@_xmlns'])||d?.Header?.Publisher!=='National Bank of Romania'||d?.Header?.MessageType!=='DR'||body?.OrigCurrency!=='RON'||!validDueDate(pub)||pub>today||pub.slice(0,4)!==year||!Array.isArray(cubes)||!cubes.length||cubes.length>366)throw error(502,'Arhiva și anul BNR nu sunt confirmate.');
 const seen=new Set();let row=null;for(const cube of cubes){const date=cube?.['@_date'];if(!validDueDate(date)||date.slice(0,4)!==year||date>pub||seen.has(date))throw error(502,'Dată BNR neconfirmată sau repetată.');seen.add(date);if(date===day)row=cube;}
 if(!row)return {state:'not_found',rows:[],source,publication_date:null};
 if(!Array.isArray(row.Rate)||!row.Rate.length||row.Rate.length>100)throw error(502,'Lista de cursuri BNR nu este confirmată.');
 const currencies=new Set(),rows=[];for(const rate of row.Rate){const currency=rate?.['@_currency'],multiplier=rate?.['@_multiplier']??'1',value=rate?.['#text'];if(!/^[A-Z]{3}$/.test(currency??'')||currencies.has(currency)||!/^\d{1,5}$/.test(multiplier)||Number(multiplier)<=0||typeof value!=='string'||!/^\d{1,8}\.\d{4}$/.test(value)||Number(value)<=0)throw error(502,'Curs BNR neconfirmat sau repetat.');currencies.add(currency);rows.push({label:multiplier+' '+currency,value:value+' RON'});}
 return {state:'reported',rows,source,publication_date:day};
}
export async function readBnrHistory(day,today,{fetcher=(u,o)=>fetch(u,o)}={}){
 const url=bnrHistoryURL(day);if(day>today)throw error(400,'Data nu poate fi în viitor.');const signal=AbortSignal.timeout(15000);let r;try{r=await fetcher(url,{method:'GET',headers:{Accept:'application/xml,text/xml'},redirect:'error',signal});if(!r.ok)throw Error();return parseBnrHistory(new TextDecoder('utf-8',{fatal:true}).decode(await readBoundedBytes(r,BNR_HISTORY_MAX,error)),day,today);}catch{void r?.body?.cancel().catch(()=>{});throw error(502,'Arhiva BNR nu a putut fi confirmată.');}
}
