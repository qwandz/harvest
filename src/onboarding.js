import {validPeriod} from './workflow.js';
import {documentDataValid} from './document-integrity.js';
export async function handleOnboarding(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/onboarding')return null;
 h.accountant(u);if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,period=q.get('period');h.ok([...q.keys()].every(k=>k==='period'&&q.getAll(k).length===1)&&validPeriod(period),'Alege o lună validă.');
 const valid=documentDataValid('d');
 const row=await h.first(env,`WITH firms AS (SELECT id FROM clients WHERE workspace_id=?),
 docs AS (SELECT d.status,${valid} AS valid FROM documents d JOIN firms c ON c.id=d.client_id WHERE d.workspace_id=?),
 accounts AS (SELECT DISTINCT u.client_id FROM users u JOIN firms c ON c.id=u.client_id WHERE u.workspace_id=? AND u.role='client' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id)),
 pending AS (SELECT DISTINCT i.client_id FROM invitations i JOIN firms c ON c.id=i.client_id WHERE i.workspace_id=? AND i.consumed=0 AND i.expires>?)
 SELECT (SELECT count(*) FROM firms) AS firms,(SELECT count(*) FROM accounts) AS activated_clients,(SELECT count(*) FROM pending) AS pending_clients,
 (SELECT count(*) FROM docs) AS documents,(SELECT count(*) FROM docs WHERE valid=0) AS invalid_documents,
 (SELECT count(*) FROM docs WHERE valid=1 AND status IN ('approved','exported')) AS verified_documents,
 (SELECT count(DISTINCT t.client_id) FROM workflow_tasks t JOIN firms c ON c.id=t.client_id WHERE t.workspace_id=? AND t.period=? AND t.status<>'cancelled') AS planned_clients,
 (SELECT CASE WHEN mfa_encrypted IS NOT NULL THEN 1 ELSE 0 END FROM users WHERE id=? AND workspace_id=?) AS mfa_enabled`,u.workspace_id,u.workspace_id,u.workspace_id,u.workspace_id,h.now(),u.workspace_id,period,u.id,u.workspace_id);
 return h.json({period,...row,mfa_enabled:row.mfa_enabled===1});
}
export function onboardingSteps(r){
 return [
 {id:'security',title:'Protejează contul cabinetului',done:r.mfa_enabled,detail:r.mfa_enabled?'Autentificare în doi pași activă.':'Activează 2FA și păstrează codurile de recuperare în siguranță.',action:'account-security',button:'Securitate cont'},
 {id:'client',title:'Adaugă prima firmă',done:r.firms>0,detail:r.firms+' firme în cabinet. Adaugă manual sau importă un CSV propriu.',action:'nav:clients',button:'Clienți'},
 {id:'access',title:'Activează portalul unui client',done:r.activated_clients>0,detail:r.activated_clients+' firme cu cont activ · '+r.pending_clients+' firme cu invitații valabile. Linkurile se partajează manual; Harvest nu trimite emailuri.',action:r.firms?'nav:clients':'client-add',button:r.firms?'Invită din Clienți':'Adaugă firmă'},
 {id:'upload',title:'Primește sau încarcă primul document',done:r.documents>0,detail:r.documents+' documente în cabinet. '+(r.invalid_documents?r.invalid_documents+' au date indisponibile; originalele rămân păstrate.':'Încarcă numai documente pe care ai dreptul să le gestionezi.'),action:'upload',button:'Adaugă document'},
 {id:'month',title:'Pregătește închiderea lunară',done:r.planned_clients>0,detail:r.planned_clients+' firme cu sarcini neanulate în '+r.period+'. Alege profilul și verifică termenele manual.',action:'nav:work',button:'Închidere lunară'},
 {id:'review',title:'Verifică primul original',done:r.verified_documents>0,detail:r.verified_documents+' documente aprobate sau exportate cu date disponibile. Verificarea este responsabilitatea contabilului.',action:'nav:documents',button:'Documente'}
 ];
}
