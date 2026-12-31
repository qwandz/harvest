// Compares one batch with a journal taken out of SAGA. Pure functions: the screen previews, the server decides.
export const COMPARE_ROWS=3000;
export const COLUMNS=Object.freeze([['number','Număr factură',true],['total','Total',true],['cui','CUI partener',false],['net','Bază',false],['vat','TVA',false],['account','Cont',false]]);
const fold=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
/** Cells copied from Excel (tabs) or a CSV file (semicolon or comma, with quotes). */
export function parseTable(raw){
 const text=String(raw??'').replace(/^\ufeff/,''),head=text.split(/\r?\n/,1)[0],sep=['\t',';',','].sort((a,b)=>head.split(b).length-head.split(a).length)[0],rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];
  if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=false;else cell+=c}
  else if(c==='"'&&!cell)quoted=true;else if(c===sep){row.push(cell.trim());cell=''}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell='';if(rows.length>COMPARE_ROWS+1)throw Error('Jurnalul are peste '+COMPARE_ROWS+' de rânduri. Exportă numai luna lotului.')}
  else cell+=c}
 row.push(cell.trim());if(row.some(Boolean))rows.push(row);if(quoted||rows.length<2)throw Error('Copiază tabelul împreună cu rândul de titluri.');return rows;
}
const HINTS={number:/^(nr|numar|numarul|document|factura|nr\.? ?(doc|fact))/,cui:/(cui|cif|cod fiscal|cod_fiscal)/,net:/(baza|valoare fara|fara tva|^net$)/,vat:/^(tva|val.* tva|suma tva|total tva)/,total:/(total|valoare cu)/,account:/^(cont|ct)/};
export function guessColumns(header){const used=new Set(),out={};for(const k of ['number','cui','net','vat','total','account']){const i=header.findIndex((h,n)=>!used.has(n)&&HINTS[k].test(fold(h)));out[k]=i;if(i>=0)used.add(i)}return out}
/** Romanian or plain decimals, in bani. Null when the cell is not an amount. */
export function cellCents(v){
 let s=String(v??'').replace(/[\s\u00a0\u202f]/g,'').replace('−','-').replace(/(lei|ron)$/i,'');if(!s)return null;
 const comma=s.lastIndexOf(','),dot=s.lastIndexOf('.');
 if(comma>dot)s=s.replaceAll('.','').replace(',','.');else if(dot>comma&&comma>=0)s=s.replaceAll(',','');else if(comma<0&&/^-?\d{1,3}(\.\d{3})+$/.test(s))s=s.replaceAll('.','');
 if(!/^-?\d{1,11}(\.\d{1,4})?$/.test(s))return null;return Math.round(Number(s)*100);
}
const taxId=s=>String(s??'').toUpperCase().replace(/\s/g,'').replace(/^RO/,''),docNo=s=>fold(s).replace(/\s+/g,'').replace(/^0+(?=\d)/,'');
export function batchInvoice(d,clientCui){
 const own=taxId(d.data.seller?.cui)===taxId(clientCui),other=own?d.data.buyer:d.data.seller,accounts={};for(const l of d.data.lines||[])if(l.account)accounts[l.account]=(accounts[l.account]||0)+Math.round(Number(l.net)*100);
 return {id:d.id,number:String(d.data.number||''),cui:taxId(other?.cui),partner:String(other?.name||'').slice(0,120),net:Math.round(Number(d.data.net)*100),vat:Math.round(Number(d.data.vat)*100),total:Math.round(Number(d.data.total)*100),accounts};
}
/** Every difference is named. Rows of other invoices are counted, never treated as errors of this batch. */
export function compareBatch(invoices,rows,columns){
 const body=rows.slice(1),at=(r,k)=>columns[k]>=0?r[columns[k]]??'':'',by=new Map();let unread=0;
 for(const r of body){const n=docNo(at(r,'number'));if(!n){unread++;continue}if(!by.has(n))by.set(n,[]);by.get(n).push(r)}
 const used=new Set(),out=[];
 for(const x of invoices){
  let found=by.get(docNo(x.number))||[];const same=columns.cui>=0?found.filter(r=>taxId(at(r,'cui'))===x.cui):found,issues=[];
  if(!found.length){out.push({id:x.id,number:x.number,partner:x.partner,issues:[{field:'missing',harvest:x.total,saga:null}]});continue}
  if(columns.cui>=0&&!same.length)issues.push({field:'cui',harvest:x.cui,saga:taxId(at(found[0],'cui'))||'—'});else found=same;
  // The same number from two partners cannot be told apart without the partner column.
  if(columns.cui<0&&invoices.filter(y=>docNo(y.number)===docNo(x.number)).length>1)issues.push({field:'ambiguous',harvest:x.cui,saga:null});
  else for(const k of ['net','vat','total'])if(columns[k]>=0){const cells=found.map(r=>cellCents(at(r,k))),sum=cells.some(c=>c===null)?null:cells.reduce((a,c)=>a+c,0);if(sum!==x[k])issues.push({field:k,harvest:x[k],saga:sum})}
  if(columns.account>=0){const seen=new Set(found.map(r=>at(r,'account').trim()).filter(Boolean)),lost=Object.keys(x.accounts).filter(a=>!seen.has(a));if(lost.length)issues.push({field:'account',harvest:lost.join(', '),saga:[...seen].slice(0,6).join(', ')||'—'})}
  for(const r of found)used.add(r);out.push({id:x.id,number:x.number,partner:x.partner,issues});
 }
 const sum=k=>invoices.reduce((n,x)=>n+x[k],0);
 return {invoices:invoices.length,matched:out.filter(x=>!x.issues.length).length,partners:new Set(invoices.map(x=>x.cui)).size,totals:{net:sum('net'),vat:sum('vat'),total:sum('total')},checked:COLUMNS.filter(([k])=>columns[k]>=0).map(([k])=>k),other_rows:body.length-used.size-unread,unread,rows:out};
}
export const validColumns=(c,width)=>!!c&&COLUMNS.every(([k,,must])=>Number.isInteger(c[k])&&c[k]>=-1&&c[k]<width&&(!must||c[k]>=0))&&new Set(COLUMNS.map(([k])=>c[k]).filter(i=>i>=0)).size===COLUMNS.filter(([k])=>c[k]>=0).length;
