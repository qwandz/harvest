// Artifact links observed on ANAF form pages, 2026-12-30. Dates describe
// software publication/update, not the effective date of legislation.
// Bounded windows describe the reviewed index only. Never extrapolate.
const root='https://static.anaf.ro/static/10/Anaf/Declaratii_R/';
function entry(code,from,through,order,softwareDate,files){
 const links=files.map((name,i)=>Object.freeze({label:['PDF','Validator Java','Anexă de validări','Schema XSD'][i],href:root+'AplicatiiDec/'+name}));
 return Object.freeze({code,from,through,order,softwareDate,links:Object.freeze(links),page:root+code.slice(1)+'.html',id:code+'-'+from+'-20261230',withdrawn:false});
}
export const releases=Object.freeze([
 entry("D100","2026-01","2026-12","OPANAF 57/2026","2026-11-27",["D100_710_XML_0126_271126.pdf","D100_14092026.zip","structura_D100-D710_0126_140926.pdf","d100_24022022.xsd"]),
 entry("D300","2025-08","2025-12","OPANAF 2131/2025","2025-09-03",["D300_v11.0.7_16122025.pdf","D300_20250910.zip","structura_D300_v11.0.0_03092025.pdf","d300_v11_23092025.xml"]),
 entry("D300","2026-01","2026-12","OPANAF 174/2026","2026-02-11",["D300_v12.0.2_12022026.pdf","D300Validator_11022026_2.zip","structura_D300_v12.0.0_10022026.pdf","d300_v12_11022026.xml"]),
 entry("D112","2026-01","2026-06","Ordin comun 2066/248/1377/3103","2026-03-30",["D112_XML_2026_0126_250526.pdf","D112_05082026.zip","structura_D112_0126_300326.pdf","d112_06082026.xsd"]),
 entry("D112","2026-07","2026-12","Ordin comun 605/95/928/2314","2026-08-03",["D112_XML_2026_0726_070926.pdf","D112_03112026.zip","structura_D112_0726_070926.pdf","d112_0726_140826.xsd"]),
 entry("D394","2025-08","2026-12","Pachet D394 din august 2025","2025-09-15",["D394_26092025.pdf","D394_17092025.zip","structD394_15092025.pdf"])
]);
export function releaseFor(code,month,catalog=releases){
 if(typeof month!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))return null;
 const matches=catalog.filter(x=>x.code===code&&x.from<=month&&x.through>=month&&!x.withdrawn);
 return matches.length===1?matches[0]:null;
}
export function releaseReview(code,month,version,catalog=releases){
 const current=releaseFor(code,month,catalog);
 if(!version)return 'manual';
 if(!current||version!==current.id)return 'review';
 return 'current';
}
