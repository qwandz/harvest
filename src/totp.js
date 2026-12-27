// RFC 6238 (30 second period, HMAC-SHA1); no network or external OTP service.
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function encodeBase32(bytes){let buffer=0,bits=0,result='';for(const b of bytes){buffer=(buffer<<8)|b;bits+=8;while(bits>=5){bits-=5;result+=alphabet[(buffer>>>bits)&31]}}if(bits)result+=alphabet[(buffer<<(5-bits))&31];return result}
export function decodeBase32(value){if(typeof value!=='string'||!value.length||!/^[A-Z2-7]+$/.test(value))throw Error('Cheie TOTP invalidă.');let buffer=0,bits=0,out=[];for(const c of value){buffer=(buffer<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((buffer>>>bits)&255)}}if(bits&&(buffer&((1<<bits)-1)))throw Error('Cheie TOTP invalidă.');return Uint8Array.from(out)}
export async function totp(seed,step,digits=6){if(!Number.isSafeInteger(step)||step<0)throw Error('Pas TOTP invalid.');const bytes=new Uint8Array(8);new DataView(bytes.buffer).setBigUint64(0,BigInt(step));const k=await crypto.subtle.importKey('raw',decodeBase32(seed),{name:'HMAC',hash:'SHA-1'},false,['sign']);const hash=new Uint8Array(await crypto.subtle.sign('HMAC',k,bytes)),offset=hash[hash.length-1]&15;return String((new DataView(hash.buffer).getUint32(offset)&0x7fffffff)%(10**digits)).padStart(digits,'0')}
const same=(a,b)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
export async function validStep(seed,code,now,last=-1){if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;const cur=Math.floor(now/30);let match=null;for(const step of [cur-1,cur,cur+1]){if(step>=0&&same(await totp(seed,step),code)&&step>last)match=step;}return match}
const rawRecovery=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
export function makeRecoveryCodes(){return Array.from({length:8},()=>rawRecovery().match(/.{1,4}/g).join('-'))}
export function normalizeRecovery(code){if(typeof code!=='string'||code.length>39)return null;const s=code.replace(/-/g,'').toUpperCase();return /^[A-F0-9]{32}$/.test(s)?s:null}
export const recoveryHash=(h,user,code)=>h.sha('harvest:mfa:recovery:'+user+':'+normalizeRecovery(code));
export const newSeed=()=>encodeBase32(crypto.getRandomValues(new Uint8Array(20)));
