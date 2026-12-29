export const CONFIDENTIAL_LIMIT=100;
export const SOURCE_LINE_LIMIT=2500;
const plain=(x,max)=>typeof x==='string'&&x.length<=max&&!/[\u0000\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(x);
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>ks.includes(k));
export function validCnpChecksum(v){return /^\d{13}$/.test(v)&&Number(v[12])===((n=>n===10?1:n)([...'279146358279'].reduce((s,x,i)=>s+Number(x)*Number(v[i]),0)%11))}
export function validIbanChecksum(v){const s=v.replace(/\s/g,'').toUpperCase();if(!/^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(s))return false;let n=0;for(const ch of s.slice(4)+s.slice(0,4)){const a=/[A-Z]/.test(ch)?String(ch.charCodeAt(0)-55):ch;for(const d of a)n=(n*10+Number(d))%97}return n===1}
export function validateSecretFields(v){
 if(!exact(v,['cnps','ibans','phones','notes']))throw Error('Câmpuri confidențiale invalide.');
 const list=(arr,max,len,pattern)=>{if(!Array.isArray(arr)||arr.length>max||arr.some(x=>!plain(x,len)||!pattern.test(x))||new Set(arr).size!==arr.length)throw Error('Verifică valorile declarate; nu se acceptă dubluri.');return arr};
 return {cnps:list(v.cnps,8,32,/^\d{13}$/),ibans:list(v.ibans,16,64,/^[A-Za-z]{2}\s*\d{2}[A-Za-z0-9 ]{8,48}$/),phones:list(v.phones,20,100,/^[+0-9 ().;\/,\-]+$/),notes:plain(v.notes??'',2000)?v.notes??'':(()=>{throw Error('Notă prea lungă.')})()};
}
const validateLines=(arr)=>{if(!Array.isArray(arr)||arr.length>SOURCE_LINE_LIMIT||arr.some(r=>!exact(r,['index','text'])||!Number.isInteger(r.index)||r.index<0||r.index>=SOURCE_LINE_LIMIT||!plain(r.text,2500)))throw Error('Fragment de sursă invalid.');return arr};
export function validateConfidentialBundle(b){
 if(!exact(b,['version','source','rows'])||b.version!==1||!exact(b.source,['filename','sha256','base64','paragraph_count','unassigned'])||!Array.isArray(b.rows)||!b.rows.length||b.rows.length>CONFIDENTIAL_LIMIT)throw Error('Pachetul de import este invalid.');
 const s=b.source;
 if(!plain(s.filename,160)||!/^.+\.docx$/i.test(s.filename)||/[\\/]/.test(s.filename)||!/^[a-f0-9]{64}$/.test(s.sha256)||typeof s.base64!=='string'||s.base64.length>280000||!/^([A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s.base64)||!Number.isInteger(s.paragraph_count)||s.paragraph_count<1||s.paragraph_count>SOURCE_LINE_LIMIT)throw Error('Original DOCX sau amprentă invalidă.');
 const used=new Set(),seen=new Set(),mark=arr=>{for(const row of arr){if(row.index>=s.paragraph_count||used.has(row.index))throw Error('Linii sursă duplicate sau în afara documentului.');used.add(row.index)}};
 const unassigned=validateLines(s.unassigned);mark(unassigned);
 const rows=b.rows.map(r=>{
  if(!exact(r,['name','cui','fields','lines'])||!plain(r.name,240)||r.name.trim()!==r.name||!r.name||typeof r.cui!=='string'||!/^\d{2,10}$/.test(r.cui)||seen.has(r.cui))throw Error('Denumire/CUI invalid sau duplicat.');
  seen.add(r.cui);const fields=validateSecretFields(r.fields),lines=validateLines(r.lines);if(!lines.length)throw Error('Fiecare firmă necesită sursa proprie.');mark(lines);return {name:r.name,cui:r.cui,fields,lines};
 });
 if(used.size!==s.paragraph_count)throw Error('Pachet incomplet: lipsesc paragrafe din document.');
 return {version:1,source:{...s,unassigned},rows};
}
