// Documented ANAF XML -> PDF / DAC9 validation. Pure, no default network.
// A trusted route MUST enforce tenant ownership, immutable source/version,
// explicit per-operation authorization and atomic single-use challenge consumption.
import {ANAF_VALIDATOR_CODES,MAX_XML_BYTES,preflightAnafXml} from './anaf-validator-foundation.js';
import {ANAF_PDF_CODES} from './fiscal-coverage.js';
export {ANAF_PDF_CODES};
export const ANAF_PDF_BASE='https://webservicesp.anaf.ro/decl/transformare/rest/v1/';
export const ANAF_DAC9_VALIDATOR='https://webservicesp.anaf.ro/decl/validare/rest/v1/wsdac9/api/v1/validate';
export const ANAF_PDF_MAX_BYTES=8*1024*1024;
const RESPONSE_JSON_MAX=128*1024,MAX_CONSENT_MS=300000;
const error=code=>Object.assign(new Error('ANAF declaration service: '+code),{code});
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const identifier=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const cui=x=>typeof x==='string'&&/^[1-9]\d{1,9}$/.test(x);
const textDecoder=()=>new TextDecoder('utf-8',{fatal:true});
async function digest(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');}
export function anafPdfEndpoint(code){
 if(!ANAF_PDF_CODES.includes(code))throw error('unsupported_code');
 return ANAF_PDF_BASE+(code==='DAC9'?'wsdac9transformare/api/v1/transformare':code);
}
export async function preflightAnafPdfXml(xml){return preflightAnafXml(xml);}
function checkScope(config,request,consent,action){
 if(!object(config)||!object(request)||!object(consent))throw error('scope_not_authorized');
 if(!ANAF_PDF_CODES.includes(request.code)||(action==='dac9-validation'&&request.code!=='DAC9'))throw error('unsupported_code');
 if(!['mock','production'].includes(request.mode)||config.mode!==request.mode)throw error('scope_not_authorized');
 if(request.mode==='production'&&(config.liveEnabled!==true||config.sourceOwnerVerified!==true))throw error('live_disabled_or_owner_unverified');
 for(const key of ['tenantId','companyId','fileId','cui','code','sourceVersion']){
  const type=key==='cui'?cui:key==='sourceVersion'?hex:identifier;
  if(!type(request[key])||config[key]!==request[key]||consent[key]!==request[key])throw error('scope_not_authorized');
 }
 const now=Date.now();
 if(consent.mode!==request.mode||consent.purpose!==(action==='pdf'?'anaf-xml-pdf':'anaf-dac9-validation')||
    consent.explicit!==true||consent.consumed!==true||!hex(consent.sha256)||
    !Number.isSafeInteger(consent.byteCount)||consent.byteCount<1||consent.byteCount>MAX_XML_BYTES||
    !Number.isSafeInteger(consent.confirmedAt)||!Number.isSafeInteger(consent.expiresAt)||
    consent.confirmedAt>now||consent.expiresAt<=now||consent.expiresAt<=consent.confirmedAt||
    consent.expiresAt-consent.confirmedAt>MAX_CONSENT_MS)throw error('consent_required');
}
async function cancel(response){try{await response?.body?.cancel();}catch{}}
const media=response=>(response.headers?.get('content-type')??'').split(';')[0].trim().toLowerCase();
async function readBytes(response,max){
 const cl=response.headers?.get('content-length'),encoding=response.headers?.get('content-encoding');
 if((cl!=null&&(!/^\d+$/.test(cl)||!Number.isSafeInteger(Number(cl))||Number(cl)<1||Number(cl)>max))||
    (encoding&&encoding.toLowerCase()!=='identity')){
  await cancel(response);throw error('response_headers_invalid');
 }
 if(!response.body?.getReader)throw error('unsupported_response');
 const reader=response.body.getReader(),chunks=[];let total=0,iterations=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   if(!(value instanceof Uint8Array))throw error('unsupported_response');
   total+=value.byteLength;
   if(total>max||++iterations>65536)throw error('response_too_large');
   if(value.byteLength)chunks.push(Uint8Array.from(value));
  }
  if(!total||(cl!=null&&Number(cl)!==total))throw error('response_length_mismatch');
  const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return bytes;
 }catch(e){try{await reader.cancel();}catch{}throw error(['response_too_large','response_length_mismatch','unsupported_response'].includes(e?.code)?e.code:'response_read_failed');}
 finally{reader.releaseLock();}
}
function parseResult(data,code,{validate=false}={}){
 const trace=code==='DAC9'?/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i:/^[a-f0-9]{32}$/i;
 if(!object(data)||!['nok',...(validate?['ok']:[])].includes(data.stare)||typeof data.trace_id!=='string'||!trace.test(data.trace_id))throw error('unknown_response');
 const messages=data.Messages;
 if((data.stare==='ok'&&messages!==undefined)||(data.stare==='nok'&&(!Array.isArray(messages)||messages.length<1||messages.length>200||
    messages.some(m=>!object(m)||typeof m.message!=='string'||m.message.length>16000))))throw error('unknown_response');
 // Reflected taxpayer data is not returned, logged or included in errors.
 return {providerStatus:data.stare,traceId:data.trace_id,messageCount:messages?.length??0};
}
async function readResult(response,code,opts){
 const bytes=await readBytes(response,RESPONSE_JSON_MAX);let data;
 try{data=JSON.parse(textDecoder().decode(bytes));}catch{throw error('invalid_json');}
 return parseResult(data,code,opts);
}
export function inspectAnafPdfContainer(bytes){
 // Bounded media-container sanity check, not PDF parsing, malware screening,
 // XML extraction, cryptographic signature or legal validity.
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<16||bytes.byteLength>ANAF_PDF_MAX_BYTES)throw error('invalid_pdf_size');
 const asAscii=part=>String.fromCharCode(...part);
 if(!/^%PDF-[12]\.\d(?:\r|\n)/.test(asAscii(bytes.subarray(0,12))))throw error('invalid_pdf_header');
 if(!/%%EOF[\x09\x0a\x0c\x0d\x20]*$/.test(asAscii(bytes.subarray(Math.max(0,bytes.byteLength-1024)))))throw error('invalid_pdf_eof');
 return true;
}
async function execute(input,action){
 let {config,request,consent,xml,fetcher}=input??{};
 config=object(config)?{...config}:config;request=object(request)?{...request}:request;consent=object(consent)?{...consent}:consent;
 checkScope(config,request,consent,action);
 if(!(xml instanceof Uint8Array)||xml.byteLength<1||xml.byteLength>MAX_XML_BYTES)throw error('invalid_xml_size');
 const bytes=Uint8Array.from(xml),evidence=await preflightAnafPdfXml(bytes);
 if(evidence.bytes!==consent.byteCount||evidence.sha256!==consent.sha256)throw error('file_changed');
 checkScope(config,request,consent,action);
 const info={code:request.code,mode:request.mode,sourceSha256:evidence.sha256,sourceBytes:evidence.bytes,
  sourceVersion:request.sourceVersion,providerStatus:null,traceId:null,messageCount:null,
  transformed:false,pdfBytes:null,pdfSha256:null,pdfSize:null,containerChecked:false,signed:false,filed:false};
 // Never invoke even injected transport for mock. There is no fabricated PDF.
 if(request.mode==='mock')return {...info,source:'synthetic-local'};
 if(typeof fetcher!=='function')throw error('transport_not_configured');
 const url=action==='pdf'?anafPdfEndpoint(request.code):ANAF_DAC9_VALIDATOR;
 let response;
 try{response=await fetcher(url,{method:'POST',headers:{'Content-Type':'application/xml',Accept:action==='pdf'?'application/pdf, application/json':'application/json'},
  body:bytes,redirect:'error',signal:AbortSignal.timeout(15000)});}catch{throw error('request_failed');}
 if(!response||response.redirected||(response.url&&response.url!==url)){await cancel(response);throw error('unexpected_redirect');}
 if(response.status!==200){await cancel(response);throw error(response.status===429?'rate_limited':'provider_unavailable');}
 const source='official-response'; // a trusted production route supplies actual fetcher
 if(media(response)==='application/json')return {...info,...await readResult(response,request.code,{validate:action==='dac9-validation'}),source};
 if(action!=='pdf'||media(response)!=='application/pdf'){await cancel(response);throw error('unsupported_response');}
 const pdfBytes=await readBytes(response,ANAF_PDF_MAX_BYTES);
 inspectAnafPdfContainer(pdfBytes);
 return {...info,source,transformed:true,pdfBytes,pdfSize:pdfBytes.byteLength,pdfSha256:await digest(pdfBytes),containerChecked:true};
}
export async function transformAnafXmlToPdf(input){return execute(input,'pdf');}
export async function validateAnafDac9Xml(input){return execute(input,'dac9-validation');}

// Only D406's exact ANAF CLI instructions are established here. Arguments
// are advisory: execute neither Java nor downloaded binaries from the Worker.
// Local operator places verified official JAR and copied XML in isolated directory.
// No shell, certificates, PINs or signing flags may be added.
export function planD406DukLocal({action,year,month}={}){
 if(!['validate','pdf'].includes(action)||!Number.isInteger(year)||year<2021||year>2099||!Number.isInteger(month)||month<1||month>12)throw error('invalid_duk_plan');
 const jar='DUKIntegrator_AnLunaUI.jar',xml='declaratie-D406.xml',pdf='declaratie-D406.pdf';
 const args=['-jar',jar,action==='validate'?'-v':'-p','D406',xml,'$',...(action==='validate'?['$']:['0','0',pdf]),'an='+year,'luna='+month];
 return {program:'java',args,input:xml,output:action==='pdf'?pdf:null,executed:false,signed:false,filed:false,
  source:'https://static.anaf.ro/static/10/Anaf/Informatii_R/saf_t.htm',sourceRevision:'2026-02-19'};
}
