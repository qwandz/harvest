// Canonical module page identity is derived from existing catalogue. This is a
// presentational layer only; never an authorization/route resolver.
import {WORKSPACE_SECTIONS} from './workspace-navigation.js';
const leaf=new Map(WORKSPACE_SECTIONS.flatMap(section=>section.items.filter(i=>!i[0].startsWith('!')).map(([id,icon,title])=>[id,{id,icon,title,family:section.id,tone:section.tone}])));
leaf.set('accountant-control',{id:'accountant-control',icon:'check',title:'Centrul de control contabil',family:'space-documents',tone:'sage'});
export function moduleDesignFor(route){return leaf.get(route)||null}
export const MODULE_DESIGN_ROUTES=Object.freeze([...leaf.keys()]);
export function moduleMountSlot(id){
 if(typeof id!=='string'||!/^[-a-z0-9]+-screen$/.test(id))throw Error('Ecran modul invalid');
 return '<div id="'+id+'" class="module-mount"><div class="module-pending" role="status"><span aria-hidden="true"></span>Se pregătește ecranul…</div></div>';
}
