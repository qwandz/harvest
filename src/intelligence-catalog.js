// Public source directory and bounded query categories; safe for client and Worker.
export const ANAF_RSS_INDEX='https://static.anaf.ro/static/10/Anaf/Informatii_R/rss_anaf.htm';
export const ANAF_SOURCES=[
 ['noutati','Noutăți ANAF'],['comunicate','Comunicate ANAF'],
 ['legislatie','Legislație ANAF'],['calendar','Calendar fiscal ANAF'],
 ['ghiduri','Ghiduri ANAF']
].map(([id,title])=>({id,title,url:'https://www.anaf.ro/ANAFRSS/?canal='+id}));
export const FISCAL_REFERENCE_SOURCES=[
 {title:'ANAF · fluxuri oficiale',url:ANAF_RSS_INDEX,description:'Lista canalelor publice ANAF.'},
 {title:'Portal legislativ',url:'https://legislatie.just.ro/',description:'Acte normative și forme consolidate.'},
 {title:'Monitorul Oficial',url:'https://monitoruloficial.ro/e-monitor/',description:'Publicații și acte oficiale.'},
 {title:'Formulare ANAF',url:'https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Toateformularele/Toate_Formularele.html',description:'Formulare, instrucțiuni și programe de asistență.'}
];
export const EU_FUNDING_PORTAL='https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/calls-for-proposals';
export const EU_FUNDING_API='https://api.tech.ec.europa.eu/search-api/prod/rest/search';
export const FUNDING_SOURCES=[
 {title:'Oportunități de finanțare UE · România',url:'https://oportunitati-ue.gov.ro/',description:'Portal național de oportunități europene, naționale și regionale. Consultare directă.'},
 {title:'MySMIS2021',url:'https://resurse.mysmis2021.gov.ro/ords/repo_bo/r/mysmis-2021/finantari-programe-2021-2027',description:'Apeluri și programe de finanțare 2021–2027. Consultare directă.'},
 {title:'AFIR · sesiuni de proiecte',url:'https://www.afir.ro/instrumente/sesiuni/sesiuni-primire-proiecte/',description:'Finanțări pentru agricultură și dezvoltare rurală. Consultare directă.'},
 {title:'AFIR · GAL',url:'https://gal.afir.ro/',description:'Oportunități locale de dezvoltare rurală. Consultare directă.'},
 {title:'Minimis · IMM',url:'https://minimis.imm.gov.ro/login',description:'Portal pentru scheme de sprijin și programe IMM. Consultare directă.'},
 {title:'Administrația Fondului pentru Mediu',url:'https://www.afm.ro/',description:'Programe de mediu. Consultare directă.'},
 {title:'Comisia Europeană · Funding & Tenders',url:EU_FUNDING_PORTAL,description:'Apeluri și documentație oficială. Catalogul UE din Harvest utilizează API-ul public al Comisiei.'}
];
export const GRANT_CATEGORIES=[
 ['all','Toate rezultatele','***'],['sme','IMM','SME'],['digital','Digitalizare','digitalisation'],
 ['energy','Energie și mediu','renewable energy'],['industry','Industrie','manufacturing'],
 ['agriculture','Agricultură','rural agriculture'],['transport','Transport','mobility transport'],
 ['research','Cercetare și inovare','innovation']
].map(([id,title,query])=>({id,title,query}));
export const GRANT_PAGE_SIZE=20,GRANT_MAX_PAGE=100;
