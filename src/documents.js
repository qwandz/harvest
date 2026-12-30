import {extractZFields,zIdentity} from './paperwork.js';
import {validDueDate} from './workflow.js';
import {extractFiscalText,decodeOCRPasses,mergeFiscalPasses} from './ocr-fiscal.js';
import { XMLParser } from 'fast-xml-parser';
import {readInvoiceMembers} from './safe-invoice-zip.js';
import {inspectInvoiceXML,XML_LIMITS} from './safe-invoice-xml.js';
const parser=new XMLParser({removeNSPrefix:true,ignoreAttributes:false,parseTagValue:false,trimValues:true,maxNestedTags:XML_LIMITS.depth,processEntities:{enabled:true,maxEntitySize:16,maxExpansionDepth:1,maxTotalExpansions:XML_LIMITS.entities,maxExpandedLength:XML_LIMITS.bytes,maxEntityCount:1}});
const asList=x=>Array.isArray(x)?x:x?[x]:[];
const val=x=>String(typeof x==='object'&&x!==null?x['#text']??'':x??'');
export const cui=x=>String(x??'').toUpperCase().replace(/^RO\s*/,'').replace(/\s/g,'');
export const money=x=>{if(x===''||x===null||x===undefined)return null;const n=Number(String(x).replace(/\s/g,'').replace(',','.'));return Number.isFinite(n)?n:null};
const party=x=>{const p=x?.Party??{};return {name:val(p.PartyLegalEntity?.RegistrationName??p.PartyName?.Name),cui:val(p.PartyTaxScheme?.CompanyID??p.PartyLegalEntity?.CompanyID??p.PartyIdentification?.ID),address:val(p.PostalAddress?.StreetName),city:val(p.PostalAddress?.CityName),country:val(p.PostalAddress?.Country?.IdentificationCode),county:val(p.PostalAddress?.CountrySubentity)}};
export function parseUBL(xml){return parseInspectedUBL(xml,inspectInvoiceXML(xml));}
function parseInspectedUBL(xml,inspected){
 if(!inspected.isInvoice)throw Error('Doar UBL Invoice este acceptat automat; verificați originalul manual.');
 const parsed=parser.parse(xml), inv=parsed.Invoice;
 if(!inv)throw Error('Doar UBL Invoice este acceptat automat. Notele de credit/CII necesită verificare manuală.');
 const seller=party(inv.AccountingSupplierParty),buyer=party(inv.AccountingCustomerParty);
 const sourceLines=asList(inv.InvoiceLine);if(!sourceLines.length)throw Error('Factura nu conține linii UBL utilizabile.');if(sourceLines.length>200)throw Error('Factura depășește 200 linii; păstrați originalul pentru verificare manuală.');
 const lines=sourceLines.map(l=>({description:val(l.Item?.Name??l.Item?.Description),quantity:money(val(l.InvoicedQuantity)),unit:val(l.InvoicedQuantity?.['@_unitCode'])||'BUC',unitPrice:money(val(l.Price?.PriceAmount)),net:money(val(l.LineExtensionAmount)),vatRate:money(val(l.Item?.ClassifiedTaxCategory?.Percent)),vat:null,account:'',deduction:''}));
 // Derive a line VAT only as a review suggestion; document-level allowances/charges require accountant review.
 for(const l of lines)if(l.net!==null&&l.vatRate!==null)l.vat=Math.round(l.net*l.vatRate)/100;
 const tax=asList(inv.TaxTotal)[0];
 const result={number:val(inv.ID),date:val(inv.IssueDate),due:val(inv.DueDate),currency:val(inv.DocumentCurrencyCode),seller,buyer,net:money(val(inv.LegalMonetaryTotal?.TaxExclusiveAmount)),vat:money(val(tax?.TaxAmount)),total:money(val(inv.LegalMonetaryTotal?.TaxInclusiveAmount)),payable:money(val(inv.LegalMonetaryTotal?.PayableAmount)),lines,reverse:null,cashVAT:null,flags:[...(inv.AllowanceCharge?['Ajustări la nivel de document: verificați liniile.']:[]),...((val(inv.InvoiceTypeCode)&&val(inv.InvoiceTypeCode)!=='380')?['Tip factură special: verificați manual.']:[])],extraction:'ubl'};
 if(!result.number||!validDueDate(result.date)||!result.seller.name||!result.seller.cui||!result.buyer.name||!result.buyer.cui||!/^[A-Z]{3}$/.test(result.currency)||[result.total,result.net,result.vat].some(x=>x==null))throw Error('Date esențiale UBL lipsă sau invalide; verificați originalul manual.');
 if(JSON.stringify(result).length>180000)throw Error('Datele facturii sunt prea mari; păstrați originalul pentru verificare manuală.');return result;
}
export async function decodeInvoiceZip(bytes,includeBytes=false){
 const members=await readInvoiceMembers(bytes,includeBytes);let invoice=null,signatures=0;
 // Every member has passed ZIP structural and CRC checks. Reject ambiguous
 // or unexpected XML members instead of returning the first parseable invoice.
 for(const member of members){const root=inspectInvoiceXML(member.text);if(root.isInvoice){if(invoice)throw Error('Arhiva conține mai multe facturi.');invoice={...member,root};}else if(root.isSignature){if(++signatures>1)throw Error('Arhiva conține mai multe semnături.');}else throw Error('Arhiva conține un XML nesuportat sau un mesaj de eroare.');}
 if(!invoice)throw Error('Arhiva nu conține o factură UBL acceptată.');
 return {...(includeBytes?{bytes:invoice.bytes}:{}),name:invoice.name,text:invoice.text,data:parseInspectedUBL(invoice.text,invoice.root)};
}
export function blankDocument(kind,client){
 return {number:'',date:'',due:'',currency:'RON',seller:{name:'',cui:''},buyer:{name:client?.name||'',cui:client?.cui||''},net:null,vat:null,total:null,payable:null,lines:[],reverse:null,cashVAT:null,cash:null,card:null,other:null,device:'',zMode:'standard',km:null,passengerKm:null,trips:null,zWarning:'',flags:[],extraction:'manual',kind};
}
// OCR never manufactures financial values. Extract only labelled values; leave ambiguous fields blank.
export function extractText(text,kind,client){
 const d=blankDocument(kind,client),passes=decodeOCRPasses(text),parse=kind==='z'?t=>({...d,...extractZFields(t)}):t=>extractFiscalText(t,kind);
 // Old single-pass raw text remains compatible. New scans preserve independent
 // OCR readings; conflicting labels stay blank until reviewed by the accountant.
 const result=passes.length===1&&passes[0].confidence===null?parse(passes[0].text):mergeFiscalPasses(passes,parse,kind);
 const {multi,typeMismatch,blocked,flags=[],...fields}=result;
 if(kind==='receipt')fields.receiptBuyerCui=fields.buyer?.cui||'';
 if(kind==='receipt'&&fields.net==null&&typeof fields.total==='number'&&typeof fields.vat==='number'&&fields.total>=fields.vat&&fields.vat>=0&&!multi&&!typeMismatch&&!blocked?.includes('net')){fields.net=(Math.round(fields.total*100)-Math.round(fields.vat*100))/100;fields.netDerived=true;flags.push('Baza fără TVA este calculată din total minus TVA, nu citită separat. Confirmă valorile și tratamentul contabil.');}
 return {...d,...fields,currency:blocked?.includes('currency')?'':fields.currency||d.currency,seller:{...d.seller,...(fields.seller||{})},buyer:{...d.buyer,...Object.fromEntries(Object.entries(fields.buyer||{}).filter(([,v])=>v))},flags:['Date extrase automat; comparați fiecare câmp cu originalul.',...flags],extraction:'ocr',kind};
}
export function validateInvoice(d,client){
 const issues=[];if(!d.number?.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(d.date??'')||!Number.isFinite(Date.parse(d.date)))issues.push('Număr și dată obligatorii.');
 if(!d.seller?.name||!d.buyer?.name||!d.seller?.cui||!d.buyer?.cui)issues.push('Numele și CUI ale ambelor părți sunt obligatorii.');
 const c=cui(client.cui);if(c!==cui(d.buyer?.cui)&&c!==cui(d.seller?.cui))issues.push('CUI client nu corespunde facturii.');
 if(cui(d.seller?.cui)===cui(d.buyer?.cui))issues.push('Furnizorul și clientul nu pot coincide.');
 if(d.currency!=='RON')issues.push('Valuta necesită flux separat; această versiune exportă numai RON.');
 if(!['yes','no'].includes(d.reverse)||!['yes','no'].includes(d.cashVAT))issues.push('Confirmați taxare inversă și TVA la încasare.');
 if(!Array.isArray(d.lines)||!d.lines.length||d.lines.length>200)issues.push('Introduceți 1–200 linii reale.');
 const ls=d.lines??[];for(const [i,l]of ls.entries())if(!l.description||![l.quantity,l.unitPrice,l.net,l.vat,l.vatRate].every(n=>typeof n==='number'&&Number.isFinite(n))||l.quantity===0||l.vatRate<0||l.vatRate>100||!l.account||!/^[0-9][0-9.]{1,24}$/.test(l.account)||!['','N50','I'].includes(l.deduction??'')||Math.abs(l.net-l.quantity*l.unitPrice)>.02)issues.push('Linia '+(i+1)+': verificați cantitate, preț, valoare, TVA, cont și deducere.');
 if(![d.net,d.vat,d.total].every(n=>typeof n==='number'&&Number.isFinite(n)))issues.push('Bază, TVA și total obligatorii.');
 else if(Math.abs(ls.reduce((a,l)=>a+(Number(l.net)||0),0)-d.net)>.02||Math.abs(ls.reduce((a,l)=>a+(Number(l.vat)||0),0)-d.vat)>.02||Math.abs(d.total-d.net-d.vat)>.02)issues.push('Totalurile nu se reconciliază cu liniile.');
 return issues;
}
// A fiscal receipt cannot become an approved financial source with no date
// or amount. Zero is allowed only as an explicitly entered numeric value;
// optional amounts are never inferred from an absent field.
export function validateReceipt(d){
 const issues=[];if(!validDueDate(d.date))issues.push('Completează data bonului fiscal din original.');
 const numeric=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e9;
 if(!numeric(d.total))issues.push('Completează totalul bonului fiscal din original.');
 if(!/^[A-Z]{3}$/.test(d.currency||''))issues.push('Confirmă moneda bonului.');
 for(const v of [d.net,d.vat,d.cash,d.card])if(v!=null&&!numeric(v)){issues.push('Valoare numerică nevalidă.');break;}
 if(d.receiptVatRate!=null&&(!numeric(d.receiptVatRate)||d.receiptVatRate<0||d.receiptVatRate>100))issues.push('Cota TVA nevalidă.');
 if(d.receiptItems!=null){
  if(!Array.isArray(d.receiptItems)||d.receiptItems.length>60)issues.push('Lista produselor este nevalidă.');
  else if(d.receiptItems.length){let sum=0;for(const l of d.receiptItems){if(!l||typeof l.description!=='string'||!l.description.trim()||l.description.length>120||!numeric(l.quantity)||l.quantity<=0||!numeric(l.unitPrice)||l.unitPrice<0||!numeric(l.gross)||l.gross<0||Math.round(l.quantity*Math.round(l.unitPrice*100))!==Math.round(l.gross*100)){issues.push('Verifică fiecare produs: descriere, cantitate, preț și valoare.');break}sum+=Math.round(l.gross*100);}if(numeric(d.total)&&sum!==Math.round(d.total*100))issues.push('Liniile produselor nu coincid cu totalul bonului. Corectează-le sau elimină lista incompletă.');}
 }
 if([d.net,d.vat,d.total].every(numeric)&&Math.abs(Math.round(d.total*100)-Math.round(d.net*100)-Math.round(d.vat*100))>2)issues.push('Baza, TVA și totalul nu se reconciliază.');
 return issues;
}
export function validateZ(d){
 const issues=[];if(!String(d.number??'').trim()||!validDueDate(d.date))issues.push('Număr raport Z și dată validă obligatorii.');
 if(d.zWarning==='multiple'||d.zWarning==='x')issues.push('Verificați dacă documentul este un singur raport Z fiscal; solicitați corectură dacă nu este.');
 if(d.currency!=='RON')issues.push('Raportul necesită verificare în RON.');
 const nonneg=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1e9;
 if(d.zMode==='taxi'){
  if(!nonneg(d.total))issues.push('Confirmați totalul încasat.');
  for(const x of [d.net,d.vat,d.cash,d.card,d.other,d.km,d.passengerKm,d.trips])if(x!=null&&!nonneg(x))issues.push('Câmp numeric invalid.');
  if(d.km!=null&&d.passengerKm!=null&&d.passengerKm>d.km)issues.push('Km cu călători depășesc km totali.');
  if(d.trips!=null&&!Number.isInteger(d.trips))issues.push('Numărul curselor trebuie să fie întreg.');
  if(d.net!=null&&d.vat!=null&&nonneg(d.total)&&Math.abs(d.total-d.net-d.vat)>.02)issues.push('Baza și TVA nu se reconciliază.');
  if([d.cash,d.card,d.other].every(nonneg)&&nonneg(d.total)&&Math.abs(d.total-d.cash-d.card-d.other)>.02)issues.push('Mijloacele de plată nu se reconciliază.');
 }else if(![d.total,d.cash,d.card,d.other,d.net,d.vat].every(nonneg))issues.push('Confirmați manual total, bază, TVA, numerar, card și alte încasări (zero dacă este confirmat).');
 else if(Math.abs(d.total-d.cash-d.card-d.other)>.02||Math.abs(d.total-d.net-d.vat)>.02)issues.push('Totalul raportului nu se reconciliază.');
 if(d.device&&!zIdentity(d))issues.push('Verificați seria fiscală și numărul numeric Z.');
 return issues;
}
export const duplicateKey=d=>d.kind==='z'?zIdentity(d):[cui(d.seller?.cui),d.number?.trim().toUpperCase(),d.date].every(Boolean)?[cui(d.seller.cui),d.number.trim().toUpperCase(),d.date].join('|'):null;
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const tag=(t,v)=>'<'+t+'>'+esc(v)+'</'+t+'>';
const date=x=>x?.split('-').reverse().join('.')??'';
const f=n=>Number(n).toFixed(2);
export function sagaXML(docs,client){
 if(!docs.length)throw Error('Nu există facturi aprobate.');
 const parts=docs.map(({id,data:d})=>{const problems=validateInvoice(d,client);if(problems.length)throw Error(problems.join(' '));
 const p=(prefix,obj)=>tag(prefix+'Nume',obj.name)+tag(prefix+'CIF',obj.cui)+tag(prefix+'Adresa',obj.address)+tag(prefix+'Localitate',obj.city)+tag(prefix+'Judet',obj.county)+tag(prefix+'Tara',obj.country||'RO');
 const head=p('Furnizor',d.seller)+p('Client',d.buyer)+tag('FacturaNumar',d.number)+tag('FacturaData',date(d.date))+tag('FacturaScadenta',date(d.due))+tag('FacturaMoneda',d.currency)+tag('FacturaTaxareInversa',d.reverse==='yes'?'Da':'Nu')+tag('FacturaTVAIncasare',d.cashVAT==='yes'?'Da':'Nu')+tag('FacturaIndexSPV',d.anafUploadId||'')+tag('FacturaIndexDescarcareSPV',d.anafDownloadId||'');
 const lines=d.lines.map((l,i)=>'<Linie>'+tag('LinieNrCrt',i+1)+tag('Descriere',l.description)+tag('UM',l.unit||'BUC')+tag('Cantitate',l.quantity)+tag('Pret',l.unitPrice)+tag('Valoare',f(l.net))+tag('ProcTVA',l.vatRate)+tag('TVA',f(l.vat))+tag('Cont',l.account)+(l.deduction?tag('TipDeducere',l.deduction):'')+'</Linie>').join('');
 return '<Factura><Antet>'+head+'</Antet><Detalii><Continut>'+lines+'</Continut></Detalii>'+tag('GUID_factura',id)+'</Factura>';});
 return '<?xml version="1.0" encoding="UTF-8"?>\n<Facturi>'+parts.join('\n')+'</Facturi>';
}

export function zSummaryCSV(docs){
 const safe=v=>{let s=String(v??'');if(/^[=+@-]|^[\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const cols=['Client','CUI','Data','Nr raport Z','Serie fiscală','Tip Z','Curse','Km total','Km cu călători','Baza RON','TVA RON','Total RON','Numerar RON','Card RON','Alte incasari RON','Observatii'];
 const rows=docs.map(x=>[x.client_name,x.client_cui,x.data.date,x.data.number,x.data.device,x.data.zMode,x.data.trips,x.data.km,x.data.passengerKm,x.data.net,x.data.vat,x.data.total,x.data.cash,x.data.card,x.data.other,x.note].map(safe).join(';'));
 return '\ufeff'+cols.map(safe).join(';')+'\r\n'+rows.join('\r\n');
}
