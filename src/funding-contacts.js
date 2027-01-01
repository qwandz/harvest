// Who to call, read on each institution's own contact page on 1 January 2027. Offices only, never a named person.
// An office whose page could not be read has just the link: a guessed phone number is worse than none.
import {NETWORK} from './funding-programmes.js';
const C=(name,phone,email,url)=>Object.freeze({name,phone,email,url});
const REGIONAL={
 'nord-vest':C('ADR Nord-Vest','0264 431 550','secretariat@nord-vest.ro','https://regionordvest.ro/contact/'),
 'sud-est':C('ADR Sud-Est','0339 401 018','adrse@adrse.ro','https://regiosudest.ro/contact'),
 'bucuresti-ilfov':C('ADR București-Ilfov, întrebări despre finanțare','021 313 80 99','contact@adrbi.ro','https://regiobucuresti-ilfov.ro/contact'),
 'sud-muntenia':C('ADR Sud-Muntenia','','office@adrmuntenia.ro','https://2021-2027.adrmuntenia.ro/helpdesk')
};
const ANOFM=C('Agenția județeană pentru ocuparea forței de muncă','021 303 98 32','relatiicupublicul@anofm.gov.ro','https://www.anofm.ro/contact/'),FNG=C('FNGCIMM','021 310 18 74','info@fngcimm.ro','https://www.fngcimm.ro/contact');
const OWN={'eu-eurostars':C('UEFISCDI','021 302 38 50','','https://uefiscdi.gov.ro/'),'eu-womentech':C('Women TechEU','','helpdesk@womentecheurope.eu','https://womentecheurope.eu/'),'eu-amaltea':C('AMALTEA','','helpdesk.amaltea@fundingbox.com',''),'eu-nccro':C('NCC-RO','','ncc-ro@ncc.gov.ro','')};
export function contactFor(p){
 if(OWN[p.id])return {...OWN[p.id],url:OWN[p.id].url||p.source.url};if(p.id.startsWith('anofm-'))return {...ANOFM,note:'Numărul este al agenției naționale; te îndrumă spre agenția din județ.'};if(p.id.startsWith('fng-'))return FNG;
 const region=p.region||p.rules?.find(r=>r.region?.length===1)?.region[0]||(p.id.startsWith('nv-')?'nord-vest':p.id.startsWith('se-')?'sud-est':'');if(REGIONAL[region])return REGIONAL[region];
 const n=region&&NETWORK.find(x=>x.region===region);return {name:n?n.name:p.source.label,phone:'',email:'',url:n?n.url:p.source.url,note:'Telefonul și adresa sunt pe pagina oficială.'};
}
/** The whole road from the first call to the answer, in order. */
export function stepsFor(p,document=''){
 const list=x=>x.map(i=>i[1]),c=contactFor(p);
 return [
  {title:c.phone?'Sună și confirmă':'Întreabă și confirmă',text:'Întreabă dacă mai sunt bani, dacă firma se încadrează și dacă ghidul s-a schimbat.',contact:c},
  {title:'Strânge actele de la firmă',items:list(p.firm)},
  {title:'Pregătește actele tale',items:list(p.cabinet)},
  ...(document?[{title:'Scrie documentul: '+document,text:'Răspunzi la câteva întrebări, iar Harvest AI scrie ciorna.'}]:[]),
  {title:'Verifică condițiile',items:p.confirm},
  {title:'Depune cererea',text:p.where+'. '+p.how,items:['Termen: '+p.limit],link:p.source},
  {title:'După depunere',text:p.after||'Scrie în Harvest numărul de înregistrare și răspunde la timp dacă instituția cere clarificări.'}
 ].filter(s=>s.text||s.items?.length);
}
