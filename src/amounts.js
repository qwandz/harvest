// One way to write and copy an amount, on every screen.
const group=s=>s.replace(/\B(?=(\d{3})+(?!\d))/g,'.');
/** Whole bani in, Romanian text out: 123456789 → 1.234.567,89 */
export const minorText=n=>Number.isSafeInteger(n)?(n<0?'−':'')+group(String(Math.floor(Math.abs(n)/100)))+','+String(Math.abs(n)%100).padStart(2,'0'):'—';
const AMOUNT=/^[−-]?\s?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?:\s(?:lei|[A-Z]{3}))?$/;
/** The plain number a spreadsheet or SAGA accepts, or null when the text is not only an amount. */
export function plainAmount(text){const t=String(text??'').replace(/[\u00a0\u202f]/g,' ').trim(),m=AMOUNT.exec(t);return m?(/^[−-]/.test(t)?'-':'')+m[1].replaceAll('.','')+','+m[2]:null}
const PLACES='td,strong,b,dd,.hc-amount';
/** Marks amounts as they appear: aligned in tables, copied with one press. */
export function watchAmounts(root,{notify,clipboard=()=>navigator.clipboard}={}){
 let queued=false;
 const mark=()=>{queued=false;for(const el of root.querySelectorAll(PLACES)){if(el.childElementCount)continue;const yes=plainAmount(el.textContent)!==null;if(yes===el.classList.contains('amount'))continue;el.classList.toggle('amount',yes);if(yes&&!el.closest('button,a,label,summary'))el.title='Apasă pentru a copia suma';else if(!yes&&el.title==='Apasă pentru a copia suma')el.removeAttribute('title')}};
 const seen=new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(mark)}});seen.observe(root,{childList:true,subtree:true,characterData:true});mark();
 root.addEventListener('click',async e=>{
  const el=e.target.closest?.('.amount');if(!el||el.closest('button,a,label,summary')||String(getSelection()))return;const v=plainAmount(el.textContent);if(v===null)return;
  try{await clipboard().writeText(v);notify('Sumă copiată: '+v)}catch{notify('Suma nu a putut fi copiată. Selecteaz-o cu mouse-ul.')}
 });
 return ()=>seen.disconnect();
}
