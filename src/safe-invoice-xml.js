import {XMLValidator} from 'fast-xml-parser';
export const XML_LIMITS=Object.freeze({bytes:5_000_000,depth:48,nodes:20000,tag:8192,text:1_000_000,entities:50000});
const INVOICE_NS='urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',CBC='urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',CAC='urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',SIG='http://www.w3.org/2000/09/xmldsig#';
const basic=new Set('ID IssueDate DueDate InvoiceTypeCode DocumentCurrencyCode RegistrationName Name CompanyID StreetName CityName IdentificationCode CountrySubentity Description InvoicedQuantity PriceAmount LineExtensionAmount Percent TaxAmount TaxExclusiveAmount TaxInclusiveAmount PayableAmount'.split(' '));
const aggregate=new Set('AccountingSupplierParty AccountingCustomerParty Party PartyLegalEntity PartyName PartyTaxScheme PartyIdentification PostalAddress Country InvoiceLine Item ClassifiedTaxCategory Price TaxTotal LegalMonetaryTotal AllowanceCharge'.split(' '));
const repeated=new Set(['InvoiceLine','AllowanceCharge']);
const invalidName=/^(?:__proto__|prototype|constructor)$/i;
const qname=/^[A-Za-z_][A-Za-z0-9_.-]*(?::[A-Za-z_][A-Za-z0-9_.-]*)?$/;
const fail=m=>{throw Error(m||'XML invalid, ambiguu sau nesuportat; verificați originalul manual.')};
function xmlChar(n){return Number.isInteger(n)&&(n===9||n===10||n===13||n>=0x20&&n<=0xd7ff||n>=0xe000&&n<=0xfffd||n>=0x10000&&n<=0x10ffff)}
export function inspectInvoiceXML(xml){
 if(typeof xml!=='string'||xml.length>XML_LIMITS.bytes||new TextEncoder().encode(xml).length>XML_LIMITS.bytes||/<!DOCTYPE|<!ENTITY/i.test(xml)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(xml))fail();
 if(typeof xml.isWellFormed==='function'&&!xml.isWellFormed())fail();
 let i=0,nodes=0,entities=0,root=null,stack=[],declared=false;
 const checkText=s=>{if(s.length>XML_LIMITS.text)fail('Text XML prea mare.');
  for(let p=s.indexOf('&');p!==-1;p=s.indexOf('&',p+1)){
   if(++entities>XML_LIMITS.entities)fail('Prea multe referințe XML.');
   const end=s.indexOf(';',p+1);if(end<0||end-p>16)fail();
   const entity=s.slice(p+1,end);if(['amp','lt','gt','quot','apos'].includes(entity)){p=end;continue;}
   let code;if(/^#[0-9]{1,7}$/.test(entity))code=Number(entity.slice(1));else if(/^#x[0-9a-fA-F]{1,6}$/.test(entity))code=parseInt(entity.slice(2),16);else fail('Entitate XML nesuportată.');
   if(!xmlChar(code))fail();p=end;
  }
 };
 while(i<xml.length){
  const next=xml.indexOf('<',i),end=next<0?xml.length:next,s=xml.slice(i,end);
  if(!stack.length&&s.trim())fail();checkText(s);if(next<0)break;i=next;
  if(xml.startsWith('<!--',i)){const at=xml.indexOf('-->',i+4);if(at<0||at-i>XML_LIMITS.text)fail();i=at+3;continue}
  if(xml.startsWith('<![CDATA[',i)){const at=xml.indexOf(']]>',i+9);if(!stack.length||at<0||at-i>XML_LIMITS.text)fail();i=at+3;continue}
  if(xml.startsWith('<?',i)){
   const at=xml.indexOf('?>',i+2);if(root||declared||at<0||at-i>256||!/^<\?xml\s/.test(xml.slice(i,at)))fail();
   const declaration=xml.slice(i,at),encoding=declaration.match(/\bencoding\s*=\s*(['"])(.*?)\1/i);if(encoding&&!/^utf-8$/i.test(encoding[2]))fail('Doar XML UTF-8 este acceptat.');declared=true;i=at+2;continue
  }
  if(xml.startsWith('<!',i))fail();
  // Scan a tag respecting quoted attributes before XMLValidator or parser.
  let j=i+1,quote='';for(;j<xml.length&&j-i<=XML_LIMITS.tag;j++){const ch=xml[j];if(quote){if(ch===quote)quote='';else if(ch==='<')fail()}else if(ch==='"'||ch==="'")quote=ch;else if(ch==='>')break;else if(ch==='<')fail();}
  if(j>=xml.length||j-i>XML_LIMITS.tag||quote)fail();
  let tag=xml.slice(i+1,j);i=j+1;
  if(tag[0]==='/'){const name=tag.slice(1).trim();if(!stack.length||stack.at(-1).name!==name)fail();stack.pop();continue}
  const closed=tag.endsWith('/');if(closed)tag=tag.slice(0,-1);
  const match=tag.match(/^([^\s]+)([\s\S]*)$/);if(!match||!qname.test(match[1]))fail();
  const name=match[1],local=name.split(':').at(-1);if(invalidName.test(local)||++nodes>XML_LIMITS.nodes||stack.length+1>XML_LIMITS.depth)fail('Structura XML depășește limitele sau este nesuportată.');
  const parent=stack.at(-1),ns=new Map(parent?.ns||[['xml','http://www.w3.org/XML/1998/namespace']]),attrs=new Set(),localAttrs=new Set();let rest=match[2],attrCount=0;
  while(rest.trim()){
   const a=rest.match(/^\s+([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/);if(!a||!qname.test(a[1])||attrs.has(a[1])||++attrCount>64)fail();
   const attr=a[1],value=a[2]??a[3];attrs.add(attr);if(attr!=='xmlns'&&!attr.startsWith('xmlns:')){const k=attr.split(':').at(-1);if(localAttrs.has(k))fail('Atribut XML ambiguu.');localAttrs.add(k)}checkText(value);if(invalidName.test(attr.split(':').at(-1)))fail();
   if(attr==='xmlns'||attr.startsWith('xmlns:')){const prefix=attr==='xmlns'?'':attr.slice(6);if(value.includes('&')||value.length>512||prefix==='xmlns'||prefix==='xml'&&value!=='http://www.w3.org/XML/1998/namespace')fail();ns.set(prefix,value)}
   rest=rest.slice(a[0].length);
  }
  if(ns.size>64)fail('Prea multe spații de nume XML.');
  for(const attr of attrs){if(!attr.startsWith('xmlns:')&&attr.includes(':')&&!ns.get(attr.split(':')[0]))fail('Prefix XML nedeclarat.')}
  const prefix=name.includes(':')?name.split(':')[0]:'',namespace=ns.get(prefix)||'';if(prefix&&!namespace)fail('Prefix XML nedeclarat.');
  if(!parent){if(root)fail('Document XML cu mai multe rădăcini.');root={local,namespace};if(local==='Invoice'&&namespace!==INVOICE_NS)fail('Spațiu de nume UBL Invoice invalid.')}
  else if(root.local==='Invoice'){
   if(basic.has(parent.name.split(':').at(-1)))fail('Câmp UBL scalar cu structură imbricată.');
   if(local==='Invoice')fail('Factură imbricată nesuportată.');
   if(basic.has(local)&&namespace!==CBC||aggregate.has(local)&&namespace!==CAC)fail('Câmp UBL cu spațiu de nume nesuportat.');
   if((basic.has(local)||aggregate.has(local))&&!repeated.has(local)){if(parent.seen.has(local))fail('Câmp UBL repetat sau ambiguu.');parent.seen.add(local);}
  }
  if(!closed)stack.push({name,ns,seen:new Set()});
 }
 if(!root||stack.length||XMLValidator.validate(xml)!==true)fail();
 return {...root,isInvoice:root.local==='Invoice'&&root.namespace===INVOICE_NS,isSignature:root.local==='Signature'&&(root.namespace===SIG||root.namespace==='')};
}
