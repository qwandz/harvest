// Browser-local .eml fallback, no provider/network calls or body hydration.
import PostalMime from 'postal-mime';
import {inspectInvoiceXML} from './safe-invoice-xml.js';
export const MAIL_EML_LIMITS=Object.freeze({source:8*1024*1024,attachment:5*1024*1024,aggregate:8*1024*1024,attachments:8,depth:8,headers:64*1024,parts:32,forwardedDepth:0,forwardedAddresses:0});
const L=MAIL_EML_LIMITS;
const options=Object.freeze({attachmentEncoding:'arraybuffer',forceRfc822Attachments:true,maxNestingDepth:L.depth,maxHeadersSize:L.headers,maxPartCount:L.parts,maxRfc822NestingDepth:L.forwardedDepth,maxForwardedAddresses:L.forwardedAddresses});
const fail=msg=>{throw Error(msg)};
const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
const safeText=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/gu,' ').trim().slice(0,max):'';
const safeLabel=v=>safeText(v,160)||'Atașament fără nume';
function strictRootHeaders(bytes){
 // PostalMime is intentionally tolerant. Require an actual, bounded header
 // block, valid field names, unfolded continuations and one singleton value.
 const prefix=new TextDecoder('latin1').decode(bytes.subarray(0,Math.min(bytes.length,L.headers+4)));
 const sep=prefix.search(/\r\n\r\n|\n\n/);
 if(sep<0||sep>L.headers)fail('Antetul EML lipsește sau depășește limita.');
 const header=prefix.slice(0,sep);
 if(!header||/\r(?!\n)|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(header))fail('Antet EML nevalid.');
 const singleton=new Set(['from','subject','date','mime-version','content-type','content-disposition','content-transfer-encoding','message-id']);
 let last='',seen=new Set(),count=0;
 for(const line of header.split(/\r?\n/)){
  if(line.length>8192||++count>512)fail('Antet EML prea mare.');
  if(/^[ \t]/.test(line)){if(!last)fail('Continuare de antet EML nevalidă.');continue}
  const m=line.match(/^([!-9;-~]+):[ \t]*(.*)$/);
  if(!m)fail('Câmp de antet EML nevalid.');
  last=m[1].toLowerCase();
  if(singleton.has(last)&&seen.has(last))fail('Antet EML duplicat sau ambiguu.');
  seen.add(last);
 }
 if(!seen.has('from')&&!seen.has('subject')&&!seen.has('date')&&!seen.has('mime-version')&&!seen.has('content-type'))fail('Fișierul nu conține un mesaj EML identificabil.');
}
async function sourceBytes(input){
 let b;
 if(input instanceof Uint8Array){if(input.byteLength>L.source)fail('EML depășește 8 MiB.');b=input.slice()}
 else if(input instanceof ArrayBuffer){if(input.byteLength>L.source)fail('EML depășește 8 MiB.');b=new Uint8Array(input.slice(0))}
 else if(typeof Blob!=='undefined'&&input instanceof Blob){if(input.size>L.source)fail('EML depășește 8 MiB.');b=new Uint8Array(await input.arrayBuffer())}
 else fail('Alege un fișier EML local.');
 if(!b.length||b.length>L.source)fail('EML gol sau peste 8 MiB.');
 return b;
}
const starts=(b,arr)=>b.length>=arr.length&&arr.every((v,i)=>b[i]===v);
function detectMime(b){
 if(starts(b,[0x25,0x50,0x44,0x46,0x2d]))return 'application/pdf';
 if(starts(b,[0xff,0xd8,0xff]))return 'image/jpeg';
 if(starts(b,[137,80,78,71,13,10,26,10]))return 'image/png';
 // XML requires a valid bounded UBL Invoice root, no DTD/entity declarations.
 // No zip, generic markup/HTML, SVG, attached messages or executable formats.
 try{const xml=new TextDecoder('utf-8',{fatal:true}).decode(b);if(xml.trimStart().startsWith('<')&&inspectInvoiceXML(xml).isInvoice)return 'application/xml'}catch{}
 return null;
}
const extensions={'application/pdf':['pdf'],'image/jpeg':['jpg','jpeg'],'image/png':['png'],'application/xml':['xml']};
function acceptedMime(a,b){
 const name=a.filename;
 if(typeof name!=='string'||!name||name.length>160||/[\/\\:\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(name)||name.trim()!==name||name==='.'||name==='..')return null;
 const mime=detectMime(b),ext=name.split('.').at(-1).toLowerCase(),declared=String(a.mimeType||'').toLowerCase();
 if(!mime||!name.includes('.')||!extensions[mime].includes(ext)||!(declared===mime||declared==='application/octet-stream'||mime==='application/xml'&&declared==='text/xml'))return null;
 return mime;
}
export async function parseMailEml(input){
 const raw=await sourceBytes(input);strictRootHeaders(raw);
 const source_sha256=await hex(raw);let parsed;
 try{parsed=await PostalMime.parse(raw,options)}catch{fail('EML nevalid sau limite MIME depășite.')}
 const all=parsed.attachments||[];
 if(!Array.isArray(all)||all.length>L.attachments)fail('EML depășește limita de 8 atașamente enumerate.');
 const attachments=[],rejected=[],seen=new Set();let aggregate=0;
 for(let i=0;i<all.length;i++){
  const a=all[i],part_index=i+1,name=safeLabel(a.filename);
  const reject=reason=>rejected.push({part_index,name,reason});
  const b=a.content instanceof ArrayBuffer?new Uint8Array(a.content):a.content instanceof Uint8Array?a.content:null;
  if(!b||!b.length){reject('empty');continue}
  aggregate+=b.byteLength;
  if(aggregate>L.aggregate)fail('Atașamentele decodificate depășesc 8 MiB.');
  if(b.byteLength>L.attachment){reject('size_limit');continue}
  if(a.rfc822DepthExceeded||String(a.mimeType||'').toLowerCase().startsWith('message/')){reject('nested_message');continue}
  if(String(a.disposition||'').toLowerCase()!=='attachment'||a.contentId||a.related){reject('inline_or_reference');continue}
  const mime=acceptedMime(a,b);
  if(!mime){reject('unsupported');continue}
  const sha256=await hex(b);
  if(seen.has(sha256)){reject('duplicate');continue}
  seen.add(sha256);
  attachments.push({part_index,name:a.filename,mime,part_encoding:'decoded_local',size_bytes:b.byteLength,sha256,bytes:b.slice()});
 }
 // Sender, subject and date are display-only untrusted declarations. Never
 // return text, html, headers, remote links, recipients or raw message bytes.
 const sender=safeText(parsed.from?.address||parsed.from?.name,160);
 const subject=safeText(parsed.subject,240);
 const date=safeText(parsed.date,80);
 return {source_sha256,source_size_bytes:raw.byteLength,sender,subject,date,metadata_untrusted:true,attachments,rejected};
}
