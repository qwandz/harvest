// Asks which validator version was really used; the current one is offered, never assumed.
export function versionPicker(current,label){
 const l=document.createElement('label'),other=document.createElement('input');other.maxLength=40;l.className='field';l.append(label);
 if(!current){other.required=true;l.append(other);return {node:l,value:()=>other.value.trim()}}
 const s=document.createElement('select');s.required=true;s.append(new Option('Alege',''),new Option(current+' · cea actuală',current),new Option('Altă versiune','*'));
 other.placeholder='Versiunea afișată de program';other.setAttribute('aria-label','Altă versiune a programului');other.hidden=true;s.onchange=()=>{other.hidden=s.value!=='*';other.required=!other.hidden};l.append(s);
 const node=document.createElement('div');node.append(l,other);return {node,value:()=>s.value==='*'?other.value.trim():s.value};
}
