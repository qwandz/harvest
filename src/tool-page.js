// One simple shape for every tool: the title, a slim firm picker, then the work.
// The modules keep their own forms and requests; this only tidies what is already on the page.
const FULL=new Set(['home','clients','documents','bank','exports','declaration-queue','hub','assistant','all-tools','document-intake']);
const FILTERS='select,input[type=month],input[name=year],.close-filter input,input[type=date],input[type=search],input[type=hidden]';
const PAGER=/^(înapoi|înainte|anterior|următor|anterioar[ăe]|următoare(a|le)?|precedent[aă]?|prima pagină|pagina (anterioară|următoare)|mai noi|mai vechi)$/i;
/** A picker only reads: a firm select plus, at most, month, date, state or search. */
export function pickerForm(form,ids){
 const controls=[...form.querySelectorAll('input,select,textarea')],firm=controls.find(e=>e.tagName==='SELECT'&&[...e.options].some(o=>ids.has(o.value)));
 if(!firm||controls.some(e=>!e.matches(FILTERS))||form.querySelectorAll('button:not([type=button])').length!==1)return null;
 return firm;
}
export function tidyTool(main,ids){
 if(!main||FULL.has(main.dataset.moduleView))return;
 const forms=[...main.querySelectorAll('form')],first=forms.find(f=>pickerForm(f,ids)),panel=first?.closest('section.panel');
 if(panel&&panel.querySelectorAll('form').length===1){panel.classList.add('tool-scope');panel.classList.toggle('is-open',!!pickerForm(first,ids).value)}
 else if(!first){const own=[...main.querySelectorAll('section.panel')].find(p=>[...p.querySelectorAll('select')].some(e=>[...e.options].some(o=>ids.has(o.value))));
  if(own&&[...own.querySelectorAll('input,select,textarea')].every(e=>e.matches(FILTERS)))own.classList.add('tool-scope')}
 const rows=new Map();
 for(const b of main.querySelectorAll('button'))if(PAGER.test(b.textContent.trim())){const row=b.parentElement;rows.set(row,[...(rows.get(row)||[]),b])}
 for(const list of rows.values()){const idle=list.every(b=>b.disabled);for(const b of list)b.classList.toggle('tool-idle',idle)}
}
/** Choosing the firm or the month with a tap opens it. From the keyboard the button stays the way to open. */
export function mountToolPages(root,{ids}){
 const main=()=>root.querySelector('#workflow-main');let queued=false,tapped=false;
 const run=()=>{queued=false;tidyTool(main(),ids())};
 const queue=()=>{if(!queued){queued=true;queueMicrotask(run)}};
 new MutationObserver(queue).observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled']});
 root.addEventListener('pointerdown',()=>{tapped=true},true);
 root.addEventListener('keydown',()=>{tapped=false},true);
 root.addEventListener('change',e=>{
  const form=e.target.form;if(!tapped||!form||!e.target.matches('select,input[type=month]')||!form.closest('.tool-scope'))return;
  // The module may already react to the change by itself; only then is there nothing left to open.
  setTimeout(()=>{const firm=form.isConnected&&pickerForm(form,ids()),button=form.querySelector('button:not([type=button])');if(firm&&firm.value&&button&&!button.disabled&&form.checkValidity())form.requestSubmit(button)},0);
 });
 queue();
}
