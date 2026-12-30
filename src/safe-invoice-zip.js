// Strict ZIP subset for invoice packages. Preflight every record before
// decompressing. APPNOTE offsets are from the public PKWARE specification.
export const ZIP_LIMITS=Object.freeze({compressed:10_000_000,entry:5_000_000,total:8_000_000,entries:2,ratio:250});
const fail=()=>{throw Error('Arhivă ZIP invalidă, nesuportată sau peste limite; păstrați originalul pentru verificare manuală.')};
const utf8=new TextDecoder('utf-8',{fatal:true});
const table=new Uint32Array(256);for(let i=0;i<256;i++){let c=i;for(let j=0;j<8;j++)c=(c&1)?(0xedb88320^(c>>>1)):c>>>1;table[i]=c>>>0}
export function zipCRC32(bytes){let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function checkExtra(bytes,start,length){
 const end=start+length;if(length>1024||end>bytes.length)fail();const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 for(let p=start;p<end;){if(p+4>end)fail();const id=view.getUint16(p,true),n=view.getUint16(p+2,true);if([0x0001,0x9901,0x7075,0x0017].includes(id)||p+4+n>end)fail();p+=4+n}
}
function safeName(bytes,flags){
 if(!bytes.length||bytes.length>180||(!(flags&0x800)&&bytes.some(x=>x>127)))fail();
 let name;try{name=utf8.decode(bytes)}catch{fail()}
 if(!/^[\p{L}\p{N}_][\p{L}\p{N}_. -]*\.xml$/iu.test(name)||name.includes('..')||name!==name.trim())fail();
 return name;
}
export function inspectBoundedZip(bytes,{limits=ZIP_LIMITS,namePolicy=safeName,centralBytes=8192}={}){
 if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>limits.compressed)fail();
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length,u16=p=>{if(p<0||p+2>n)fail();return v.getUint16(p,true)},u32=p=>{if(p<0||p+4>n)fail();return v.getUint32(p,true)};
 let e=-1;for(let p=n-22;p>=Math.max(0,n-22-1024);p--)if(u32(p)===0x06054b50&&p+22+u16(p+20)===n){if(e!==-1)fail();e=p;}
 if(e<0||u16(e+4)!==0||u16(e+6)!==0)fail();
 const count=u16(e+10),offset=u32(e+16),length=u32(e+12);
 if(!count||count>limits.entries||u16(e+8)!==count||length>centralBytes||offset+length!==e||offset===0)fail();
 const names=new Set(),entries=[];let total=0,p=offset;
 for(let i=0;i<count;i++){
  if(p+46>e||u32(p)!==0x02014b50)fail();
  const needed=u16(p+6),flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),size=u32(p+24),nameLength=u16(p+28),extra=u16(p+30),comment=u16(p+32),disk=u16(p+34),attrs=u32(p+38),local=u32(p+42),end=p+46+nameLength+extra+comment,unixType=(attrs>>>16)&0xf000;
  if(needed>20||disk||flags&~0x080e||![0,8].includes(method)||(method===0&&(flags&6)!==0)||!size||size>limits.entry||!compressed||compressed>limits.compressed||size>compressed*limits.ratio||(method===0&&compressed!==size)||comment>256||end>e||(attrs&0x10)!==0||![0,0x8000].includes(unixType))fail();
  total+=size;if(total>limits.total)fail();
  const nameBytes=bytes.subarray(p+46,p+46+nameLength),name=namePolicy(nameBytes,flags),key=name.normalize('NFKC').toLowerCase();if(names.has(key))fail();names.add(key);
  checkExtra(bytes,p+46+nameLength,extra);
  if(local+30>offset||u32(local)!==0x04034b50||u16(local+4)!==needed||u16(local+6)!==flags||u16(local+8)!==method)fail();
  const localCrc=u32(local+14),localCompressed=u32(local+18),localSize=u32(local+22),localName=u16(local+26),localExtra=u16(local+28),dataStart=local+30+localName+localExtra,dataEnd=dataStart+compressed;
  if(localName!==nameLength||dataEnd>offset||!nameBytes.every((x,j)=>bytes[local+30+j]===x))fail();
  checkExtra(bytes,local+30+localName,localExtra);
  let recordEnd=dataEnd;
  if(flags&8){
   if((localCrc!==0&&localCrc!==crc)||(localCompressed!==0&&localCompressed!==compressed)||(localSize!==0&&localSize!==size))fail();
   let descriptor=dataEnd;if(u32(descriptor)===0x08074b50)descriptor+=4;
   if(descriptor+12>offset||u32(descriptor)!==crc||u32(descriptor+4)!==compressed||u32(descriptor+8)!==size)fail();recordEnd=descriptor+12;
  }else if(localCrc!==crc||localCompressed!==compressed||localSize!==size)fail();
  entries.push({name,method,crc,size,compressed,local,dataStart,dataEnd,recordEnd});p=end;
 }
 if(p!==e)fail();
 // No unindexed local members, gaps, appended payloads or overlapping ranges.
 let end=0;for(const x of [...entries].sort((a,b)=>a.local-b.local)){if(x.local!==end)fail();end=x.recordEnd}if(end!==offset)fail();
 return entries;
}
export function inspectInvoiceZip(bytes){return inspectBoundedZip(bytes);}
async function inflateExact(data,size){
 // Native Workers Compression Streams support deflate-raw and reject
 // trailing bytes. Supply small compressed chunks and never accept more
 // than the declared (already bounded) output; no unbounded inflateSync.
 let pos=0,written=0;const output=new Uint8Array(size);
 const input=new ReadableStream({pull(c){if(pos===data.length){c.close();return}const end=Math.min(data.length,pos+512);c.enqueue(data.subarray(pos,end));pos=end;}});
 const reader=input.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(value.byteLength>size-written){try{await reader.cancel()}catch{}fail()}output.set(value,written);written+=value.byteLength}}
 catch{fail()}finally{reader.releaseLock()}
 if(written!==size)fail();return output;
}
export async function readBoundedZipMembers(bytes,policy,includeBytes=false){
 const entries=inspectBoundedZip(bytes,policy),result=[];
 for(const e of entries){
  const compressed=bytes.subarray(e.dataStart,e.dataEnd),data=e.method===0?compressed:await inflateExact(compressed,e.size);
  if(data.length!==e.size||zipCRC32(data)!==e.crc)fail();
  let text;try{text=utf8.decode(data)}catch{fail()}
  result.push({name:e.name,text,...(includeBytes?{bytes:data}:{})});
 }
 return result;
}

export async function readInvoiceMembers(bytes,includeBytes=false){return readBoundedZipMembers(bytes,undefined,includeBytes);}
