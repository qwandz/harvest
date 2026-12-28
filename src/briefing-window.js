// Pure time-window helpers shared by server and browser. No timezone guesses.
export const BRIEFING_WINDOW_MS=14*24*60*60*1000;
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function validDay(day){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
 const n=Date.parse(day+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===day;
}
function explicitIso(s){
 const m=/^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)(\.\d{1,3})?(Z|[+-](?:0\d|1[0-4]):?[0-5]\d)$/.exec(s);
 if(!m||!validDay(m[1])||m[3]&&m[2].length!==8)return null;
 const zone=m[4].replace(':','');
 if(/^[+-]14[0-5]\d$/.test(zone)&&zone.slice(-2)!=='00')return null;
 const offset=zone==='Z'?0:(Number(zone.slice(1,3))*60+Number(zone.slice(3,5)))*(zone[0]==='-'?-1:1);
 const clock=m[2].length===5?m[2]+':00':m[2];
 const n=Date.parse(m[1]+'T'+clock+(m[3]||'')+'Z')-offset*60000;
 return Number.isFinite(n)?new Date(n).toISOString():null;
}
export function parseBriefingPublicationDate(value){
 if(typeof value!=='string'||value.length>120)return null;
 const s=value.trim(),iso=explicitIso(s);if(iso)return iso;
 // RSS dates must explicitly name GMT/UTC/UT or numeric offset.
 const m=/^(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat),\s+)?(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})\s+((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)\s+(GMT|UTC|UT|[+-](?:0\d|1[0-4]):?[0-5]\d)$/.exec(s);
 if(!m)return null;
 const day=m[4]+'-'+String(MONTHS.indexOf(m[3])+1).padStart(2,'0')+'-'+m[2].padStart(2,'0');
 if(!validDay(day)||m[1]&&DAYS[new Date(day+'T00:00:00Z').getUTCDay()]!==m[1])return null;
 return explicitIso(day+'T'+m[5]+(/^[A-Z]+$/.test(m[6])?'Z':m[6]));
}
export function briefingNow(now=new Date()){
 const n=now instanceof Date?now.getTime():typeof now==='number'?(Math.abs(now)<1e11?now*1000:now):NaN;
 if(!Number.isFinite(n))throw Error('Dată de referință nevalidă.');
 return n;
}
export function isRecentBriefingItem(item,now=new Date()){
 const n=briefingNow(now),timestamp=parseBriefingPublicationDate(item?.publishedAt);
 if(!timestamp)return false;
 const t=Date.parse(timestamp);return t<=n&&t>=n-BRIEFING_WINDOW_MS;
}
