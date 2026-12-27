// Build FTS expressions from literal Unicode word tokens only (never accept raw FTS syntax).
export function archiveMatch(query,workspace){
 const raw=String(query??'').trim();
 if(raw.length>100)throw Error('Caută cel mult 100 de caractere.');
 const tokens=raw.normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu)||[];
 if(raw&&!tokens.length)throw Error('Introdu cuvinte sau numere de căutare.');
 if(tokens.length>8)throw Error('Introdu maximum 8 cuvinte.');
 if(!tokens.length)return '';
 // Include the tenant token inside the index query, then require the exact
 // workspace ID in the authoritative SQL join independently.
 const scope=String(workspace).replaceAll('"','""');
 return 'workspace_id : "'+scope+'" AND {name raw_text data} : ('+tokens.map(t=>'"'+t+'"*').join(' AND ')+')';
}
export const ARCHIVE_PAGE=50;
