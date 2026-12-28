// Account disclosure shared across cabinet, client and collaborator views.
// The existing server-authorized account/security and logout actions remain unchanged.
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export const profileInitials=name=>String(name??'').trim().split(/\s+/u).filter(Boolean).slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('ro-RO')||'HC';
const label=role=>({accountant:'Contabil',client:'Client',collaborator:'Colaborator'}[role]??'Cont');
export function profileMenuHTML(user,ic,variant='top',ownerLabel=''){
 const sidebar=variant==='sidebar',name=String(user?.name??'').trim()||'Contul meu',initials=esc(profileInitials(name)),role=esc(user?.role==='accountant'&&ownerLabel?ownerLabel:label(user?.role));
 const trigger=sidebar?'<span class="avatar">'+initials+'</span><span class="profile-sidebar-name"><b>'+esc(name)+'</b><small>'+role+'</small></span><span class="profile-chevron" aria-hidden="true">⌄</span>':initials;
 return '<details class="profile-menu profile-menu--'+(sidebar?'sidebar':'top')+'"><summary class="'+(sidebar?'profile-userbox':'top-avatar avatar')+'" aria-label="Meniul contului">'+trigger+'</summary><div class="profile-panel"><div class="profile-identity"><span class="avatar" aria-hidden="true">'+initials+'</span><div><b>'+esc(name)+'</b><small>'+role+'</small></div></div><div class="profile-actions"><a href="#cabinet">'+ic('home')+' Panou principal</a>'+(user?.role==='accountant'?'<button type="button" data-act="workspace-preset-settings">'+ic('settings')+' Șablonul spațiului</button>':'')+'<button type="button" data-act="account-security">'+ic('shield')+' Securitate cont</button><a href="#prezentare">'+ic('brand')+' Prezentare Harvest</a><button type="button" class="profile-logout" data-act="logout">'+ic('logout')+' Deconectare</button></div></div></details>';
}
