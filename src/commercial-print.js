// HTML is produced only from saved private draft values. No scripts or network assets.
const escapeHTML=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>Math.floor(n/100).toString().replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+String(n%100).padStart(2,'0');
const validAmount=n=>Number.isSafeInteger(n)&&n>=0&&n<=9_999_999_999;
const validText=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\u0000-\u001f\u007f]/.test(s);
export function commercialPrintHTML(row){
 const lines=JSON.parse(row.lines);if(!validText(row.title,120)||!validText(row.recipient,180)||typeof row.client_name!=='string'||!row.client_name.trim()||row.client_name.length>500||!Array.isArray(lines)||!lines.length||lines.length>20||lines.some(l=>!l||!validText(l.description,180)||!validAmount(l.net)||!validAmount(l.tax)))throw Error('Date indisponibile.');
 let net=0,tax=0;for(const line of lines){net+=line.net;tax+=line.tax;}
 const e=escapeHTML;
 const rows=lines.map((l,i)=>`<tr><td class="index">${i+1}</td><td class="description">${e(l.description)}</td><td class="amount">${money(l.net)}</td><td class="amount">${money(l.tax)}</td><td class="amount">${money(l.net+l.tax)}</td></tr>`).join('');
 return `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ciornă comercială non-fiscală · Harvest Conta</title>
 <style>
 :root{font-family:system-ui,-apple-system,sans-serif;color:#222a24;background:#eef1eb;line-height:1.45}
 *{box-sizing:border-box}
 body{margin:0}
 .help{max-width:820px;padding:18px 24px;margin:0 auto;color:#39443b;font-size:14px}
 .paper{max-width:820px;margin:0 auto 32px;background:#fff;padding:32px;border:1px solid #d9e1d6;border-radius:14px}
 h1,h2,p{margin:0}
 .banner{color:#25392d;background:#e5eee0;border:2px solid #526e51;border-radius:8px;padding:12px 16px;text-align:center;font-weight:900;letter-spacing:.07em;font-size:18px}
 .banner small{display:block;font-size:12px;letter-spacing:0;font-weight:600}
 .meta{text-align:left;padding:18px 0;overflow-wrap:anywhere}
 .meta h1{font-size:24px;line-height:1.2;margin:5px 0 10px}
 .meta p{font-weight:400;font-size:13px;line-height:1.5}
 .eyebrow{font-size:11px;font-weight:800;letter-spacing:.08em;color:#425a48}
 table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px}
 col.idx{width:7%}col.desc{width:41%}col.sum{width:17.33%}
 th,td{text-align:left;vertical-align:top;padding:9px 5px;border-bottom:1px solid #d8ddd8}
 thead th{font-size:12px;background:#edf1eb}
 thead .title{padding:0;border:0;background:white}
 td.description{overflow-wrap:anywhere;white-space:normal}
 .amount{text-align:right;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
 .index{color:#526053}
 .totals{margin:20px 0 0 auto;max-width:390px;border:1px solid #afbdad;border-radius:8px;padding:12px 16px;break-inside:avoid}
 .totals div{display:flex;justify-content:space-between;gap:8px;padding:6px 0;font-size:14px}
 .totals b{font-variant-numeric:tabular-nums;text-align:right;overflow-wrap:anywhere}
 .totals .gross{border-top:1px solid #a1b09c;font-size:17px;font-weight:800}
 .note{margin-top:16px;font-size:12px;color:#465349;break-inside:avoid}
 .summary{break-inside:avoid;page-break-inside:avoid}
 .summary-mark{font-size:10pt;font-weight:800;color:#111;text-align:center;padding-bottom:5px}
 @media(max-width:540px){.paper{padding:12px;margin:0 6px 16px;border-radius:8px}.help{padding:12px}.meta h1{font-size:20px}table{font-size:11px}thead th{font-size:10px}th,td{padding:7px 3px}.banner{font-size:15px}}
 @page{size:A4 portrait;margin:15mm;@bottom-center{content:"CIORNĂ NON-FISCALĂ · ESTIMARE COMERCIALĂ PRIVATĂ";font-size:9pt;font-weight:800;color:#111}}
 @media print{
 :root{background:#fff;color:#111}
 .help{display:none!important}
 .paper{max-width:none;padding:0;margin:0;border:0;border-radius:0;width:100%}
 .banner{border:2px solid #222;color:#111;background:white;font-size:15pt;padding:7px}
 .meta{padding:8px 0 12px}.meta h1{font-size:17pt}.meta p{font-size:10pt}
 table{font-size:10pt}thead{display:table-header-group}thead th{font-size:9pt;color:#111;background:white}
 tr{break-inside:avoid;page-break-inside:avoid}
 th,td{padding:6px 4px}
 .totals{max-width:65%}
 /* Each table page repeats the header. Summary-only pages have their own marking;
    browser margin-box support adds a footer without overlapping content. */
 }
 @media screen{.summary-mark{display:none}}
 </style></head><body><div class="help"><b>Previzualizare privată.</b> Pentru imprimare sau salvare PDF locală, folosește comanda Imprimare din browser (de exemplu Ctrl+P / ⌘P). Nu este trimis nimic din Harvest.</div>
 <main class="paper"><table aria-label="Poziții estimate în RON"><colgroup><col class="idx"><col class="desc"><col class="sum"><col class="sum"><col class="sum"></colgroup>
 <thead><tr><th colspan="5" class="title"><div class="banner">CIORNĂ NON-FISCALĂ<small>Nu este factură emisă · Fără înregistrare contabilă</small></div>
 <div class="meta"><div class="eyebrow">ESTIMARE COMERCIALĂ PRIVATĂ · HARVEST CONTA</div><h1>${e(row.title)}</h1><p><strong>Firmă selectată:</strong> ${e(row.client_name)}</p><p><strong>Destinatar introdus:</strong> ${e(row.recipient)}</p><p><strong>Stare:</strong> ${row.archived_at?'Arhivată':'Ciornă salvată'} · RON</p></div></th></tr>
 <tr><th scope="col">Nr. crt.</th><th scope="col">Descriere</th><th scope="col" class="amount">Net RON</th><th scope="col" class="amount">Taxă introdusă</th><th scope="col" class="amount">Total RON</th></tr></thead>
 <tbody>${rows}</tbody></table><div class="summary"><section class="totals" aria-label="Totaluri estimate"><p class="summary-mark">CIORNĂ NON-FISCALĂ</p><div><span>Net introdus</span><b>${money(net)} RON</b></div><div><span>Taxă introdusă</span><b>${money(tax)} RON</b></div><div class="gross"><span>Total estimat</span><b>${money(net+tax)} RON</b></div></section>
 <p class="note">CIORNĂ NON-FISCALĂ. Taxa este introdusă manual, fără calcul sau validare fiscală. Acest document este o estimare, nu o factură, nu constituie înregistrare contabilă și nu a fost transmis prin Harvest.</p></div></main></body></html>`;
}
export async function commercialPrint(req,env,u,h,id){
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 if(new URL(req.url).search)throw h.err(400,'Parametri nevalizi.');
 const row=await h.first(env,'SELECT d.title,d.recipient,d.lines,d.archived_at,c.name AS client_name FROM commercial_drafts d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.id=? AND d.workspace_id=?',id,u.workspace_id);
 if(!row)throw h.err(404,'Ciornă inexistentă.');
 let html;try{html=commercialPrintHTML(row)}catch{throw h.err(409,'Datele ciornei sunt indisponibile. Verifică valorile salvate.');}
 return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",'X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow'}});
}
