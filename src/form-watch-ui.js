// Shows changed official files next to the forms they affect.
export function watchNotice(status,code=''){
 const rows=(status?.changed||[]).filter(x=>!code||x.code===code);if(!rows.length)return null;
 const box=document.createElement('div'),title=document.createElement('p'),list=document.createElement('ul');box.className='notice warn';box.setAttribute('role','status');
 const codes=[...new Set(rows.map(x=>x.code))];title.textContent='ANAF a modificat fișiere pentru '+codes.join(', ')+'. XML-ul candidat pentru aceste formulare este oprit până la revizuire; celelalte funcționează.';
 for(const x of rows){const li=document.createElement('li'),a=document.createElement('a');a.href=x.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=x.label;li.append(a,' · observat '+String(x.changed_at).slice(0,10));list.append(li)}
 box.append(title,list);return box;
}
export async function mountFormWatch(anchor,api){
 if(!anchor)return;try{const s=await api('/form-status'),n=watchNotice(s);if(!anchor.isConnected)return;if(n)anchor.prepend(n);else{const p=document.createElement('p');p.className='mini';p.textContent=!s.enabled?'Verificarea zilnică a fișierelor ANAF este oprită.':s.checkedAt?'Fișierele ANAF indexate, neschimbate la ultima verificare: '+new Date(s.checkedAt*1000).toLocaleString('ro-RO',{timeZone:'Europe/Bucharest'})+'.':'Fișierele ANAF nu au fost încă verificate automat.';anchor.prepend(p)}}catch{}
}
