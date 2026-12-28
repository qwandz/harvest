import {WORKSPACE_PRESETS,PRESET_IDS,normalizePreset} from './workspace-presets.js';
import {WORKSPACE_SECTIONS,routeAction} from './workspace-navigation.js';
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const icons={accountant:'receipt',law:'shield',business:'bank'};
const tones={accountant:'sage',law:'lavender',business:'gold'};
const shortExamples={accountant:'Documente · luna de lucru · declarații',law:'Clienți · arhivă · sarcini · timp',business:'Facturi · bancă · stocuri · bugete'};
export function presetChooserHTML(ic,selected='accountant',legend='Alege cum vrei să lucrezi'){
 selected=normalizePreset(selected);
 return '<fieldset class="preset-chooser"><legend>'+esc(legend)+'</legend><p class="preset-help">Alege șablonul de organizare. Îl poți schimba oricând; toate instrumentele rămân disponibile.</p><div class="preset-choices">'+PRESET_IDS.map(id=>{const p=WORKSPACE_PRESETS[id];return '<label class="preset-option preset-option--'+esc(id)+'"><input type="radio" name="workspace_preset" value="'+esc(id)+'"'+(id===selected?' checked':'')+' required><span class="preset-option-icon dash-tone-'+tones[id]+'">'+ic(icons[id])+'</span><span class="preset-option-copy"><strong>'+esc(p.title)+'</strong><small>'+esc(shortExamples[id])+'</small><span>'+esc(p.description)+'</span></span></label>'}).join('')+'</div></fieldset>';
}
export function presetSettingsHTML(ic,preset){
 return '<form id="workspace-preset-form" class="section"><p class="notice">Modifici doar organizarea panoului și scurtăturile acestui spațiu. Clienții, documentele, datele contabile, permisiunile și accesul colaboratorilor rămân neschimbate.</p>'+presetChooserHTML(ic,preset,'Șablonul cabinetului')+'<label class="preset-confirm"><input type="checkbox" name="confirm" required>Confirm schimbarea organizării. Pot reveni oricând.</label><p class="error" data-form-error role="alert"></p><button class="btn" type="submit">Salvează șablonul</button></form>';
}
const btn=(action,label,ic,icon='arrow')=>'<button type="button" class="btn secondary" data-act="'+esc(action)+'">'+ic(icon)+esc(label)+'</button>';
export function presetHomeHTML(ic,id){
 const p=WORKSPACE_PRESETS[normalizePreset(id)];
 return '<section class="preset-focus"><header><div><span class="eyebrow">ȘABLON · '+esc(p.title)+'</span><h2>'+esc(p.homeTitle)+'</h2><p>'+esc(p.description)+'</p></div>'+btn('workspace-preset-settings','Schimbă șablonul',ic,'settings')+'</header><div class="preset-shortcuts">'+p.recommended.map((r,i)=>'<button class="preset-shortcut" type="button" data-act="'+esc(r.action||routeAction(r.route))+'"><span class="workspace-tile-icon dash-tone-'+tones[p.id]+'">'+ic(r.icon||'doc')+'</span><strong>'+esc(r.label)+'</strong><span>'+esc(r.description)+'</span><small>Deschide '+ic('arrow')+'</small></button>').join('')+'</div><p class="preset-help">'+(id==='law'?'Instrumente generale de organizare privată. Nu este un sistem de dosare judiciare, termene legale sau consultanță juridică. Nu încărca informații privilegiate în pilot.':'Instrumente interne de lucru; nu reprezintă contabilitate statutară, declarații sau plăți executate.')+'</p></section>';
}
// The accountant's overview is a home route, not a canonical leaf; include
// a dedicated catalog entry so alternative presets do not conceal it.
const completeGroups=WORKSPACE_SECTIONS.map(g=>g.id==='space-documents'?{...g,items:[['accountant-control','home','Centrul de control contabil','Priorități și termene salvate, pe firme și lună; fără verdict fiscal.'],...g.items]}:g);
export const allToolsCount=completeGroups.reduce((n,g)=>n+g.items.length,0);
export const normalizeToolQuery=value=>String(value??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('ro-RO').trim();
export function filterTools(query){
 const q=normalizeToolQuery(query);
 return completeGroups.map(g=>({...g,items:g.items.filter(i=>normalizeToolQuery([g.title,...i.slice(2)].join(' ')).includes(q))})).filter(g=>g.items.length);
}
export function allToolsHTML(ic){
 return '<section class="all-tools"><header class="hero"><div><span class="eyebrow">CATALOG COMPLET</span><h1>Toate instrumentele</h1><p class="muted">Caută un instrument sau deschide doar categoria de care ai nevoie. Toate instrumentele existente sunt disponibile.</p></div>'+btn('nav:home','Panou principal',ic,'home')+'</header><div class="preset-search field"><label for="all-tools-search">Caută un instrument</label><input id="all-tools-search" type="search" placeholder="ex. declarații, stocuri, arhivă…" autocomplete="off"><p id="all-tools-results" class="mini" aria-live="polite"></p></div><div id="all-tools-groups"></div></section>';
}
export function mountAllTools(root,ic){
 const input=root?.querySelector('#all-tools-search'),out=root?.querySelector('#all-tools-groups'),result=root?.querySelector('#all-tools-results');
 if(!input||!out||!result)return;
 const display=()=>{const groups=filterTools(input.value),n=groups.reduce((s,g)=>s+g.items.length,0);result.textContent=n+' / '+allToolsCount+' opțiuni';out.innerHTML=groups.length?groups.map(g=>'<details class="all-tools-group workflow-inner-disclosure"'+(normalizeToolQuery(input.value)?' open':'')+'><summary><strong>'+esc(g.title)+'</strong> · '+g.items.length+' opțiuni</summary><div class="preset-shortcuts section">'+g.items.map(([route,icon,label,desc])=>'<button class="preset-shortcut" type="button" data-act="'+esc(routeAction(route))+'"><span class="workspace-tile-icon dash-tone-'+g.tone+'">'+ic(icon)+'</span><strong>'+esc(label)+'</strong><span>'+esc(desc)+'</span><small>Deschide '+ic('arrow')+'</small></button>').join('')+'</div></details>').join(''):'<p class="notice">Niciun instrument găsit. Încearcă alt termen.</p>';};
 input.addEventListener('input',display);display();
 return ()=>input.removeEventListener('input',display);
}
