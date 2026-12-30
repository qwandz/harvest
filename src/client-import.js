import {previewIdentity} from './import-identity.js';
import Papa from 'papaparse';
export const CLIENT_IMPORT_LIMIT=50,CLIENT_IMPORT_BYTES=128_000;
const normalizeHeader=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/[\s_-]+/g,' ');
const aliases=new Map([
 ['forma juridica','form'],['tip entitate','form'],['forma de organizare','form'],
 ['denumire','name'],['denumire firma','name'],['nume','name'],['nume client','name'],['client','name'],['firma','name'],
 ['cui','cui'],['cif','cui'],['cui / cif','cui'],['cui/cif','cui'],['cod fiscal','cui'],['cod unic de inregistrare','cui'],
 ['email','email'],['e mail','email'],['adresa email','email'],['email client','email']
]);
export const CLIENT_TEMPLATE='\uFEFFDenumire;CUI;Email\r\nTaxi Demo Unu SRL;12345678;\r\nTaxi Demo Doi PFA;23456789;\r\n';
export function normalizeClientCui(v){if(typeof v!=='string'||v.length>32)return null;const m=v.trim().match(/^(?:RO\s*)?(\d{2,10})$/i);if(!m)return null;const digits=m[1].replace(/^0+/,'');return /^\d{2,10}$/.test(digits)?digits:null}
const validEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export function inspectClientRows(rows,existing=[],pilot=false){
 if(!Array.isArray(rows)||rows.length<1||rows.length>CLIENT_IMPORT_LIMIT)throw Error('Importul trebuie să conțină între 1 și '+CLIENT_IMPORT_LIMIT+' de firme.');
 const existingIds=new Set(existing.map(x=>normalizeClientCui(x.cui)).filter(Boolean)),counts=new Map();
 const normalized=rows.map((row,index)=>{
  const errors=[];if(!row||typeof row!=='object'||Array.isArray(row))return {index:index+1,name:'',cui:'',email:'',errors:['Rând invalid.']};
  const name=typeof row.name==='string'?row.name.trim():'',cui=normalizeClientCui(row.cui),rawEmail=typeof row.email==='string'?row.email.trim().toLowerCase():'';
  const email=pilot?'':rawEmail;
  if(!name||name.length>240||/[\u0000-\u001F\u007F]/.test(name))errors.push('Denumire obligatorie (maximum 240 caractere, fără caractere de control).');
  if(!cui)errors.push('CUI invalid: 2–10 cifre, prefix RO opțional.');
  if(!pilot&&row.email!=null&&typeof row.email!=='string')errors.push('Email invalid.');
  if(!pilot&&email&&(email.length>254||!validEmail(email)))errors.push('Email invalid.');
  if(cui){counts.set(cui,(counts.get(cui)||0)+1);if(existingIds.has(cui))errors.push('CUI deja existent în cabinet.');}
  return {index:index+1,name,cui:cui||String(row.cui??'').slice(0,32),email,errors};
 });
 for(const r of normalized)if(counts.get(r.cui)>1)r.errors.push('CUI duplicat în fișier.');
 return normalized;
}
export function parseClientCSV(raw,existing=[],pilot=false){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>CLIENT_IMPORT_BYTES)throw Error('Fișierul trebuie să aibă maximum 128 KB.');
 const parsed=Papa.parse(raw.replace(/^\uFEFF/,''),{skipEmptyLines:'greedy',dynamicTyping:false,delimitersToGuess:[';',',','\t']});
 if(parsed.errors.length)throw Error('Fișier CSV invalid: verifică separatorul, ghilimelele și rândurile.');
 if(!parsed.data.length||![';',',','\t'].includes(parsed.meta.delimiter))throw Error('Folosește un CSV cu separator punct și virgulă, virgulă sau tabulator.');
 const header=parsed.data[0].map(v=>aliases.get(normalizeHeader(v))||null);
 if(header.filter(x=>x==='name').length!==1||header.filter(x=>x==='cui').length!==1||header.filter(x=>x==='email').length>1||header.filter(x=>x==='form').length>1)throw Error('Antet obligatoriu unic: Denumire, CUI; Email și Forma juridică sunt opționale și unice.');
 const rows=parsed.data.slice(1).map(row=>({name:row[header.indexOf('name')],cui:row[header.indexOf('cui')],email:header.includes('email')?row[header.indexOf('email')]:'',form:row[header.indexOf('form')],badWidth:row.length!==header.length}));
 const preview=inspectClientRows(rows,existing,pilot);
 preview.forEach((r,i)=>{previewIdentity(r,rows[i]);if(rows[i].badWidth)r.errors.push('Număr de coloane diferit de antet.');});
 return {rows:preview,ignored:header.filter(x=>x===null).length};
}
