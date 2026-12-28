// Official ANAF XML validator contract; caller must enforce atomic consent.
import {inspectInvoiceXML} from './safe-invoice-xml.js';
export const ANAF_VALIDATOR_BASE = 'https://webservicesp.anaf.ro/decl/validare/rest/v1/';
export const ANAF_VALIDATOR_CODES = Object.freeze([
  'C168','D177','D181','D182','D183','D184','D212','D213','D214','D230','D390','D708','N015','N016','S1079'
]);
export const MAX_XML_BYTES = 2 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 128 * 1024;
const MAX_CONSENT_MS = 5 * 60 * 1000;
const err = code => Object.assign(new Error('ANAF validator: ' + code), {code});
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
async function digest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), v=>v.toString(16).padStart(2,'0')).join('');
}
function checkScope(config, request, consent) {
  // All three records must be constructed by a authenticated server, not
  // accepted from an untrusted browser. A one-time consent must be consumed
  // atomically before invocation, bound to the exact file hash and action.
  if (!object(config)||!object(request)||!object(consent)) throw err('scope_not_authorized');
  if (!ANAF_VALIDATOR_CODES.includes(request.code)) throw err('unsupported_code');
  if (config.mode !== request.mode || !['mock','production'].includes(config.mode) ||
      (config.mode === 'production' && config.liveEnabled !== true)) throw err('live_disabled');
  for (const k of ['tenantId','companyId','fileId']) {
    if (!validId(request[k]) || config[k] !== request[k] || consent[k] !== request[k])
      throw err('scope_not_authorized');
  }
  const now = Date.now();
  if (consent.purpose !== 'anaf-xml-validation' || consent.mode !== request.mode ||
      consent.code !== request.code || consent.explicit !== true || consent.consumed !== true ||
      !sha(consent.sha256) || !Number.isSafeInteger(consent.confirmedAt) ||
      !Number.isSafeInteger(consent.expiresAt) || consent.confirmedAt > now ||
      consent.expiresAt <= now || consent.expiresAt <= consent.confirmedAt ||
      consent.expiresAt-consent.confirmedAt > MAX_CONSENT_MS) throw err('consent_required');
}
function copyAndCheckXml(xml) {
  // Preserve the selected original bytes. The actual schema/content validation is
  // performed by the official service, not by this preflight check.
  if (!(xml instanceof Uint8Array) || xml.byteLength === 0 ||
      xml.byteLength > MAX_XML_BYTES) throw err('invalid_xml_size');
  const bytes = Uint8Array.from(xml);
  let text;
  try { text = new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
  catch { throw err('unsupported_xml_encoding'); }
  if (text.includes('\0') || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text) ||
      /<\?(?!xml\s)/i.test(text) || /http:\/\/www\.w3\.org\/2001\/XInclude/i.test(text))
    throw err('unsafe_xml_construct');
  const header = text.match(/^\s*<\?xml\s+([^?]*)\?>/);
  if (header) {
    const encoding = header[1].match(/\bencoding\s*=\s*(['"])([^'"]+)\1/i);
    if (encoding && !/^utf-8$/i.test(encoding[2])) throw err('unsupported_xml_encoding');
  }
  const root = (header ? text.slice(header[0].length) : text).trim();
  if (!/^<[A-Za-z_][A-Za-z0-9_.:-]*(?:\s|\/?>)/.test(root)||!root.endsWith('>'))
    throw err('invalid_xml_shape');
  try { const parsed=inspectInvoiceXML(text); if(parsed.isInvoice||parsed.isSignature||/^(?:html|error|TaskResponse)$/i.test(parsed.local))throw Error(); }catch{throw err('invalid_xml_shape');}
  return bytes;
}
export async function preflightAnafXml(xml){const bytes=copyAndCheckXml(xml);return {sha256:await digest(bytes),bytes:bytes.byteLength};}
async function cancel(response) { try { await response?.body?.cancel(); } catch {} }
async function readJson(response) {
  const ct = response.headers?.get('content-type') ?? '';
  const cl = response.headers?.get('content-length');
  if (!/^application\/json(?:\s*;|$)/i.test(ct) || (cl != null && (!/^\d+$/.test(cl)||Number(cl)>MAX_RESPONSE_BYTES))) {
    await cancel(response); throw err('unsupported_response');
  }
  if (!response.body?.getReader) throw err('unsupported_response');
  const reader=response.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,text='';
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done)break;
      if(!(value instanceof Uint8Array))throw err('unsupported_response');
      size+=value.byteLength;
      if(size>MAX_RESPONSE_BYTES)throw err('response_too_large');
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
    return JSON.parse(text);
  } catch(error) {
    try { await reader.cancel(); } catch {}
    throw err(error?.code==='response_too_large'?'response_too_large':'invalid_json');
  } finally { reader.releaseLock(); }
}
export function parseAnafValidation(data) {
  if (!object(data) || !['ok','nok'].includes(data.stare) ||
      typeof data.trace_id !== 'string' || !/^[a-f0-9]{32}$/i.test(data.trace_id))
    throw err('unknown_response');
  const messages = data.Messages;
  if ((data.stare==='ok' && messages!==undefined) ||
      (data.stare==='nok' && (!Array.isArray(messages)||messages.length===0||messages.length>200||
        messages.some(m=>!object(m)||typeof m.message!=='string'||m.message.length>16000))))
    throw err('unknown_response');
  // Provider text may reflect personal XML data; do not return any of it.
  // nok also covers invalid call parameters, so no claim that XML is invalid.
  return {providerStatus:data.stare, messageCount:messages?.length??0, traceId:data.trace_id,
    filed:false};
}
export async function validateAnafXml({config,request,consent,xml,fetcher}) {
  // Snapshot caller records before an asynchronous digest; no mid-flight scope
  // or code change is permitted. Records must originate from trusted server.
  config=object(config)?{...config}:config;
  request=object(request)?{...request}:request;
  consent=object(consent)?{...consent}:consent;
  checkScope(config,request,consent);
  const bytes = copyAndCheckXml(xml);
  if(await digest(bytes)!==consent.sha256)throw err('file_changed');
  // Hashing is asynchronous; recheck expiry and all scope before transmission.
  checkScope(config,request,consent);
  if(typeof fetcher!=='function')throw err('transport_not_configured');
  const url=ANAF_VALIDATOR_BASE+request.code;
  let response;
  try {
    response=await fetcher(url,{method:'POST',headers:{'Content-Type':'application/xml',Accept:'application/json'},
      body:bytes,redirect:'error',signal:AbortSignal.timeout(15000)});
  } catch { throw err('request_failed'); }
  if(!response||response.redirected||(response.url&&response.url!==url)) {
    await cancel(response);throw err('unexpected_redirect');
  }
  if(response.status!==200) {
    await cancel(response);throw err(response.status===429?'rate_limited':'provider_unavailable');
  }
  return {...parseAnafValidation(await readJson(response)),code:request.code,mode:request.mode};
}
