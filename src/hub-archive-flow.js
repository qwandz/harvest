// Presentation only. Technical original names remain available in details or original download.
const generic=new Map([['invoice','Factură'],['receipt','Bon fiscal'],['z','Raport Z'],['bank','Extras de cont'],['other','Document']]);
export function uuidFilename(value){
 return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\.[a-z0-9]{1,12})?$/i.test(String(value??'').trim());
}
export function friendlyDocumentLabel(doc){
 const number=String(doc?.data?.number??'').trim(),name=String(doc?.name??'').trim(),kind=generic.get(doc?.kind)||'Document';
 return number&&!uuidFilename(number)?kind+' '+number:name&&!uuidFilename(name)?name:kind+' fără număr';
}
export function archiveFilterDetailsOpen(filters={}){
 return Boolean(filters.kind||filters.status||filters.period||(filters.period_scope&&filters.period_scope!=='intake'));
}
export function hubFirmContext(clients=[],role,client){
 // A cabinet inbox never silently chooses the first company.
 return clients.find(c=>c.id===client)||null;
}
