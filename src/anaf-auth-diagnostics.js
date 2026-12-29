// Fixed codes only. No raw ANAF error description, URL, code, secret or token.
const oauthCodes=new Set(['invalid_request','invalid_client','invalid_grant','unauthorized_client','unsupported_grant_type','invalid_scope','access_denied','server_error','temporarily_unavailable','interaction_required','login_required']);
export const safeAnafOAuthError=x=>typeof x==='string'&&oauthCodes.has(x)?x:null;
export const ANAF_AUTH_REASON=Object.freeze({
 state_missing:'ANAF nu a returnat parametrul de securitate (state). Nu putem accepta autorizarea fără acesta. Pornește o nouă încercare din același browser.',
 state_invalid:'Referința de securitate nu corespunde încercării active sau a expirat. Închide celelalte file de autorizare și apasă din nou Conectează-te la ANAF.',
 state_session:'Încercarea nu aparține sesiunii care a inițiat-o. Autentifică-te în Harvest și încearcă din aceeași filă.',
 callback_error:'ANAF a returnat o eroare în etapa de autorizare cu certificatul. Verifică dacă a fost selectat certificatul calificat înrolat în SPV.',
 code_missing:'ANAF nu a returnat codul de autorizare. Verifică dacă s-a finalizat selectarea certificatului și confirmarea.',
 callback_mismatch:'Adresa de revenire nu corespunde profilului salvat. Verifică exact URL-ul de callback în Profil OAuth.',
 config_changed:'Profilul ANAF sau încercarea s-a modificat în timpul autorizării. Reia fluxul cu profilul curent.',
 token_http:'ANAF a refuzat schimbul codului pentru token. Verifică descrierea codului și credențialele profilului.',
 token_network:'Harvest nu a primit răspuns de la serviciul de token ANAF. Reîncearcă atunci când serviciul este disponibil.',
 token_response:'ANAF a returnat un răspuns fără token utilizabil. Nu s-a salvat nicio autorizare.',
 save_failed:'Tokenul a fost primit, dar nu a putut fi salvat în siguranță. Reia autorizarea.',
 bad_callback:'Răspunsul de autorizare a avut parametri repetați sau nevalizi. Reia fluxul.'
});
const providerHelp=Object.freeze({
 invalid_client:'ANAF a respins identificarea aplicației. Verifică Client ID și Client Secret din aceeași înregistrare e-Factura; nu folosi parola SPV.',
 invalid_grant:'Codul de autorizare a fost refuzat: poate fi expirat, deja utilizat sau legat de alt callback. Reia cu o singură filă.',
 unauthorized_client:'Aplicația nu este autorizată pentru această operațiune. Verifică serviciul e-Factura și înregistrarea dezvoltatorului.',
 access_denied:'Accesul a fost refuzat la ANAF. Verifică certificatul calificat și confirmarea solicitată.',
 invalid_request:'ANAF a raportat o cerere OAuth nevalidă; verifică adresa callback și profilul.',
 invalid_scope:'ANAF a refuzat domeniul de acces.',
 interaction_required:'ANAF solicită o interacțiune suplimentară de autentificare.',
 login_required:'ANAF solicită autentificare prin certificatul calificat.',
 temporarily_unavailable:'Serviciul ANAF este temporar indisponibil.',
 server_error:'ANAF a raportat o eroare internă.',
 unsupported_grant_type:'ANAF nu a acceptat tipul cererii de token.'
});
export function describeAnafAttempt(x){
 if(!x||!['started','failed','authorized'].includes(x.stage))return null;
 const when=typeof x.updated_at==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(x.updated_at)?x.updated_at+' UTC':'';
 if(x.stage==='started'&&!x.reason)return {title:'Încercare pornită · așteptăm răspunsul ANAF',message:'Finalizează alegerea certificatului în fila ANAF; dacă revine fără rezultat, reia doar din această pagină.',when,failed:false};
 if(x.stage==='authorized')return {title:'Autorizare salvată',message:'Verifică separat accesul fiecărei firme.',when,failed:false};
 const reason=Object.hasOwn(ANAF_AUTH_REASON,x.reason)?ANAF_AUTH_REASON[x.reason]:'Autorizarea nu s-a putut finaliza. Reia încercarea.';
 const code=safeAnafOAuthError(x.provider_error),http=Number.isInteger(x.http_status)&&x.http_status>=400&&x.http_status<=599?x.http_status:null;
 return {title:'Ultima autorizare nu a reușit'+(http?' · HTTP '+http:'')+(code?' · '+code:''),message:reason+(code&&Object.hasOwn(providerHelp,code)?' '+providerHelp[code]:''),when,failed:true};
}
