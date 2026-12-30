// Documented SAGA Facturi XML receipt purchase format, B/C. No payments or posting.
// https://web.sagasoft.ro/DocumentatieAPI
// https://manual.sagasoft.ro/sagac/topic-274-tratament-fiscal-al-intrarilor/glosar-76-kw-93-letter-I.html
export const RECEIPT_BATCH_LIMIT=40;
export const RECEIPT_PAGE_LIMIT=100;
const plain=(v,max)=>typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v);
const cents=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e9&&Math.abs(v*100-Math.round(v*100))<1e-4?Math.round(v*100):null;
const rateUnits=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100&&Math.abs(v*100-Math.round(v*100))<1e-6?Math.round(v*100):null;
const legalCui=v=>typeof v==='string'&&/^(?:RO ?)?[1-9]\d{1,9}$/i.test(v.trim());
const cui=v=>String(v??'').toUpperCase().replace(/^RO\s*/,'').replace(/\s/g,'');
const validDate=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
export const exactKeys=(v,keys)=>obj(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export const validReceiptClassification=x=>exactKeys(x,['type','description','account','deduction','vat_rate','confirm_single_rate','confirm_normal','confirm_purchase'])&&['B','C'].includes(x.type)&&plain(x.description,180)&&typeof x.account==='string'&&/^[0-9][0-9.]{1,19}$/.test(x.account)&&['normal','N50','I'].includes(x.deduction)&&rateUnits(x.vat_rate)!==null&&x.confirm_single_rate===true&&x.confirm_normal===true&&x.confirm_purchase===true;
export function receiptSourceIssues(d,client,period){
 if(!obj(d))return ['Datele documentului sunt indisponibile.'];
 const issues=[];
 if(d.kind&&d.kind!=='receipt')issues.push('Tip de document incompatibil.');
 if(typeof d.number!=='string'||!/^[A-Za-z0-9][A-Za-z0-9 ._/#-]{0,49}$/.test(d.number)||d.number!==d.number.trim())issues.push('Număr bon obligatoriu și neambiguu (maximum 50 caractere uzuale).');
 if(!validDate(d.date)||period&&d.date.slice(0,7)!==period)issues.push('Data din original trebuie să fie în luna de document aleasă.');
 if(d.currency!=='RON')issues.push('Lotul acceptă numai bonuri de achiziție în RON.');
 if(!plain(d.seller?.name,180)||!legalCui(d.seller?.cui))issues.push('Verifică denumirea și CUI-ul furnizorului din original.');
 if(!plain(client.name,180)||!legalCui(client.cui))issues.push('Firma selectată are nevoie de denumire și CUI valid.');
 if(cui(d.seller?.cui)===cui(client.cui))issues.push('Furnizorul nu poate fi firma cumpărătoare selectată.');
 if(d.seller?.country&&String(d.seller.country).toUpperCase()!=='RO')issues.push('Achiziția din afara României necesită un flux fiscal separat.');
 if(d.receiptBuyerCui&&(!legalCui(d.receiptBuyerCui)||cui(d.receiptBuyerCui)!==cui(client.cui)))issues.push('CUI-ul beneficiarului din bon nu coincide cu firma selectată.');
 const amounts=[d.net,d.vat,d.total].map(cents);
 if(amounts.some(v=>v===null)||amounts[0]<=0||amounts[2]<=0||amounts[0]+amounts[1]!==amounts[2])issues.push('Baza, TVA și totalul trebuie să fie valori RON pozitive, reconciliate exact la bani (TVA poate fi zero).');
 if(d.receiptItems!=null&&(!Array.isArray(d.receiptItems)||d.receiptItems.length>60||d.receiptItems.some(l=>!plain(l?.description,120)||cents(l.gross)===null)||d.receiptItems.length>0&&d.receiptItems.reduce((a,l)=>a+cents(l.gross),0)!==amounts[2]))issues.push('Liniile salvate ale bonului nu coincid cu totalul original.');
 if(Array.isArray(d.flags)&&d.flags.some(f=>typeof f==='string'&&/mai multe cote|mai multe documente|tipul documentului pare diferit/i.test(f)))issues.push('OCR a semnalat cote multiple, imagine mixtă sau tip diferit. Verifică separat originalul; lotul nu acceptă cazuri ambigue.');
 return [...new Set(issues)];
}
export function receiptClassificationIssues(d,client,period,x){
 const issues=receiptSourceIssues(d,client,period);
 if(!validReceiptClassification(x)||!d)return [...issues,'Alege tipul B/C, cont, descriere, cotă TVA, deducere și confirmă explicit tratamentul.'];
 // B routes to the real selected firm but does not claim its CIF is printed.
 if(x.type==='B'&&d.receiptBuyerCui)issues.push('Bonul are CUI beneficiar: alege C numai după verificarea originalului.');
 if(x.type==='C'&&(!legalCui(d.receiptBuyerCui)||cui(d.receiptBuyerCui)!==cui(client.cui)))issues.push('Tipul C cere CUI-ul beneficiarului tipărit și identic cu firma selectată.');
 if(d.receiptVatRate!=null&&rateUnits(d.receiptVatRate)!==rateUnits(x.vat_rate))issues.push('Cota selectată nu coincide cu cota salvată din original.');
 if(cents(d.net)!==null&&cents(d.vat)!==null&&Math.round(cents(d.net)*rateUnits(x.vat_rate)/10000)!==cents(d.vat))issues.push('TVA nu se reconciliază la această cotă unică. Pentru cote/rotunjiri multiple, operează separat în SAGA.');
 return [...new Set(issues)];
}
export function receiptSourceData(d){const copy={...d};delete copy.sagaReceiptDraft;delete copy.sagaReceipt;return copy;}
export const receiptSourceRevision=(d,client,sha)=>sha(JSON.stringify({source:receiptSourceData(d),company:{id:client.id,cui:client.cui,name:client.name}}));
export const receiptIdentity=d=>cui(d?.seller?.cui)&&typeof d?.number==='string'&&d.number.trim()&&d.date?[cui(d.seller.cui),d.number.trim().toUpperCase(),d.date].join('|'):null;
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const tag=(t,v)=>'<'+t+'>'+esc(v)+'</'+t+'>';
const date=x=>x.split('-').reverse().join('.');
const decimal=x=>x.toFixed(2);
export function receiptBuyerForSaga(d,client,x){return x.type==='C'?d.receiptBuyerCui.trim():client.cui.trim()}
export function sagaReceiptXML(rows,client,period){
 if(!Array.isArray(rows)||rows.length<1||rows.length>RECEIPT_BATCH_LIMIT||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Lotul acceptă 1–40 bonuri unice.');
 const ids=rows.map(r=>receiptIdentity(r.data));if(ids.some(x=>!x)||new Set(ids).size!==ids.length)throw Error('Lotul conține identități de document duplicate.');
 const xml=rows.map(({id,data:d,classification:x})=>{
  const issues=receiptClassificationIssues(d,client,period,x);if(issues.length)throw Error(issues.join(' '));
  const buyer=receiptBuyerForSaga(d,client,x);
  const head=tag('FurnizorNume',d.seller.name)+tag('FurnizorCIF',d.seller.cui.trim())+tag('FurnizorTara','RO')+tag('ClientNume',client.name)+tag('ClientCIF',buyer)+tag('ClientTara','RO')+tag('FacturaNumar',d.number)+tag('FacturaData',date(d.date))+tag('FacturaScadenta','')+tag('FacturaMoneda','RON')+tag('FacturaTaxareInversa','Nu')+tag('FacturaTVAIncasare','Nu')+tag('FacturaTip',x.type);
  const line=tag('LinieNrCrt',1)+tag('Descriere',x.description)+tag('UM','BUC')+tag('Cantitate',1)+tag('Pret',decimal(d.net))+tag('Valoare',decimal(d.net))+tag('ProcTVA',x.vat_rate)+tag('TVA',decimal(d.vat))+tag('Cont',x.account)+(x.deduction==='normal'?'':tag('TipDeducere',x.deduction));
  return '<Factura><Antet>'+head+'</Antet><Detalii><Continut><Linie>'+line+'</Linie></Continut></Detalii>'+tag('GUID_factura',id)+'</Factura>';
 });
 return '<?xml version="1.0" encoding="UTF-8"?>\n<Facturi>'+xml.join('\n')+'</Facturi>';
}
// Scoped duplicate detection against active or exported receipts and invoices,
// comparing normalized keys and legacy JSON. No reliance on file hash alone.
const value=(a,path)=>`(CASE WHEN json_valid(${a}.data) THEN json_extract(${a}.data,'${path}') END)`;
const stripped=v=>`replace(replace(replace(replace(replace(upper(trim(${v})),' ',''),char(9),''),char(10),''),char(13),''),char(160),'')`;
const supplier=a=>`(CASE WHEN substr(${stripped(value(a,'$.seller.cui'))},1,2)='RO' THEN substr(${stripped(value(a,'$.seller.cui'))},3) ELSE ${stripped(value(a,'$.seller.cui'))} END)`;
export function receiptCollisionSQL(a,{exportedReceiptsOnly=false}={}){
 const q='collision_doc';
 return `EXISTS(SELECT 1 FROM documents ${q} WHERE ${q}.workspace_id=${a}.workspace_id AND ${q}.client_id=${a}.client_id AND ${q}.id<>${a}.id AND ${exportedReceiptsOnly?`${q}.kind='receipt' AND ${q}.status='exported'`:`${q}.kind IN ('receipt','invoice') AND ${q}.status IN ('review','approved','exported')`} AND ((${a}.duplicate_key IS NOT NULL AND ${q}.duplicate_key=${a}.duplicate_key) OR (${supplier(a)}<>'' AND ${supplier(a)}=${supplier(q)} AND upper(trim(${value(a,'$.number')}))<>'' AND upper(trim(${value(a,'$.number')}))=upper(trim(${value(q,'$.number')})) AND ${value(a,'$.date')}<>'' AND ${value(a,'$.date')}=${value(q,'$.date')})))`;
}
