// Shared presentation for financial workspaces. No data reads or mutations:
// each caller supplies the actual stage and precise Romanian guidance.
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function financeFlow({steps,stage=0,heading,copy}){
 if(!Array.isArray(steps)||steps.length!==3||!Number.isInteger(stage)||stage<0||stage>2)throw Error('Etapă de lucru invalidă.');
 return '<section class="finance-workflow" aria-label="Pașii de lucru"><ol class="finance-workflow-steps">'+steps.map((label,i)=>'<li class="'+(i===stage?'is-current':i<stage?'is-done':'is-next')+'"'+(i===stage?' aria-current="step"':'')+'><span class="fw-index" aria-hidden="true">'+(i+1)+'</span><span>'+escape(label)+'</span></li>').join('')+'</ol><div class="finance-workflow-next" role="status"><span>Pasul '+(stage+1)+' din 3</span><div><strong>'+escape(heading)+'</strong><p>'+escape(copy)+'</p></div></div></section>';
}
export function financeScope(summary,body){
 return '<details class="finance-scope"><summary>'+escape(summary)+'</summary><p>'+escape(body)+'</p></details>';
}
export function financeEmpty(copy){
 return '<p class="finance-workflow-empty">'+escape(copy)+'</p>';
}
export function financeFold(title,html,{open=false}={}){
 return '<details class="finance-fold"'+(open?' open':'')+'><summary>'+escape(title)+'</summary><div class="finance-fold-content">'+html+'</div></details>';
}
