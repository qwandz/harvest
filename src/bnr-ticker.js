import {accountingDay,validDueDate} from './workflow.js';
const format=new Intl.NumberFormat('ro-RO',{minimumFractionDigits:4,maximumFractionDigits:4});
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export function bnrTickerContent(data,paused=false,requested=accountingDay()){
 const validDay=validDueDate(requested)&&validDueDate(data?.day)&&data.day<=requested&&typeof data?.day==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(data.day);
 const rates=validDay&&Array.isArray(data.rates)?['EUR','USD','GBP'].map(currency=>data.rates.find(r=>r?.currency===currency&&String(r.multiplier??1)==='1'&&typeof r.value==='string'&&/^\d{1,4}\.\d{4}$/.test(r.value)&&Number(r.value)>0)).filter(Boolean):[];
 if(rates.length!==3)return '<div class="bnr-ticker-empty"><span>'+(!data?'Se preiau cursurile oficiale…':'Cursul BNR este momentan indisponibil.')+'</span></div>';
 const date=data.day.split('-').reverse().join('.');
 const quote=r=>'<span class="bnr-ticker-rate"><span>'+'1 '+esc(r.currency)+'/RON</span><b>'+esc(format.format(Number(r.value)))+'</b><i aria-hidden="true">✦</i></span>';
 const group='<div class="bnr-ticker-group">'+rates.map(quote).join('')+'</div>';
 return '<div class="bnr-ticker-date"><span>'+(data.status==='cached'?'Ultimul curs salvat':data.day<requested?'Ultimul curs publicat':'Publicat')+' · '+esc(date)+'</span><br><span>Cerut · '+esc(requested.split('-').reverse().join('.'))+'</span></div><div class="bnr-ticker-viewport" tabindex="0" aria-label="Cursuri de referință, lei pentru o unitate"><div class="bnr-ticker-track">'+group+group.replace('class="bnr-ticker-group"','class="bnr-ticker-group bnr-ticker-copy" aria-hidden="true"')+'</div></div><button type="button" class="bnr-ticker-pause" data-act="bnr-pause" aria-pressed="'+String(paused)+'" aria-label="'+(paused?'Pornește animația cursurilor':'Oprește animația cursurilor')+'">'+(paused?'<svg aria-hidden="true" viewBox="0 0 16 16" width="13" height="13"><path fill="currentColor" d="M5 2.5 13 8l-8 5.5z"/></svg>':'<svg aria-hidden="true" viewBox="0 0 16 16" width="13" height="13"><rect x="4" y="3" width="2.5" height="10" rx="1" fill="currentColor"/><rect x="9.5" y="3" width="2.5" height="10" rx="1" fill="currentColor"/></svg>')+'</button>';
}
export function bnrTickerHTML(data,paused=false){
 return '<section class="bnr-ticker'+(paused?' is-paused':'')+'" aria-label="Curs valutar BNR"><a class="bnr-ticker-label" href="https://curs.bnr.ro/nbrfxrates.xml" target="_blank" rel="noopener noreferrer" title="Sursă oficială BNR; cursuri de referință, nu conversie automată"><span class="bnr-ticker-dot" aria-hidden="true"></span>BNR <svg aria-hidden="true" viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 12 12 4M6 4h6v6"/></svg></a><div id="bnr-values" class="bnr-ticker-values" aria-live="polite">'+bnrTickerContent(data,paused)+'</div></section>';
}
