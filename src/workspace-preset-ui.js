import {WORKSPACE_PRESETS,PRESET_IDS,normalizePreset} from './workspace-presets.js';
import {routeAction} from './workspace-navigation.js';
import {allToolsCount,filterTools,foldText} from './tool-map.js';
export {allToolsCount,filterTools};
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
export function allToolsHTML(ic){
 return '<section class="all-tools"><header class="hero"><div><h1>Toate instrumentele</h1><p class="muted">Scrie ce vrei să faci sau alege din grupuri.</p></div></header><label class="field tools-search">Caută<input id="all-tools-search" type="search" placeholder="ex. bon, TVA, salarii, stoc" autocomplete="off"></label><p id="all-tools-results" class="mini" aria-live="polite"></p><div id="all-tools-groups"></div></section>';
}
const toolRow=(ic,[route,icon,label,desc])=>'<button class="tool-row" type="button" data-act="'+esc(routeAction(route))+'"><span class="tool-icon">'+ic(icon)+'</span><span><strong>'+esc(label)+'</strong><small>'+esc(desc)+'</small></span></button>';
export function toolGroupsHTML(ic,query=''){
 const groups=filterTools(query);if(!groups.length)return '<p class="notice">Niciun rezultat. Încearcă alt cuvânt.</p>';
 if(foldText(query))return '<div class="tool-rows">'+groups.flatMap(g=>g.items).map(i=>toolRow(ic,i)).join('')+'</div>';
 return groups.map(g=>'<section class="tool-group" aria-labelledby="tools-'+g.id+'"><header><h2 id="tools-'+g.id+'">'+esc(g.title)+'</h2><p>'+esc(g.description)+'</p></header><div class="tool-rows">'+g.often.map(i=>toolRow(ic,i)).join('')+'</div>'+(g.rare.length?'<details class="tool-more"><summary>Mai rar folosite · '+g.rare.length+'</summary><div class="tool-rows">'+g.rare.map(i=>toolRow(ic,i)).join('')+'</div></details>':'')+'</section>').join('');
}
export function mountAllTools(root,ic){
 const input=root?.querySelector('#all-tools-search'),out=root?.querySelector('#all-tools-groups'),result=root?.querySelector('#all-tools-results');
 if(!input||!out||!result)return;
 const display=()=>{const q=foldText(input.value),n=q?filterTools(q).reduce((s,g)=>s+g.items.length,0):0;result.textContent=!q?'':n===1?'Un rezultat':n+' rezultate';out.innerHTML=toolGroupsHTML(ic,input.value)};
 input.addEventListener('input',display);display();
 return ()=>input.removeEventListener('input',display);
}
