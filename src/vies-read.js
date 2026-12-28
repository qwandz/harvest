// Standalone mock-tested Commission VIES SOAP 1.1 checkVat transport.
// Used only by the disabled-by-default, explicitly confirmed public read route. No default network transport, cache or background calls.
import {XMLParser} from 'fast-xml-parser';
import {inspectInvoiceXML} from './safe-invoice-xml.js';

const URL='https://ec.europa.eu/taxation_customs/vies/services/checkVatService';
const SOAP='http://schemas.xmlsoap.org/soap/envelope/';
const VIES='urn:ec.europa.eu:taxud:vies:services:checkVat:types';
const XSI='http://www.w3.org/2001/XMLSchema-instance';
const MAX=65536;
const MEMBERS=new Set('AT BE BG HR CY CZ DK EE FI FR DE EL HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE XI'.split(' '));
const UNAVAILABLE=new Set(['GLOBAL_MAX_CONCURRENT_REQ','MS_MAX_CONCURRENT_REQ','GLOBAL_MAX_CONCURRENT_REQ_TIME','MS_MAX_CONCURRENT_REQ_TIME','SERVICE_UNAVAILABLE','MS_UNAVAILABLE','TIMEOUT']);
const FAULTS=new Set(['INVALID_INPUT','INVALID_REQUESTER_INFO','VAT_BLOCKED','IP_BLOCKED']);
const qname=/^[A-Za-z_][A-Za-z0-9_.-]*(?::[A-Za-z_][A-Za-z0-9_.-]*)?$/;
const reject=()=>{throw Error('VIES XML or request outside supported contract.')};
const parser=new XMLParser({preserveOrder:true,ignoreAttributes:false,attributeNamePrefix:'',parseTagValue:false,trimValues:false,processEntities:false,ignoreDeclaration:true,ignorePiTags:true});

const failure=(status,reason,httpStatus=null)=>({source:'VIES',status,reason,httpStatus});
const dateValue=x=>{
 const m=/^(20\d{2})-(\d{2})-(\d{2})(Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))?$/.exec(x);
 if(!m)reject();
 const day=m[1]+'-'+m[2]+'-'+m[3],ms=Date.parse(day+'T00:00:00Z');
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==day)reject();
 return {day,ms};
};

// XMLValidator + scanner reject DTD/entity definitions, processing instructions,
// duplicate attrs, unbound prefixes, excessive depth/nodes. Parse preserving
// order; additionally enforce exact expanded namespace at each contract node.
function node(entry,inherited){
 if(!entry||typeof entry!=='object'||Array.isArray(entry))reject();
 const names=Object.keys(entry).filter(k=>k!==':@');
 if(names.length!==1||!qname.test(names[0])||!Array.isArray(entry[names[0]]))reject();
 const tag=names[0],attrs=entry[':@']??{},ns=new Map(inherited);
 for(const [k,v] of Object.entries(attrs)){
  if(k==='xmlns'||k.startsWith('xmlns:')){
   if(typeof v!=='string'||/[&\s]/.test(v))reject();
   ns.set(k==='xmlns'?'':k.slice(6),v);
  }
 }
 const pieces=tag.split(':'),local=pieces.at(-1),uri=ns.get(pieces.length===2?pieces[0]:'')||'';
 return {local,uri,ns,attrs,children:entry[tag]};
}
const isWhitespace=e=>Object.keys(e).length===1&&typeof e['#text']==='string'&&!e['#text'].trim();
const elements=(entries,ns)=>entries.filter(e=>!isWhitespace(e)).map(e=>node(e,ns));
function requireTag(n,uri,local){if(n?.uri!==uri||n.local!==local)reject()}
function attributes(n,{optionalNil=false}={}){
 let nil=false;
 for(const [k,v] of Object.entries(n.attrs)){
  if(k==='xmlns'||k.startsWith('xmlns:'))continue;
  const p=k.split(':');
  if(!optionalNil||p.length!==2||n.ns.get(p[0])!==XSI||p[1]!=='nil'||!['true','1','false','0'].includes(v))reject();
  nil=v==='true'||v==='1';
 }
 return nil;
}
function scalar(n,{optionalNil=false}={}){
 const nil=attributes(n,{optionalNil});
 if(!n.children.every(e=>Object.keys(e).length===1&&typeof e['#text']==='string'))reject();
 const value=n.children.map(e=>e['#text']).join('');
 if(nil&&value.trim())reject();
 return value;
}
function parseSoap(xml,target,observedAt){
 if(typeof xml!=='string'||xml.length>MAX||/<!|<\?(?!xml[ \t\r\n])/.test(xml))reject();
 inspectInvoiceXML(xml);
 const roots=elements(parser.parse(xml),new Map());
 if(roots.length!==1)reject();
 const root=roots[0];requireTag(root,SOAP,'Envelope');attributes(root);
 let wrapped=elements(root.children,root.ns);
 if(wrapped[0]?.local==='Header'&&wrapped[0]?.uri===SOAP){
  attributes(wrapped[0]);if(elements(wrapped[0].children,wrapped[0].ns).length)reject();
  wrapped=wrapped.slice(1);
 }
 if(wrapped.length!==1)reject();
 const body=wrapped[0];requireTag(body,SOAP,'Body');attributes(body);
 const payloads=elements(body.children,body.ns);if(payloads.length!==1)reject();
 const p=payloads[0];attributes(p);
 const fields=elements(p.children,p.ns);
 if(p.uri===SOAP&&p.local==='Fault'){
  // SOAP 1.1 standard direct unqualified faultcode/faultstring. Never echo
  // arbitrary upstream text, detail, actor or account data.
  if(fields.length<2||fields.length>4)reject();
  requireTag(fields[0],'','faultcode');requireTag(fields[1],'','faultstring');
  if(!scalar(fields[0]).trim())reject();
  const reason=scalar(fields[1]).trim();
  const extra=fields.slice(2).map(x=>x.local);
  if(fields.slice(2).some(x=>x.uri!=='')||new Set(extra).size!==extra.length||extra.some(x=>!['faultactor','detail'].includes(x)))reject();
  return {kind:'fault',reason:UNAVAILABLE.has(reason)||FAULTS.has(reason)?reason:'UNKNOWN_SOAP_FAULT'};
 }
 requireTag(p,VIES,'checkVatResponse');
 if(fields.length<4||fields.length>6)reject();
 for(let i=0;i<4;i++)requireTag(fields[i],VIES,['countryCode','vatNumber','requestDate','valid'][i]);
 const countryCode=scalar(fields[0]),vatNumber=scalar(fields[1]),requestDate=scalar(fields[2]).trim(),valid=scalar(fields[3]).trim();
 if(countryCode!==target.countryCode||vatNumber!==target.vatNumber||!['true','false','1','0'].includes(valid))reject();
 const {ms}=dateValue(requestDate);
 const today=Date.parse(observedAt.toISOString().slice(0,10)+'T00:00:00Z');
 // Provider xsd:date may carry offset or no zone. Preserve it as issued;
 // reject old/future dates beyond the adjacent civil day. No inferred TZ.
 if(Math.abs(ms-today)>86_400_000)reject();
 const optional=fields.slice(4),known=['name','address'];
 if(optional.some(x=>x.uri!==VIES||!known.includes(x.local))||new Set(optional.map(x=>x.local)).size!==optional.length||optional.length===2&&optional[0].local!=='name')reject();
 optional.forEach(x=>scalar(x,{optionalNil:true})); // parse safely, discard names/addresses
 return {kind:'answer',countryCode,vatNumber,requestDate,valid:valid==='true'||valid==='1'};
}
async function readXml(response){
 const length=response.headers?.get('content-length'),type=response.headers?.get('content-type')||'';
 if(!/^text\/xml(?:\s*;|$)/i.test(type)||!response.body||length&&(!/^\d+$/.test(length)||Number(length)>MAX)){
  await response.body?.cancel().catch(()=>{});reject();
 }
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,text='';
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX){await reader.cancel();reject()}text+=decoder.decode(value,{stream:true})}
  return text+decoder.decode();
 }catch{await reader.cancel().catch(()=>{});reject()}finally{reader.releaseLock()}
}

// Caller must eventually enforce firm/owner authorization, genuine intra-EU
// transaction purpose, duplicate/rate throttling across tenants and privacy terms.
// The explicit confirmation and transport make accidental/unapproved use fail.
export async function verifyViesVat(input,{fetcher,now=new Date()}={}){
 const countryCode=input?.countryCode,vatNumber=input?.vatNumber;
 if(input?.confirmLegitimateUse!==true)return failure('not_requested','LEGITIMATE_USE_REQUIRED');
 if(!MEMBERS.has(countryCode)||typeof vatNumber!=='string'||!/^[0-9A-Z+*.]{2,12}$/.test(vatNumber))return failure('fault','INVALID_LOCAL_INPUT');
 if(typeof fetcher!=='function'||!(now instanceof Date)||!Number.isFinite(now.valueOf()))return failure('unavailable','TRANSPORT_NOT_CONFIGURED');
 const body='<soap:Envelope xmlns:soap="'+SOAP+'" xmlns:v="'+VIES+'"><soap:Body><v:checkVat><v:countryCode>'+countryCode+'</v:countryCode><v:vatNumber>'+vatNumber+'</v:vatNumber></v:checkVat></soap:Body></soap:Envelope>';
 let response;
 try{response=await fetcher(URL,{method:'POST',headers:{Accept:'text/xml','Content-Type':'text/xml; charset=UTF-8',SOAPAction:'""'},body,redirect:'error',signal:AbortSignal.timeout(12_000)})}
 catch{return failure('unavailable','NETWORK_OR_TIMEOUT')}
 const http=response.status;
 if(![200,500].includes(http)){
  await response.body?.cancel().catch(()=>{});
  return failure(http===429||http>=500?'unavailable':'fault','HTTP_ERROR',http);
 }
 let parsed;
 try{parsed=parseSoap(await readXml(response),{countryCode,vatNumber},now)}catch{return failure(http===500?'unavailable':'fault','MALFORMED_RESPONSE',http)}
 if(parsed.kind==='fault')return failure(UNAVAILABLE.has(parsed.reason)?'unavailable':'fault',parsed.reason,http);
 if(http!==200)return failure('unavailable','UNEXPECTED_HTTP_RESPONSE',http);
 return {source:'VIES',status:parsed.valid?'valid':'invalid',countryCode:parsed.countryCode,vatNumber:parsed.vatNumber,requestDate:parsed.requestDate,observedAt:now.toISOString(),httpStatus:http};
}
