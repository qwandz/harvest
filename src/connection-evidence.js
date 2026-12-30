// A saved credential, firm check and completed transfer are different evidence.
// Never infer a transfer date from authorization or the last test.
const names={anaf:'ANAF · RO e-Factura',saga:'SAGA WEB',fgo:'FGO · facturi',oblio:'Oblio',smartbill:'SmartBill Facturare',etransport:'ANAF · RO e-Transport',sorted:'Sorted · gestiune'};
const operations={anaf:'Citire e-Factura',saga:'Consultare SAGA WEB',fgo:'Citire facturi, fără balanță',oblio:'Verificarea firmei',smartbill:'Facturare, fără acces Conta',etransport:'Consultare transporturi',sorted:'Asociere depozit'};
const when=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d/.test(value)?value:'dată indisponibilă';
export function connectionOverviewRows({anaf,saga,checks=[],savedConnections=[],clients=[],graphConnected=false,pilot=false}){
 if(pilot)return [];
 const rows=[],firms=new Map(clients.map(c=>[c.id,c]));
 function row(provider,r,blocked=false){
  const c=firms.get(r.client_id);
  const firm=c?c.name+' · CUI '+c.cui:r.client_name||'Firmă de identificat';
  const transport=provider==='etransport',sorted=provider==='sorted';
  const family=['anaf','saga','etransport','sorted'].includes(provider)?provider:'provider-'+provider;
  const expired=r.state==='expired';
  const failed=blocked||['failed','reauthorize','revoked','denied'].includes(r.state);
  const verified=!failed&&!transport&&!sorted&&r.state==='verified';
  const synced=verified&&provider==='anaf'&&when(r.synced_at)!=='dată indisponibilă';
  const tag=expired?'Expirat':failed?'Eroare':synced?'Sincronizat':verified?'Acces verificat':'Configurat';
  const history=synced?'Ultima preluare completă · '+when(r.synced_at).slice(0,16).replace('T',' ')+' UTC':verified?'Ultima verificare reușită · '+when(r.checked_at):'Ultima reușită indisponibilă';
  const extra=sorted&&!r.real_enabled?' · transfer real dezactivat':transport?' · '+(r.environment==='test'?'test':r.environment==='prod'?'producție':'verifică mediul'):'';
  const next=failed||expired?'Verifică autorizarea':sorted?'Verifică asocierea':verified?'Deschide serviciul':'Verifică accesul';
  rows.push({family,clientId:r.client_id,name:names[provider],tag,tone:failed||expired?'failed':verified?'good':'pending',firm,
   detail:operations[provider]+extra+' · '+history+(verified?' · 1 firmă verificată':''),next});
 }
 for(const provider of ['anaf','saga']){
  const state=provider==='anaf'?anaf:saga;
  if(!state?.connected||provider==='anaf'&&state.callbackMatches===false)continue;
  const records=checks.filter(r=>r.provider===provider&&r.client_id);
  const blocked=['failed','revoked','reauthorize','expired'].includes(state.state);
  for(const r of records)row(provider,state.state==='expired'?{...r,state:'expired'}:provider==='saga'&&state.state!=='ready'?{...r,state:'configured'}:r,blocked);
  if(!records.length)rows.push({family:provider,name:names[provider],firm:'Cabinet · nicio firmă verificată',tag:blocked?'Eroare':provider==='saga'?'Cheie salvată':'Configurat',tone:blocked?'failed':'pending',detail:operations[provider]+' · Ultima reușită indisponibilă',next:blocked?'Verifică autorizarea':'Alege firma pentru test'});
 }
 for(const r of savedConnections){
  if(!Object.hasOwn(names,r.provider)||!r.client_id||['anaf','saga'].includes(r.provider))continue;
  row(r.provider,r);
 }
 if(graphConnected)rows.push({family:'mail',name:'Microsoft 365 · email',firm:'Cabinet',tag:'Configurat',tone:'pending',detail:'Citire email · Ultima reușită indisponibilă',next:'Verifică accesul'});
 return rows;
}
