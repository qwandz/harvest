import {handleOriginalsCheck,reportMissingOriginal} from './originals-check.js';
import {handlePersonalData} from './personal-data.js';
import {handleAnafAuto,runAnafAuto,AUTO_DAYS} from './anaf-auto-sync.js';
import {handleNewsTasks} from './news-tasks.js';
import {handleFiscalRules} from './fiscal-rules.js';
import {correctionArea,correctionOf,replacedDocument,linkReplacement} from './document-corrections.js';
import {runPlatformJobs,formStatus} from './platform-jobs.js';
import {runOriginalCopies} from './original-copies.js';
import {handleMfaReset} from './mfa-reset.js';
import {handleAnafLinkOwner,handleAnafLinkPublic,handleAnafLinkCallback} from './anaf-delegation.js';
import {handlePlatform,recordFailure,recordUsage} from './platform-admin.js';
import {handleDocumentKindReview} from './document-kind-review.js';
import {handleDocumentLifecycle} from './document-lifecycle.js';
import {handleAccountantActivity} from './accountant-activity.js';
import {handleCompanyWorkspace} from './company-workspace.js';
import {handleDocumentOcrPreviews} from './document-ocr-previews.js';
import {safeAnafOAuthError} from './anaf-auth-diagnostics.js';
import {handleClientConfidential} from './client-confidential-api.js';
import {handleClientProfiles} from './client-profile-api.js';
import {handleNativeLedger} from './native-ledger-api.js';
import {handleAnafPdf} from './anaf-pdf-api.js';
import {handleAnafFiling} from './anaf-filing-api.js';
import {handleFgoReport,reserveFgoRead} from './fgo-report-api.js';
import {handleAssetCloseWork} from './asset-close-work.js';
import {handleAnnualFinanceWork} from './annual-finance-work.js';
import {handleCloseStudio} from './close-studio.js';
import {handleYearOpening} from './year-opening.js';
import {handleAssetBooks} from './asset-books.js';
import {handleTakeover} from './takeover.js';
import {handleFirmBooks} from './firm-books.js';
import {handleTrade} from './trade.js';
import {handlePfaRegister} from './pfa-register.js';
import {handleDailyTakings} from './daily-takings.js';
import {handleMonthFlow} from './month-flow.js';
import {handleSagaCompare} from './saga-compare-api.js';
import {handleSaftRuns} from './saft-runs.js';
import {handleLawSheets} from './law-sheets.js';
import {handleGrantCalls} from './grant-calls.js';
import {handleMonthPath} from './month-path.js';
import {handleDeclarationDesk} from './declaration-desk.js';
import {handleNotifications} from './notifications.js';
import {handleJournalBulkCorrection} from './journal-bulk-correction.js';
import {handleAnafValidator} from './anaf-validator-api.js';
import {handleAnafTransportRead} from './anaf-transport-read-api.js';
import {handleInstitutionEvidence,sagaReadbackEnabled,viesReadEnabled} from './institution-evidence-api.js';
import {handleMailForward,receiveMailForward} from './mail-forward.js';
import {handleMailGraph} from './mail-graph.js';
import {handleMailInbox} from './mail-inbox.js';
import {handleWorkspacePreset,workspacePresetInput} from './workspace-preset.js';
import {handleControlCentre,controlDocumentPeriod} from './control-centre.js';
import {handleCommercialServicePlans} from './commercial-service-plans.js';
import {handlePracticeFeesRenewals} from './practice-fees-renewals.js';
import {handleSagaReceipts} from './saga-receipts-api.js';
import {preferredName} from './client-portal-flow.js';
import {observeRegistry} from './registry-observation.js';
import {handleTaxVector} from './tax-vector.js';
import {handleInstitutionProfile} from './institution-profile.js';
import {handleEtvaReview} from './etva-review.js';
import {invoiceOrigins} from './invoice-origins.js';
import {accessGuard,accessChanged,saveAccessCheck} from './anaf-access.js';
import {syncInvoices,reportView,windowReview} from './anaf-sync.js';
import {invoicePreview,invoiceQuery,selectionMap} from './invoice-batch.js';
import {documentIndex,reviewCountsSQL} from './document-index.js';
import {receiptCollisionSQL} from './saga-receipt.js';
import {handleExportEvidenceControl} from './export-evidence-control.js';
import {handleFiscalEvidenceWork} from './fiscal-evidence-work.js';
import {handleBankCoverageControls} from './bank-coverage-controls.js';
import {handleBankContinuityReview} from './bank-continuity-review.js';
import {handlePayrollInputs} from './payroll-inputs.js';
import {handlePayrollEvidence} from './payroll-evidence.js';
import {handleTeamResponsibilities} from './team-responsibilities.js';
import {handleTeamCapacity} from './team-capacity.js';
import {handleRecoveryIntegrity} from './recovery-integrity.js';
import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';
import {handleFiscalDossier} from './fiscal-dossier.js';
import {handleSaftSource} from './saft-source.js';
import {handleSaftValidationEvidence} from './saft-validation-evidence.js';
import {handleHistoricalLedger} from './historical-ledger.js';
import {handleHistoricalStaging} from './historical-staging.js';
import {handleDraftLedgerReports} from './draft-ledger-reports.js';
import {handleInvoiceEvidence} from './invoice-evidence.js';
import {handleDeferredSchedules} from './deferred-schedules.js';
import {handleAssetDepreciation} from './asset-depreciation.js';
import {handleAdvanceSettlement} from './advance-settlement.js';
import {handlePracticeWorklog} from './practice-worklog.js';
import {handleDailyReview} from './daily-review.js';
import {handleMonthlyReadiness} from './monthly-readiness.js';
import {handleDeclarationQueue} from './declaration-queue.js';
import {handleDeclarationProfiles} from './declaration-profiles.js';
import {handleGrantReviews} from './grant-reviews.js';
import {handleGrantStudio} from './grant-studio.js';
import {handleGrantMatch} from './grant-match-evidence.js';
import {handleDeclarationRegister} from './declaration-register.js';
import {handleAssetRegister} from './asset-register.js';
import {handleSortedCabinet,handleSortedBridge} from './sorted-bridge.js';
import {handleJournalDrafts} from './journal-drafts.js';
import {handleWorkAccounts} from './work-accounts.js';
import {handleCommercialRecipients} from './commercial-recipients.js';
import {handleCommercialCatalog} from './commercial-catalog.js';
import {handleCostCentres} from './cost-centres.js';
import {handleStockWork} from './stock-work.js';
import {handleStockCounts} from './stock-counts.js';
import {handleStockReplenishment} from './stock-replenishment.js';
import {handleStockRecipes} from './stock-recipes.js';
import {handleProcurementWork} from './procurement-work.js';
import {handleStockEvidenceWork} from './stock-evidence-work.js';
import {handleAssetEvidenceWork} from './asset-evidence-work.js';
import {handleFinancePlans} from './finance-plans.js';
import {handleFinanceReview} from './finance-review-work.js';
import {handlePaymentInstrumentEvidence} from './payment-instrument-evidence.js';
import {handleDocumentSecurityReview} from './document-security-review.js';
import {handleProductionVarianceEvidence} from './production-variance-evidence.js';
import {handleProductContributionEvidence} from './product-contribution-evidence.js';
import {handlePrivateClientDigest} from './private-client-digest.js';
import {handlePayrollVariableEvidence} from './payroll-variable-evidence.js';
import {handleReceivableFollowupCases} from './receivable-followup-cases.js';
import {handleSalesDeliveryMatch} from './sales-delivery-match.js';
import {handleSalesWarehouseEvidence} from './sales-warehouse-evidence.js';
import {handleSupplierGapSuggestions} from './supplier-gap-suggestions.js';
import {handleActivityTariffAnnex} from './activity-tariff-annex.js';
import {handleOwnerTaskTimer} from './owner-task-timer.js';
import {handlePracticeLifecycleEvidence} from './practice-lifecycle-evidence.js';
import {handleCurrentCloseEvidence} from './current-close-evidence.js';
import {handleFiscalAccountEvidence} from './fiscal-account-evidence.js';
import {handleChannelSettlements} from './channel-settlements.js';
import {handleRetailTenderReview} from './retail-tender-review.js';
import {handleCommercialPlansWork} from './commercial-plans-work.js';
import {handleCommercialReviewWork} from './commercial-review-work.js';
import {handlePracticeProjectsWork} from './practice-projects-work.js';
import {handlePracticeReviewWork} from './practice-review-work.js';
import {handleCashbook} from './cashbook.js';
import {handleCommercialContracts} from './commercial-contracts.js';
import {handleCommercialDrafts} from './commercial-drafts.js';
import {handleRequestTriage} from './request-triage.js';
import {handleClientChecklist} from './client-checklist.js';
import {handleZDevices} from './z-devices.js';
import {handleZEvidence} from './z-evidence.js';
import {handleAuditView} from './audit-view.js';
import {REQUEST_LIMITS,readBoundedBytes,readBoundedJSON,readDocumentUpload,requestAllowance} from './request-limits.js';
import {parseBankMT940} from './bank-mt940.js';
import {handleOnboarding} from './onboarding.js';
import {documentData} from './document-integrity.js';
import {handleManagementReport} from './management-report.js';
import {handleDailyAlerts} from './daily-alerts.js';
import {handleReminders} from './reminders.js';
import {allocationConflict} from './bank-allocation.js';
import {handleBankAllocations,readBankAllocations,allocationsByRow} from './bank-allocation-api.js';
import {handlePartnerAging} from './partner-aging-api.js';
import {handleCounterparty} from './counterparty-api.js';
import {handlePaperRequests} from './paper-requests.js';
import {handleBulkWorkflow} from './workflow-bulk-api.js';
import {handleClientImport} from './client-import-api.js';
import {allowedStaffRoute,handleTeam,redeemTeam} from './team.js';
import {handleMfa,loginWithMfa} from './mfa.js';
import {handleAccountSecurity} from './account-security.js';
import {handleInvoiceTracker} from './invoice-tracker.js';
import {handleMonthArchive} from './month-archive.js';
import {handleHubMessages} from './hub-messages.js';
import {handleClientActivity} from './client-activity.js';
import {handleHubDeliverables} from './hub-deliverables.js';
import {validateRequest,mailtoRequest,relayReady,sendIntegrationRelay} from './integration-requests.js';
import {archiveMatch,ARCHIVE_PAGE} from './archive.js';
import {activeConnector,connectorCredentials,readConnector} from './connectors.js';
import {getBnrRates} from './bnr.js';
import {getFiscalNews,getGrantPage,getGrantCatalog,GRANT_CATEGORIES} from './public-intelligence.js';
import {PILOT,isPilot,pilotRestrictedPath,validPlanId} from './plans.js';
import {zSequenceWarnings} from './paperwork.js';
import {parseBankCSV,parseBankCamt,bankTotals,matchBankInvoice,bankReferenceMatch,bankReviewCSV,BANK_BYTES} from './bank.js';
import {ANAF_BASE,ANAF_HELLO,ANAF_AGENT,authorizeUrl,callbackUrl,validCredential,exchangeAnaf,readAnafMessages,checkSagaRead} from './integrations.js';
import {validPeriod,validDueDate,workflowTemplate,accountingDay} from './workflow.js';
import {parseUBL,decodeInvoiceZip,blankDocument,extractText,validateInvoice,validateReceipt,validateZ,duplicateKey,sagaXML,zSummaryCSV,cui} from './documents.js';
import {claimTransfer,finishTransfer,interruptTransfer} from './saga-transfer.js';
import {submitSagaBatch} from './saga.js';
import {lookupCompany,SPV_MAX_DAYS,parseSpvDateTime} from './anaf-registry.js';
const enc=new TextEncoder(), dec=new TextDecoder(), now=()=>Math.floor(Date.now()/1000), uuid=()=>crypto.randomUUID();
const bytesToHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const sha=async x=>bytesToHex(await crypto.subtle.digest('SHA-256',typeof x==='string'?enc.encode(x):x));
const rand=()=>bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
const equal=(a,b)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
const err=(s,m)=>Object.assign(new Error(m),{status:s});
const json=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const ok=(x,m)=>{if(!x)throw err(400,m);return x};
const clean=(s,max=240)=>String(s??'').trim().slice(0,max);
const email=x=>clean(x,254).toLowerCase();
const username=x=>String(x??'').trim().toLowerCase();
const validUsername=x=>/^[a-z0-9_.-]{3,40}$/.test(x);
const usernameError='Numele de utilizator trebuie să aibă 3–40 de caractere: litere fără diacritice, cifre, punct, cratimă sau subliniere.';
const validEmail=x=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
const passwordOk=x=>typeof x==='string'&&x.length>=12&&x.length<=128;
const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args);
const first=(env,s,...args)=>sql(env,s,...args).first();
const all=async(env,s,...args)=>(await sql(env,s,...args).all()).results;
const run=(env,s,...args)=>sql(env,s,...args).run();
const audit=(env,u,action,target,detail='')=>sql(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',uuid(),u.workspace_id,u.id,action,target,detail);
const pwhash=async(p,salt=rand())=>{let k=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveBits']);let v=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},k,256);return salt+':'+bytesToHex(v)};
function cookie(req,token,age=43200){return 'harvest_session='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(new URL(req.url).protocol==='https:'?'; Secure':'')}
async function login(req,env,u,verifiedHash=null,revision=''){const token=rand(),hash=await sha(token);if(verifiedHash)await run(env,'INSERT INTO sessions(hash,user_id,expires) SELECT ?,id,? FROM users WHERE id=? AND password_hash=? AND mfa_revision=? AND mfa_encrypted IS NULL AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=users.id AND active=0)',hash,now()+43200,u.id,verifiedHash,revision);else await run(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',hash,u.id,now()+43200);if(!await first(env,'SELECT hash FROM sessions WHERE hash=? AND user_id=?',hash,u.id))throw err(401,'Autentificare expirată. Încearcă din nou.');return json({user:{id:u.id,name:u.name,username:u.username,email:u.email,role:u.role,client_id:u.client_id} },200,{'Set-Cookie':cookie(req,token)})}
const tokenFrom=req=>req.headers.get('Cookie')?.match(/(?:^|;\s*)harvest_session=([a-f0-9]{64})(?:;|$)/)?.[1];
async function me(req,env){const t=tokenFrom(req);if(!t)return null;return first(env,"SELECT u.id,u.workspace_id,u.client_id,u.email,u.username,u.name,CASE WHEN tm.user_id IS NOT NULL THEN 'collaborator' ELSE u.role END AS role,w.access_mode FROM sessions s JOIN users u ON u.id=s.user_id JOIN workspaces w ON w.id=u.workspace_id LEFT JOIN team_members tm ON tm.user_id=u.id WHERE s.hash=? AND s.expires>? AND (tm.user_id IS NULL OR (tm.workspace_id=u.workspace_id AND tm.active=1)) AND (u.role!='client' OR u.client_id IS NOT NULL OR tm.user_id IS NOT NULL)",await sha(t),now())}
const accountant=u=>{if(u.role!=='accountant')throw err(403,'Doar contabilul are acces.')};
async function checkClient(env,u,id){if(u.role==='client'&&u.client_id!==id)throw err(404,'Client inexistent.');const c=await first(env,'SELECT * FROM clients WHERE workspace_id=? AND id=?',u.workspace_id,id);if(!c)throw err(404,'Client inexistent.');return c}
async function checkDoc(env,u,id){const d=await first(env,'SELECT d.*,c.name AS client_name,c.cui AS client_cui FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.id=?',u.workspace_id,id);if(!d||u.role==='client'&&d.client_id!==u.client_id)throw err(404,'Document inexistent.');return d}
const displayDoc=(d,u)=>{const v={id:d.id,client_id:d.client_id,client_name:d.client_name,kind:d.kind,name:d.name,status:d.status,source:d.source,created_at:d.created_at,intake_period:d.intake_period??null};if(u.role==='accountant')v.note=d.note;if(d.status==='rejected'&&d.client_correction)v.correction_message=d.client_correction;const data=documentData(d.data);if(!data)v.data_issue='invalid_json';if(u.role==='accountant'){v.data=data;v.duplicate_key=d.duplicate_key;v.anaf_id=d.anaf_id;v.raw_text=d.raw_text;}return v};
async function limit(req,env,which,max=requestAllowance(which)){const ip=req.headers.get('CF-Connecting-IP')||'local';const key=await sha(which+'|'+ip);const window=Math.floor(now()/900);const r=await first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window=excluded.window THEN count+1 ELSE 1 END,window=excluded.window RETURNING count',key,window);if(r.count>max)throw err(429,'Prea multe încercări. Reîncercați peste 15 minute.')}
function mimeOf(b){if(b[0]===255&&b[1]===216)return 'image/jpeg';if(b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71)return 'image/png';if(dec.decode(b.slice(0,5))==='%PDF-')return 'application/pdf';if(b[0]===80&&b[1]===75&&b[2]===3&&b[3]===4)return 'application/zip';if(dec.decode(b.slice(0,200)).trim().startsWith('<'))return 'application/xml';if(dec.decode(b.slice(4,8))==='ftyp'&&['heic','heix','hevc','hevx','heim','heis','mif1','msf1'].includes(dec.decode(b.slice(8,12))))return 'image/heic';if(dec.decode(b.slice(0,4))==='RIFF'&&dec.decode(b.slice(8,12))==='WEBP')return 'image/webp';throw err(415,'Folosiți PDF, JPEG, PNG, WebP, HEIC, XML sau arhivă ANAF ZIP.')}
async function reservePilot(env,u,{bytes=0,documents=0,bank=0,exports=0,actions=0}={}){
 if(!isPilot(u))return;
 const r=await first(env,'UPDATE pilot_usage SET bytes_reserved=bytes_reserved+?,document_count=document_count+?,bank_count=bank_count+?,export_count=export_count+?,action_count=action_count+? WHERE workspace_id=? AND bytes_reserved+?<=? AND document_count+?<=? AND bank_count+?<=? AND export_count+?<=? AND action_count+?<=? RETURNING workspace_id',bytes,documents,bank,exports,actions,u.workspace_id,bytes,PILOT.bytes,documents,PILOT.documents,bank,PILOT.bank,exports,PILOT.exports,actions,PILOT.actions);
 if(!r)throw err(429,'Limita contului pilot a fost atinsă. Datele rămân disponibile pentru verificare și descărcare.');
}
async function signupRate(req,env){
 const key=await sha('public-signup|'+(req.headers.get('CF-Connecting-IP')||'local')),day=Math.floor(now()/86400);
 const r=await first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window=excluded.window THEN count+1 ELSE 1 END,window=excluded.window RETURNING count',key,day);
 if(r.count>PILOT.signupPerDay)throw err(429,'Prea multe încercări de înregistrare. Reîncearcă mâine.');
}
async function addDoc(env,u,c,{bytes,name,kind,source='upload',rawText='',anafId=null,anafUploadId=null,intakePeriod=null,mail=null,anafPin=null,anafDirection=null,anafMember=null}){
 const bankCSV=kind==='bank'&&/\.csv$/i.test(name),bankXML=kind==='bank'&&/\.xml$/i.test(name);if(bankCSV||bankXML)ok(bytes.length<=BANK_BYTES,'Extras CSV/XML: maxim 500 KB.');const mime=bankCSV?'text/csv':mimeOf(bytes);if(bankXML)ok(mime==='application/xml','Extras XML invalid.');const hash=await sha(bytes);
 if(mail)ok(mail.provenance.attachment_sha256===hash&&mail.provenance.part_mime===mime&&['application/pdf','image/jpeg','image/png','application/xml'].includes(mime)&&bytes.length<=5_242_880&&validPeriod(intakePeriod)&&(mime!=='application/xml'||kind==='invoice'),'Atașament sau proveniență nevalidă. XML necesită tipul factură.');
 const existing=mail?await first(env,'SELECT id,intake_period FROM documents WHERE workspace_id=? AND client_id=? AND sha256=?',u.workspace_id,c.id,hash):await first(env,'SELECT id,intake_period FROM documents WHERE client_id=? AND (sha256=? OR (? IS NOT NULL AND anaf_id=?))',c.id,hash,anafId,anafId);
 if(existing){if(mail){await currentMailGuard(env,u,c,mail);return {id:existing.id,duplicate:true};}if(intakePeriod&&existing.intake_period&&existing.intake_period!==intakePeriod)throw err(409,'Acest fișier este deja în dosarul '+existing.intake_period+'. Verifică luna.');if(intakePeriod&&!existing.intake_period)throw err(409,'Acest fișier există deja fără o lună aleasă. Cere contabilului să verifice încadrarea din Documente.');return {id:existing.id,duplicate:true};}
 let d=blankDocument(kind,c);
 if(bankCSV||bankXML){d.flags.push('Extras structurat: deschideți în Bancă pentru import și verificare.');}
 else if((mime==='application/xml'||mime==='application/zip')&&(kind!=='other'||mail)){try{d=mime==='application/xml'?parseUBL(new TextDecoder('utf-8',{fatal:true}).decode(bytes)):(anafMember||await decodeInvoiceZip(bytes)).data;kind='invoice';if(cui(d.buyer.cui)!==cui(c.cui)&&cui(d.seller.cui)!==cui(c.cui))throw err(400,'Factura nu aparține acestui client.');}catch(e){if(e.status)throw e;if(mail)throw err(400,'Atașamentul XML nu este o factură UBL locală suportată.');d.flags.push('Fișier XML neinterpretat: '+clean(e.message));}}
 else if(rawText)d=extractText(rawText,kind,c);else if(mime==='application/xml'||mime==='application/zip')d.flags.push('Fișier electronic original, păstrat pentru verificare manuală.');
 if(source==='anaf'&&!intakePeriod&&validDueDate(d.date))intakePeriod=d.date.slice(0,7);d.kind=kind;
 if(anafId){d.anafDownloadId=String(anafId);d.anafUploadId=String(anafUploadId??'');d.anafDirection=anafDirection}
 if(d.lines?.length){const keys=[...new Set(d.lines.map(line=>line.description?.toLowerCase().trim()??''))];const maps=await all(env,'SELECT description,account,deduction FROM mappings WHERE workspace_id=? AND client_id=? AND supplier_cui=? AND description IN (SELECT value FROM json_each(?))',u.workspace_id,c.id,cui(d.seller?.cui),JSON.stringify(keys)),byDescription=new Map(maps.map(m=>[m.description,m]));for(const line of d.lines){const map=byDescription.get(line.description?.toLowerCase().trim()??'');if(map){line.account=map.account;line.deduction=map.deduction??'';}}}
 const id=uuid(),key=u.workspace_id+'/'+c.id+'/'+id,dup=duplicateKey(d);await reservePilot(env,u,{bytes:bytes.length,documents:1});await env.FILES.put(key,bytes,{httpMetadata:{contentType:mime}});await recordUsage(env,u.workspace_id,'stored_bytes',bytes.length);await recordUsage(env,u.workspace_id,'uploads');
 if(mail){
  // A mail attachment is filed only by an explicit owner action. Put bytes first
  // as for normal uploads, then condition the document + provenance + audits on
  // a fresh live owner/client/provider guard. SQL atomically wins or inserts nothing.
  let created;
  try{
   const g=await currentMailGuard(env,u,c,mail);
   const v=mail.provenance;
   await env.DB.batch([
    sql(env,'INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,data,raw_text,duplicate_key,anaf_id,intake_period) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE '+g.sql+' AND NOT EXISTS(SELECT 1 FROM documents WHERE workspace_id=? AND client_id=? AND sha256=?)',id,u.workspace_id,c.id,u.id,'upload',kind,clean(name),mime,key,hash,JSON.stringify(d),'',dup,null,intakePeriod,...g.args,u.workspace_id,c.id,hash),
    sql(env,'INSERT INTO mail_intake_provenance(id,workspace_id,client_id,document_id,source_type,verification,source_sha256,message_sha256,attachment_sha256,source_name_hash,part_index,part_mime,part_encoding,filed_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM documents WHERE id=? AND workspace_id=? AND client_id=? AND sha256=? AND uploader=?)',v.id,u.workspace_id,c.id,id,v.source_type,v.verification,v.source_sha256,v.message_sha256,v.attachment_sha256,v.source_name_hash,v.part_index,v.part_mime,v.part_encoding,u.id,id,u.workspace_id,c.id,hash,u.id),
    sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'upload' WHERE EXISTS(SELECT 1 FROM mail_intake_provenance WHERE id=? AND workspace_id=? AND document_id=?)",uuid(),u.workspace_id,u.id,'document.received',id,v.id,u.workspace_id,id),
    sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,? ,'' WHERE EXISTS(SELECT 1 FROM mail_intake_provenance WHERE id=? AND workspace_id=? AND document_id=?)",uuid(),u.workspace_id,u.id,'mail.filed',v.id,v.id,u.workspace_id,id)
   ]);
  }catch(e){
   // If the D1 transport failed after commit, never delete an original that
   // might already be linked. Only remove the new R2 object when exact D1
   // evidence conclusively shows that neither record was committed.
   let recorded;
   try{recorded=await first(env,'SELECT id FROM documents WHERE id=? AND workspace_id=? AND client_id=?',id,u.workspace_id,c.id)}
   catch{throw err(409,'Rezultat neconfirmat. Verifică Documente și inventarul referințelor înainte de a reîncerca.')}
   if(!recorded){await env.FILES.delete(key);throw e}
   throw err(409,'Rezultat neconfirmat. Verifică Documente înainte de a reîncerca.');
  }
  // A failed post-commit read leaves the original intact; do not delete it.
  created=await first(env,'SELECT id FROM mail_intake_provenance WHERE id=? AND workspace_id=? AND client_id=? AND document_id=?',mail.provenance.id,u.workspace_id,c.id,id);
  if(!created){
   const linked=await first(env,'SELECT id FROM documents WHERE id=? AND workspace_id=? AND client_id=?',id,u.workspace_id,c.id);
   if(linked)throw err(409,'Rezultat neconfirmat. Verifică Documente înainte de a reîncerca.');
   await env.FILES.delete(key);await currentMailGuard(env,u,c,mail);
   const other=await first(env,'SELECT id FROM documents WHERE workspace_id=? AND client_id=? AND sha256=?',u.workspace_id,c.id,hash);
   if(other){await currentMailGuard(env,u,c,mail);return {id:other.id,duplicate:true}}
   throw err(409,'Sesiunea, firma sau conexiunea s-a modificat. Nu s-a clasat atașamentul.');
  }
  await currentMailGuard(env,u,c,mail);return {id,duplicate:false};
 }
 if(source==='anaf'){
  const [guard,...args]=accessGuard(u.workspace_id,c,anafPin);
  const xmlHash=await sha(anafMember.bytes);
  let inserted;
  try{
   [inserted]=await env.DB.batch([
    sql(env,`INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,data,raw_text,duplicate_key,anaf_id,intake_period)
     SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guard}`,id,u.workspace_id,c.id,u.id,source,kind,clean(name),mime,key,hash,JSON.stringify(d),'',dup,anafId,intakePeriod,...args),
    sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'document.received',?,? WHERE changes()=1",uuid(),u.workspace_id,u.id,id,source),
    sql(env,`INSERT INTO anaf_invoice_origins(document_id,workspace_id,client_id,xml_sha256,direction,download_id,upload_id)
     SELECT ?,?,?,?,?,?,? WHERE changes()=1`,id,u.workspace_id,c.id,xmlHash,anafDirection,anafId,String(anafUploadId??''))
   ]);
  }catch(error){
   if(!await first(env,'SELECT id FROM documents WHERE id=? AND workspace_id=?',id,u.workspace_id))await env.FILES.delete(key);
   throw error;
  }
  if(!inserted.meta.changes){await env.FILES.delete(key);throw accessChanged()}
  return {id,duplicate:false};
 }
 try{await env.DB.batch([sql(env,'INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,data,raw_text,duplicate_key,anaf_id,intake_period) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,u.workspace_id,c.id,u.id,source,kind,clean(name),mime,key,hash,JSON.stringify(d),clean(rawText,100000),dup,anafId,intakePeriod),audit(env,u,'document.received',id,source),...(intakePeriod&&u.role==='client'?[sql(env,"UPDATE monthly_packets SET status='draft' WHERE workspace_id=? AND client_id=? AND period=?",u.workspace_id,c.id,intakePeriod)]:[])]);}catch(e){
  // The database may have committed although its answer was lost. Remove the
  // original only when the row is known to be absent; an unreadable database keeps it.
  let recorded;try{recorded=await first(env,'SELECT id FROM documents WHERE id=?',id)}catch{throw err(503,'Salvarea nu a fost confirmată. Verifică Documente înainte de a reîncerca.')}
  if(recorded)return {id,duplicate:false};
  await env.FILES.delete(key);throw e;
 }
 return {id,duplicate:false};
}
// Internal mailbox filing helper only; public upload cannot supply a mail guard
// or provenance. Guards are authored by the standalone inbox/Graph handlers.
async function currentMailGuard(env,u,c,mail){
 const base="EXISTS(SELECT 1 FROM clients cf WHERE cf.id=? AND cf.workspace_id=?)";
 const g=mail.guard?await mail.guard():{sql:mail.guard_sql,args:mail.guard_args};
 if(!g||typeof g.sql!=='string'||!Array.isArray(g.args))throw err(409,'Conexiunea sau sesiunea nu este disponibilă.');
 const scoped={sql:'('+g.sql+') AND '+base,args:[...g.args,c.id,u.workspace_id]};
 if(!await first(env,'SELECT 1 AS ok WHERE '+scoped.sql,...scoped.args))throw err(409,'Sesiunea, firma sau conexiunea s-a modificat.');
 return scoped;
}
async function fileMailDocument(env,u,c,{bytes,name,kind,intakePeriod,sourceProvenance,guard_sql,guard_args,guard}){
 accountant(u);
 ok(c.workspace_id===u.workspace_id||await first(env,'SELECT id FROM clients WHERE id=? AND workspace_id=?',c.id,u.workspace_id),'Firmă indisponibilă.');
 ok(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=5_242_880&&['invoice','receipt','z','bank','other'].includes(kind)&&sourceProvenance&&validPeriod(intakePeriod),'Atașament sau dosar nevalid.');
 const mail={provenance:sourceProvenance,guard_sql,guard_args,guard};
 await currentMailGuard(env,u,c,mail);
 return addDoc(env,u,c,{bytes,name,kind,intakePeriod,mail});
}
const aesKey=async secret=>crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode(secret)),{name:'AES-GCM'},false,['encrypt','decrypt']);
async function crypt(env,action,object){
 ok(env.TOKEN_ENCRYPTION_KEY?.length>=32,'Criptarea cheilor nu este configurată.');const k=await aesKey(env.TOKEN_ENCRYPTION_KEY);
 if(action==='encrypt'){const iv=crypto.getRandomValues(new Uint8Array(12)),c=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,enc.encode(JSON.stringify(object)));return JSON.stringify({iv:Array.from(iv),c:Array.from(new Uint8Array(c))})}
 const x=JSON.parse(object),open=async key=>JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(x.iv)},key,new Uint8Array(x.c))));
 // During a key change the previous key still opens old values; new values always use the current one.
 try{return await open(k)}catch(e){if(env.TOKEN_ENCRYPTION_KEY_PREVIOUS?.length>=32)return open(await aesKey(env.TOKEN_ENCRYPTION_KEY_PREVIOUS));throw e}
}
const encryptionReady=env=>typeof env.TOKEN_ENCRYPTION_KEY==='string'&&env.TOKEN_ENCRYPTION_KEY.length>=32;
async function anafConfig(env,u){
 if(!encryptionReady(env))return null;
 const row=await first(env,'SELECT encrypted,revision FROM anaf_apps WHERE workspace_id=?',u.workspace_id);
 if(row)return {...await crypt(env,'decrypt',row.encrypted),revision:row.revision,source:'panel'};
 if(u.workspace_id==='harvest-owner'&&env.ANAF_CLIENT_ID&&env.ANAF_CLIENT_SECRET&&env.ANAF_REDIRECT_URI)return {clientId:env.ANAF_CLIENT_ID,clientSecret:env.ANAF_CLIENT_SECRET,redirectUri:env.ANAF_REDIRECT_URI,revision:'server',source:'server'};
 return null;
}
function tokenRequest(config,params){return exchangeAnaf(config,params)}
async function saveToken(env,u,t,config,refresh=false,attempt=null,pin=null){
 const encrypted=await crypt(env,'encrypt',t);
 const guard=attempt?" AND EXISTS(SELECT 1 FROM anaf_auth_attempts a JOIN sessions s ON s.hash=a.session_hash AND s.user_id=a.user_id WHERE a.workspace_id=? AND a.user_id=? AND a.state_hash=? AND a.session_hash=? AND a.app_revision=? AND a.stage='started' AND s.expires>?)":"";
 const saved=refresh?await first(env,"UPDATE anaf_connections SET encrypted=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND app_revision=? AND encrypted=? AND COALESCE((SELECT revision FROM anaf_apps WHERE workspace_id=?),'server')=? RETURNING workspace_id",encrypted,u.workspace_id,config.revision,pin.encrypted,u.workspace_id,config.revision):await first(env,"INSERT INTO anaf_connections(workspace_id,encrypted,app_revision) SELECT ?,?,? WHERE COALESCE((SELECT revision FROM anaf_apps WHERE workspace_id=?),'server')=?"+guard+" ON CONFLICT(workspace_id) DO UPDATE SET encrypted=excluded.encrypted,app_revision=excluded.app_revision,updated_at=CURRENT_TIMESTAMP RETURNING workspace_id",u.workspace_id,encrypted,config.revision,u.workspace_id,config.revision,...(attempt?[u.workspace_id,u.id,attempt.stateHash,attempt.sessionHash,config.revision,now()]:[]));
 if(!saved)throw accessChanged();
 if(refresh)pin.encrypted=encrypted;
}
async function getToken(env,u,config,pin){if(!config)throw err(409,'Înregistrarea ANAF OAuth nu este configurată.');const c=await first(env,'SELECT encrypted FROM anaf_connections WHERE workspace_id=? AND app_revision=?',u.workspace_id,config.revision);if(!c||pin.revision!==config.revision||pin.encrypted&&pin.encrypted!==c.encrypted)throw accessChanged();
 pin.encrypted=c.encrypted;
 return crypt(env,'decrypt',c.encrypted)
}
async function anafRequest(env,u,endpoint,query,pin){
 const config=await anafConfig(env,u);let t=await getToken(env,u,config,pin);
 const make=()=>fetch(endpoint+'?'+new URLSearchParams(query),{method:'GET',headers:{Authorization:'Bearer '+t.access_token,'User-Agent':ANAF_AGENT},redirect:'error',signal:AbortSignal.timeout(20000)});
 await recordUsage(env,u.workspace_id,'anaf_calls');
 let r=await make();if(r.status===401&&t.refresh_token){await r.body?.cancel().catch(()=>{});const n=await tokenRequest(config,{grant_type:'refresh_token',refresh_token:t.refresh_token});t={...n,refresh_token:n.refresh_token||t.refresh_token};await saveToken(env,u,t,config,true,null,pin);r=await make()}
 if(!r.ok){const code=r.status;await r.body?.cancel().catch(()=>{});throw Object.assign(err(502,'ANAF a răspuns cu HTTP '+code+'. Verifică drepturile certificatului și conexiunea.'),{httpStatus:code});}
 return r;
}
const anafFetch=(env,u,path,query,pin)=>anafRequest(env,u,ANAF_BASE+path,query,pin);
const checkRow=(env,u,c,provider,state,httpStatus,message)=>sql(env,"INSERT INTO integration_checks(workspace_id,client_id,provider,state,http_status,message) VALUES(?,?,?,?,?,?) ON CONFLICT(workspace_id,client_id,provider) DO UPDATE SET state=excluded.state,http_status=excluded.http_status,message=excluded.message,checked_at=CURRENT_TIMESTAMP",u.workspace_id,c.id,provider,state,httpStatus??null,message);
async function recordCheck(env,u,c,provider,state,httpStatus,message){await env.DB.batch([checkRow(env,u,c,provider,state,httpStatus,message),audit(env,u,provider+'.checked',c.id,state)]);return {state,httpStatus:httpStatus??null,message}}
const checkError=e=>({httpStatus:e.httpStatus??null,message:e.status?e.message:'Nu s-a primit un răspuns valid. Reîncearcă mai târziu.'});
async function registryGate(env){const gate=await first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,window=excluded.window WHERE login_attempts.window<=excluded.window-1000 RETURNING count','anaf-registry-global',Date.now());if(!gate)throw err(429,'Așteptați o secundă înainte de o nouă căutare ANAF.')}
// One confirmed batch of approved invoices for one firm. `versions` pins what the accountant saw.
async function createExport(env,u,c,period,end,versions){
  const docs=await all(env,...invoiceQuery(u.workspace_id,c.id,period,[...versions.keys()],0,end));
  const preview=await invoicePreview(docs,c,[period,end],{sha,validateInvoice,cui});
  if(docs.length!==versions.size||preview.some(x=>x.version!==versions.get(x.id)||x.issue))throw err(409,'Facturile s-au modificat sau au blocaje. Reîncarcă lotul și verifică selecția.');
  const sourceConflict="EXISTS(SELECT 1 FROM journal_drafts_source_view j JOIN json_each(?) e ON j.source_document_id=e.value OR j.legacy_source_document_id=e.value WHERE j.workspace_id=? AND j.client_id=? AND j.archived_at IS NULL)";if(await first(env,'SELECT 1 AS conflict WHERE '+sourceConflict,JSON.stringify(docs.map(d=>d.id)),u.workspace_id,c.id))throw err(409,'O factură are o ciornă contabilă activă. Arhivează ciorna înainte de exportul separat în SAGA.');const xml=sagaXML(docs.map(x=>({...x,data:documentData(x.data)})),c),id=uuid(),key=u.workspace_id+'/exports/'+id;await reservePilot(env,u,{bytes:enc.encode(xml).length,exports:1});await env.FILES.put(key,xml,{httpMetadata:{contentType:'application/xml'}});
 const ids=docs.map(d=>d.id),idsJson=JSON.stringify(ids),expectedJson=JSON.stringify(docs.map(d=>({id:d.id,data:d.data,updated:d.updated_at,intake:d.intake_period})));
 const statements=[sql(env,"INSERT INTO exports(id,workspace_id,client_id,user_id,document_ids,object_key) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM documents d JOIN json_each(?) e ON d.id=json_extract(e.value,'$.id') AND d.data=json_extract(e.value,'$.data') AND d.updated_at=json_extract(e.value,'$.updated') AND d.intake_period IS json_extract(e.value,'$.intake') WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status='approved' AND NOT "+receiptCollisionSQL('d',{exportedReceiptsOnly:true})+")=? AND NOT "+sourceConflict,id,u.workspace_id,c.id,u.id,idsJson,key,expectedJson,u.workspace_id,c.id,docs.length,idsJson,u.workspace_id,c.id),sql(env,"UPDATE documents SET status='exported' WHERE id IN (SELECT value FROM json_each(?)) AND status='approved' AND EXISTS(SELECT 1 FROM exports WHERE id=?)",idsJson,id),sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM exports WHERE id=?)",uuid(),u.workspace_id,u.id,'export.created',id,JSON.stringify({start:period,end,months:docs.reduce((counts,d)=>{counts[d.work_period]=(counts[d.work_period]||0)+1;return counts},{})}),id)];let result;try{result=await env.DB.batch(statements)}catch(e){try{if(!await first(env,'SELECT id FROM exports WHERE workspace_id=? AND id=?',u.workspace_id,id))await env.FILES.delete(key)}catch{}if(/journal_source_export_conflict|constraint failed/i.test(String(e.message)))throw err(409,'Facturile au o legătură contabilă sau s-au modificat. Verifică și arhivează ciorna înainte de export.');throw e;}if(!result[0].meta.changes){await env.FILES.delete(key);throw err(409,'Documentele sau ciornele s-au modificat. Reîmprospătați și încercați din nou.')}return {id,count:docs.length};
}
// One guarded import, used by the button and by the optional nightly run.
async function importInvoices(env,u,c,days,cfg,retry){
  const scope=[u.workspace_id,c.id,days];
  const prior=await first(env,'SELECT report FROM anaf_sync_reports WHERE workspace_id=? AND client_id=? AND days=? AND revision=?',...scope,cfg.revision);
  const previous=prior?JSON.parse(prior.report):{};
  const pin={revision:cfg.revision};
  const check={db:env.DB,stmt:(...args)=>sql(env,...args),workspace:u.workspace_id,user:u.id,event:uuid(),client:c,pin};
  let report;
  try{
  const list=await anafFetch(env,u,'listaMesajeFactura',{zile:String(days),cif:c.cui},pin);
  const messages=await readAnafMessages(list);
  const known=await all(env,'SELECT anaf_id FROM documents WHERE workspace_id=? AND client_id=? AND anaf_id IN (SELECT value FROM json_each(?))',u.workspace_id,c.id,JSON.stringify(messages.map(x=>String(x?.id??x?.id_descarcare??''))));
  report=await syncInvoices({messages,existing:new Set(known.map(x=>String(x.anaf_id))),previous,retry,download:async(id,x,direction)=>{
   const a=await anafFetch(env,u,'descarcare',{id},pin);const bytes=await readBoundedBytes(a,REQUEST_LIMITS.file,err);if(mimeOf(bytes)!=='application/zip')throw Error('Format');const member=await decodeInvoiceZip(bytes,true),invoice=member.data;if(cui(direction==='received'?invoice.buyer.cui:invoice.seller.cui)!==cui(c.cui))throw Error('CUI');const result=await addDoc(env,u,c,{bytes,name:'ANAF-'+id+'.zip',kind:'invoice',source:'anaf',anafId:id,anafUploadId:x.id_solicitare,anafPin:pin,anafDirection:direction,anafMember:member});return result;
  }});
  }catch(e){
   if(pin.encrypted&&!e.accessChanged)await saveAccessCheck(check,'failed',e.httpStatus,'Citirea e-Factura nu a fost confirmată. Verifică accesul pentru CUI '+c.cui+'.');
   throw e;
  }
  report.checked=new Date().toISOString();
  report.cui=c.cui;report.days=days;
  report.gap=previous.gap||windowReview(previous,days,report.checked);
  const [guard,...args]=accessGuard(u.workspace_id,c,pin);
  report.lastComplete=report.complete?report.checked:previous.lastComplete||null;
  const saved=await run(env,`INSERT INTO anaf_sync_reports(workspace_id,client_id,days,revision,report)
    SELECT ?,?,?,?,? WHERE ${guard}
    ON CONFLICT(workspace_id,client_id,days) DO UPDATE SET revision=excluded.revision,report=excluded.report,updated_at=CURRENT_TIMESTAMP
    WHERE anaf_sync_reports.report IS ? OR anaf_sync_reports.revision<>excluded.revision`,
    ...scope,cfg.revision,JSON.stringify(report),...args,prior?.report??null);
  if(!(saved.meta?.changes??saved.changes))throw err(409,'Conexiunea sau raportul s-a schimbat. Reîncarcă înainte de continuare.');
  // A list that was read again proves access after an earlier outage or refusal.
  if(!await first(env,"SELECT 1 ok FROM integration_checks WHERE workspace_id=? AND client_id=? AND provider='anaf' AND state='verified'",u.workspace_id,c.id))await saveAccessCheck({...check,event:uuid()},'verified',200,'e-Factura · producție · listă citită pentru CUI '+c.cui+'.');
  return reportView(report);
}
async function route(req,env){
 const url=new URL(req.url),p=url.pathname,m=req.method;
 if(!p.startsWith('/api/')){const a=await env.ASSETS.fetch(req);const h=new Headers(a.headers);h.set('X-Content-Type-Options','nosniff');h.set('Referrer-Policy','no-referrer');h.set('X-Frame-Options','DENY');return new Response(a.body,{status:a.status,headers:h})}
 if(p.startsWith('/api/sorted-bridge/v1/'))return handleSortedBridge(req,env,{sha,now,limit,first,all,sql,uuid,err,ok,json});
 if(!['GET','HEAD'].includes(m)){const origin=req.headers.get('Origin');if(origin!==url.origin)throw err(403,'Origine nepermisă.');if(Number(req.headers.get('Content-Length'))>12_000_000)throw err(413,'Fișier prea mare.');}
 if(p==='/api/health')return json({status:'ok'});
 if(p==='/api/integration-relay-key'&&m==='GET')return json({publicKey:env.HARVEST_RELAY_PUBLIC_KEY||null});
 const body=()=>readBoundedJSON(req,err,['/api/setup','/api/register','/api/login','/api/invite/redeem'].includes(p)?REQUEST_LIMITS.auth:p.startsWith('/api/documents/')?REQUEST_LIMITS.documentEdit:REQUEST_LIMITS.json);
 if(p==='/api/setup'&&m==='GET')return json({needsSetup:!(await first(env,'SELECT id FROM workspaces LIMIT 1')),configured:!!env.BOOTSTRAP_SECRET});
 if(p==='/api/setup'&&m==='POST'){await limit(req,env,'setup');const b=await body();if(!env.BOOTSTRAP_SECRET||env.BOOTSTRAP_SECRET.length<24||!equal(String(b.secret??''),env.BOOTSTRAP_SECRET))throw err(403,'Cheie configurare invalidă.');if(await first(env,'SELECT id FROM workspaces LIMIT 1'))throw err(409,'Deja configurat.');ok(validEmail(email(b.email))&&passwordOk(b.password)&&clean(b.name)&&clean(b.workspace),'Nume, cabinet, email și parolă min. 12 caractere.');ok(validUsername(username(b.username)),usernameError);const u={id:uuid(),workspace_id:'harvest-owner',email:email(b.email),username:username(b.username),name:clean(b.name),role:'accountant',client_id:null};const preset=workspacePresetInput(b,{ok});await env.DB.batch([sql(env,'INSERT INTO workspaces(id,name,presentation_preset) VALUES(?,?,?)',u.workspace_id,clean(b.workspace),preset),sql(env,'INSERT INTO users(id,workspace_id,email,username,name,role,password_hash) VALUES(?,?,?,?,?,?,?)',u.id,u.workspace_id,u.email,u.username,u.name,u.role,await pwhash(b.password))]);return login(req,env,u)}
 if(p==='/api/register'&&m==='POST'){
  if(await me(req,env))throw err(409,'Deconectează-te înainte de a crea un cabinet nou.');
  if(!await first(env,"SELECT id FROM workspaces WHERE access_mode!='pilot' LIMIT 1"))throw err(503,'Înregistrarea nu este disponibilă încă.');
  await signupRate(req,env);const b=await body(),alias=username(b.username),name=clean(b.name,100),workspace=clean(b.workspace,120),preset=workspacePresetInput(b,{ok}),requestedPlan=b.requested_plan===undefined?'free':b.requested_plan;
  ok(validPlanId(requestedPlan),'Alege un plan disponibil.');
  ok(name&&workspace&&validUsername(alias)&&passwordOk(b.password)&&b.password===b.password_confirmation&&b.pilot_ack===true&&!b.website,'Completează numele, cabinetul, utilizatorul, parolele identice și confirmarea condițiilor contului gratuit.');
  if(await first(env,'SELECT id FROM users WHERE username=?',alias))throw err(409,'Numele de utilizator este deja folosit.');
  const id=uuid(),w='pilot-'+uuid(),u={id,workspace_id:w,client_id:null,email:'pilot-'+id+'@example.invalid',username:alias,name,role:'accountant',access_mode:'pilot'};
  const hash=await pwhash(b.password);
  try{await env.DB.batch([
   sql(env,"INSERT INTO workspaces(id,name,access_mode,presentation_preset,requested_plan) SELECT ?,?,'pilot',?,? WHERE (SELECT count(*) FROM workspaces WHERE access_mode='pilot')<?",w,workspace,preset,requestedPlan,PILOT.workspaces),
   sql(env,"INSERT INTO users(id,workspace_id,email,username,name,role,password_hash) SELECT ?,id,?,?,?,'accountant',? FROM workspaces WHERE id=?",id,u.email,alias,name,hash,w),
   sql(env,"INSERT INTO pilot_usage(workspace_id) SELECT id FROM workspaces WHERE id=?",w),
   sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,id,?,'workspace.registered',id,'pilot' FROM workspaces WHERE id=?",uuid(),id,w)
  ]);}catch(e){if(await first(env,'SELECT id FROM users WHERE username=?',alias))throw err(409,'Numele de utilizator este deja folosit.');throw e}
  if(!await first(env,'SELECT id FROM workspaces WHERE id=?',w))throw err(503,'Locurile gratuite sunt momentan ocupate. Reîncearcă mai târziu.');
  return login(req,env,u);
 }
 if(p==='/api/login'&&m==='POST'){await limit(req,env,'login');const b=await body(),identifier=username(b.username??b.email),u=validUsername(identifier)?await first(env,'SELECT * FROM users WHERE username=?',identifier):validEmail(identifier)?await first(env,'SELECT * FROM users WHERE username IS NULL AND email=?',identifier):null;const candidate=await pwhash(String(b.password??'').slice(0,128),u?.password_hash.split(':')[0]??'harvest-dummy-salt');if(!u||!equal(candidate,u.password_hash))throw err(401,'Utilizator sau parolă incorectă.');const marker=await first(env,'SELECT workspace_id,active FROM team_members WHERE user_id=?',u.id);if(marker&&(!marker.active||marker.workspace_id!==u.workspace_id)||!marker&&u.role==='client'&&!u.client_id)throw err(401,'Utilizator sau parolă incorectă.');if(marker)u.role='collaborator';if(u.mfa_encrypted)return loginWithMfa(req,env,u,b.mfa_code,{limit,encryptionReady,crypt,err,sha,sql,first,now,rand,json,cookie});return login(req,env,u,u.password_hash,u.mfa_revision)}
 if(p==='/api/team/redeem'&&m==='POST')return redeemTeam(req,env,{me,limit,ok,err,sha,first,now,username,clean,validUsername,passwordOk,uuid,pwhash,sql,login});
 if(p==='/api/invite/redeem'&&m==='POST'){if(await me(req,env))throw err(409,'Deconectează-te înainte de activarea contului.');await limit(req,env,'invite');const b=await body(),h=await sha(String(b.code??'')),i=await first(env,'SELECT * FROM invitations WHERE hash=? AND expires>? AND consumed=0',h,now());if(!i)throw err(400,'Invitație invalidă sau expirată.');ok(passwordOk(b.password)&&clean(b.name),'Nume și parolă min. 12 caractere.');if(await first(env,'SELECT id FROM users WHERE email=?',i.email))throw err(409,'Contul există deja.');const alias=username(b.username);ok(validUsername(alias),usernameError);if(await first(env,'SELECT id FROM users WHERE username=?',alias))throw err(409,'Numele de utilizator este deja folosit. Alege altul.');const u={id:uuid(),workspace_id:i.workspace_id,client_id:i.client_id,email:i.email,username:alias,name:clean(b.name),role:'client'};await env.DB.batch([sql(env,'INSERT INTO users(id,workspace_id,client_id,email,username,name,role,password_hash) SELECT ?,workspace_id,client_id,email,?,?,?,? FROM invitations WHERE hash=? AND consumed=0 AND expires>?',u.id,u.username,u.name,'client',await pwhash(b.password),h,now()),sql(env,'UPDATE invitations SET consumed=1 WHERE hash=?',h)]);if(!await first(env,'SELECT id FROM users WHERE id=?',u.id))throw err(409,'Invitație deja utilizată.');return login(req,env,u)}
 if(p==='/api/anaf/callback'||p.startsWith('/api/anaf/link/')){
  const linkTools={sha,first,sql,run,json,ok,err,now,limit,rand,uuid,crypt,anafConfig,tokenRequest};
  const linked=p==='/api/anaf/callback'?await handleAnafLinkCallback(req,env,linkTools):await handleAnafLinkPublic(req,env,linkTools);
  if(linked)return linked;
 }
 const u=await me(req,env);
 // A browser returning from ANAF must see an explanation, never a JSON error.
 if(p==='/api/anaf/callback'&&m==='GET'&&(!u||u.role!=='accountant'))return Response.redirect(url.origin+'/#anaf-rezultat=sesiune',303);
 if(!u)throw err(401,'Autentificare necesară.');
 if(u.role==='collaborator'&&!allowedStaffRoute(p,m))throw err(403,'Accesul colaboratorului este limitat la firmele atribuite.');
 if(p==='/api/me')return json({user:u,workspace:await first(env,u.role==='accountant'?"SELECT name,access_mode,presentation_preset AS preset,presentation_revision AS preset_revision,requested_plan,CASE access_mode WHEN 'pilot' THEN 'free' ELSE 'private' END AS active_plan FROM workspaces WHERE id=?":'SELECT name,access_mode FROM workspaces WHERE id=?',u.workspace_id)});
 if(p==='/api/plan-interest'&&m==='POST'){
  accountant(u);if(!isPilot(u))throw err(409,'Cabinetul autorizat păstrează accesul existent.');
  await limit(req,env,'plan-interest-'+u.workspace_id);const b=await body();ok(b&&Object.keys(b).length===2&&b.confirm===true&&validPlanId(b.requested_plan),'Confirmă planul de interes.');
  const sessionHash=await sha(tokenFrom(req));
  const changed=await first(env,"UPDATE workspaces SET requested_plan=? WHERE id=? AND access_mode='pilot' AND EXISTS(SELECT 1 FROM sessions s JOIN users a ON a.id=s.user_id WHERE s.hash=? AND s.expires>? AND a.id=? AND a.workspace_id=workspaces.id AND a.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=a.id)) RETURNING requested_plan",b.requested_plan,u.workspace_id,sessionHash,now(),u.id);
  if(!changed)throw err(409,'Sesiunea sau cabinetul s-au modificat.');
  return json({active_plan:'free',requested_plan:changed.requested_plan,billing_active:false});
 }
 if(p==='/api/logout'&&m==='POST'){await run(env,'DELETE FROM sessions WHERE hash=?',await sha(tokenFrom(req)));return json({ok:true},200,{'Set-Cookie':cookie(req,'',0)})}
 const helpers={sha,tokenFrom,all,first,sql,run,json,ok,err,now,limit,passwordOk,pwhash,equal,rand,uuid,cookie,accountant,checkClient,encryptionReady,crypt,fileMailDocument};
 const mfa=await handleMfa(req,env,u,helpers);if(mfa)return mfa;
 const security=await handleAccountSecurity(req,env,u,helpers);if(security)return security;
 const team=await handleTeam(req,env,u,{...helpers,clean,email,validEmail});if(team)return team;
 if(u.role==='collaborator')throw err(403,'Acces nepermis colaboratorului.');
 const platform=await handlePlatform(req,env,u,{...helpers,audit});if(platform)return platform;
 const originals=await handleOriginalsCheck(req,env,u,{...helpers,audit});if(originals)return originals;
 const reset=await handleMfaReset(req,env,u,{...helpers,audit});if(reset)return reset;
 const personal=await handlePersonalData(req,env,u,{...helpers,audit});if(personal)return personal;
 const workspacePreset=await handleWorkspacePreset(req,env,u,helpers);if(workspacePreset)return workspacePreset;
 if(isPilot(u)){
  if(pilotRestrictedPath(p,m))throw err(403,'Conexiunile reale ANAF, SAGA și Microsoft Graph nu sunt activate în pilot. Folosește doar date de test.');
  if(!['GET','HEAD'].includes(m)&&p!=='/api/paperwork/archive'&&p!=='/api/tasks/bulk-preview'&&p!=='/api/declaration-profiles/preview'&&p!=='/api/sorted-cabinet/revoke'&&!(m==='POST'&&/^\/api\/owner-task-timer\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/stop$/.test(p)))await reservePilot(env,u,{actions:1});
 }
 if(p==='/api/client/preference'){
  if(u.role!=='client'||!u.client_id)throw err(403,'Preferința aparține clientului.');
  if(m==='GET'){
   const row=await first(env,'SELECT preferred_name FROM portal_preferences WHERE user_id=?',u.id);
   return json({name:row?.preferred_name||''});
  }
  if(m!=='POST')throw err(405,'Metodă nepermisă.');
  const b=await body(),name=preferredName(b?.name);
  ok(name!==null&&Object.keys(b).length===1,'Introdu prenumele preferat sau lasă câmpul gol.');
  await run(env,'INSERT INTO portal_preferences(user_id,preferred_name) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET preferred_name=excluded.preferred_name',u.id,name);
  return json({name});
 }
 const fgoReport=await handleFgoReport(req,env,u,helpers);if(fgoReport)return fgoReport;
 const assetCloseWork=await handleAssetCloseWork(req,env,u,helpers);if(assetCloseWork)return assetCloseWork;
 const annualFinanceWork=await handleAnnualFinanceWork(req,env,u,helpers);if(annualFinanceWork)return annualFinanceWork;
 const closeStudio=await handleCloseStudio(req,env,u,helpers);if(closeStudio)return closeStudio;
 const bulkCorrection=await handleJournalBulkCorrection(req,env,u,helpers);if(bulkCorrection)return bulkCorrection;
 const validator=await handleAnafValidator(req,env,u,helpers);if(validator)return validator;
 const transportRead=await handleAnafTransportRead(req,env,u,helpers);if(transportRead)return transportRead;
 const institutionEvidence=await handleInstitutionEvidence(req,env,u,helpers);if(institutionEvidence)return institutionEvidence;
 const controlCentre=await handleControlCentre(req,env,u,helpers);if(controlCentre)return controlCentre;
 const forwardMail=await handleMailForward(req,env,u,helpers);if(forwardMail)return forwardMail;
 const graphMail=await handleMailGraph(req,env,u,helpers);if(graphMail)return graphMail;
 const mailInbox=await handleMailInbox(req,env,u,helpers);if(mailInbox)return mailInbox;
 const commercialServices=await handleCommercialServicePlans(req,env,u,helpers);if(commercialServices)return commercialServices;
 const practiceFees=await handlePracticeFeesRenewals(req,env,u,helpers);if(practiceFees)return practiceFees;
 const exportEvidence=await handleExportEvidenceControl(req,env,u,helpers);if(exportEvidence)return exportEvidence;
 const sagaReceipts=await handleSagaReceipts(req,env,u,{...helpers,reservePilot});if(sagaReceipts)return sagaReceipts;
 const fiscalEvidence=await handleFiscalEvidenceWork(req,env,u,helpers);if(fiscalEvidence)return fiscalEvidence;
 const bankCoverage=await handleBankCoverageControls(req,env,u,helpers);if(bankCoverage)return bankCoverage;
 const bankContinuity=await handleBankContinuityReview(req,env,u,helpers);if(bankContinuity)return bankContinuity;
 const payrollInputs=await handlePayrollInputs(req,env,u,helpers);if(payrollInputs)return payrollInputs;
 const payrollEvidence=await handlePayrollEvidence(req,env,u,helpers);if(payrollEvidence)return payrollEvidence;
 const teamResponsibilities=await handleTeamResponsibilities(req,env,u,helpers);if(teamResponsibilities)return teamResponsibilities;
 const teamCapacity=await handleTeamCapacity(req,env,u,helpers);if(teamCapacity)return teamCapacity;
 const recoveryIntegrity=await handleRecoveryIntegrity(req,env,u,helpers);if(recoveryIntegrity)return recoveryIntegrity;
 const nativeLedger=await handleNativeLedger(req,env,u,helpers);if(nativeLedger)return nativeLedger;
 const anafPdf=await handleAnafPdf(req,env,u,helpers);if(anafPdf)return anafPdf;
 const anafFiling=await handleAnafFiling(req,env,u,helpers);if(anafFiling)return anafFiling;
 const fiscalDossier=await handleFiscalDossier(req,env,u,helpers);if(fiscalDossier)return fiscalDossier;
 const saftSource=await handleSaftSource(req,env,u,helpers);if(saftSource)return saftSource;
 const saftEvidence=await handleSaftValidationEvidence(req,env,u,helpers);if(saftEvidence)return saftEvidence;
 const historicalLedger=await handleHistoricalLedger(req,env,u,helpers);if(historicalLedger)return historicalLedger;
 const historicalStaging=await handleHistoricalStaging(req,env,u,helpers);if(historicalStaging)return historicalStaging;
 const draftLedgerReports=await handleDraftLedgerReports(req,env,u,helpers);if(draftLedgerReports)return draftLedgerReports;
 const invoiceEvidence=await handleInvoiceEvidence(req,env,u,helpers);if(invoiceEvidence)return invoiceEvidence;
 const resultDeferredSchedules=await handleDeferredSchedules(req,env,u,helpers);if(resultDeferredSchedules)return resultDeferredSchedules;
 const resultAssetDepreciation=await handleAssetDepreciation(req,env,u,helpers);if(resultAssetDepreciation)return resultAssetDepreciation;
 const resultAdvanceSettlement=await handleAdvanceSettlement(req,env,u,helpers);if(resultAdvanceSettlement)return resultAdvanceSettlement;
 const practiceWorklog=await handlePracticeWorklog(req,env,u,helpers);if(practiceWorklog)return practiceWorklog;
 const dailyReview=await handleDailyReview(req,env,u,helpers);if(dailyReview)return dailyReview;
 const monthlyReadiness=await handleMonthlyReadiness(req,env,u,helpers);if(monthlyReadiness)return monthlyReadiness;
 const declarationQueue=await handleDeclarationQueue(req,env,u,helpers);if(declarationQueue)return declarationQueue;
 const declarationProfiles=await handleDeclarationProfiles(req,env,u,helpers);if(declarationProfiles)return declarationProfiles;
 const declarationRegister=await handleDeclarationRegister(req,env,u,helpers);if(declarationRegister)return declarationRegister;
 const grantStudio=await handleGrantStudio(req,env,u,helpers);if(grantStudio)return grantStudio;
 const grantMatch=await handleGrantMatch(req,env,u,helpers);if(grantMatch)return grantMatch;
 const grantReviewResult=await handleGrantReviews(req,env,u,helpers);if(grantReviewResult)return grantReviewResult;
 const assetRegister=await handleAssetRegister(req,env,u,helpers);if(assetRegister)return assetRegister;
 const sortedCabinet=await handleSortedCabinet(req,env,u,helpers);if(sortedCabinet)return sortedCabinet;
 const dailyAlerts=await handleDailyAlerts(req,env,u,helpers);if(dailyAlerts)return dailyAlerts;
 const reminders=await handleReminders(req,env,u,helpers);if(reminders)return reminders;
 const onboarding=await handleOnboarding(req,env,u,helpers);if(onboarding)return onboarding;
 const journalDrafts=await handleJournalDrafts(req,env,u,helpers);if(journalDrafts)return journalDrafts;
 const workAccounts=await handleWorkAccounts(req,env,u,helpers);if(workAccounts)return workAccounts;
 const recipients=await handleCommercialRecipients(req,env,u,helpers);if(recipients)return recipients;
 const catalog=await handleCommercialCatalog(req,env,u,helpers);if(catalog)return catalog;
 const costCentres=await handleCostCentres(req,env,u,helpers);if(costCentres)return costCentres;
 const stockWork=await handleStockWork(req,env,u,helpers);if(stockWork)return stockWork;
 const resultStockCounts=await handleStockCounts(req,env,u,helpers);if(resultStockCounts)return resultStockCounts;
 const resultStockReplenishment=await handleStockReplenishment(req,env,u,helpers);if(resultStockReplenishment)return resultStockReplenishment;
 const resultStockRecipes=await handleStockRecipes(req,env,u,helpers);if(resultStockRecipes)return resultStockRecipes;
 const procurement=await handleProcurementWork(req,env,u,helpers);if(procurement)return procurement;
 const stockEvidenceWork=await handleStockEvidenceWork(req,env,u,helpers);if(stockEvidenceWork)return stockEvidenceWork;
 const assetEvidenceWork=await handleAssetEvidenceWork(req,env,u,helpers);if(assetEvidenceWork)return assetEvidenceWork;
 const financePlans=await handleFinancePlans(req,env,u,helpers);if(financePlans)return financePlans;
 const financeReview=await handleFinanceReview(req,env,u,helpers);if(financeReview)return financeReview;
 const instrumentEvidence=await handlePaymentInstrumentEvidence(req,env,u,helpers);if(instrumentEvidence)return instrumentEvidence;
 const documentSecurity=await handleDocumentSecurityReview(req,env,u,helpers);if(documentSecurity)return documentSecurity;
 const productionVariance=await handleProductionVarianceEvidence(req,env,u,helpers);if(productionVariance)return productionVariance;
 const productContribution=await handleProductContributionEvidence(req,env,u,helpers);if(productContribution)return productContribution;
 const clientDigest=await handlePrivateClientDigest(req,env,u,helpers);if(clientDigest)return clientDigest;
 const payrollVariable=await handlePayrollVariableEvidence(req,env,u,helpers);if(payrollVariable)return payrollVariable;
 const receivableFollowup=await handleReceivableFollowupCases(req,env,u,helpers);if(receivableFollowup)return receivableFollowup;
 const salesDelivery=await handleSalesDeliveryMatch(req,env,u,helpers);if(salesDelivery)return salesDelivery;
 const salesWarehouse=await handleSalesWarehouseEvidence(req,env,u,helpers);if(salesWarehouse)return salesWarehouse;
 const supplierGap=await handleSupplierGapSuggestions(req,env,u,helpers);if(supplierGap)return supplierGap;
 const tariffAnnex=await handleActivityTariffAnnex(req,env,u,helpers);if(tariffAnnex)return tariffAnnex;
 const taskTimer=await handleOwnerTaskTimer(req,env,u,helpers);if(taskTimer)return taskTimer;
 const practiceLifecycle=await handlePracticeLifecycleEvidence(req,env,u,helpers);if(practiceLifecycle)return practiceLifecycle;
 const currentClose=await handleCurrentCloseEvidence(req,env,u,helpers);if(currentClose)return currentClose;
 const vectorResponse=await handleTaxVector(req,env,u,helpers);if(vectorResponse)return vectorResponse;
 const institutionProfile=await handleInstitutionProfile(req,env,u,helpers);if(institutionProfile)return institutionProfile;
 const etvaReview=await handleEtvaReview(req,env,u,helpers);if(etvaReview)return etvaReview;
 const fiscalAccount=await handleFiscalAccountEvidence(req,env,u,helpers);if(fiscalAccount)return fiscalAccount;
 const channelSettlement=await handleChannelSettlements(req,env,u,helpers);if(channelSettlement)return channelSettlement;
 const retailTender=await handleRetailTenderReview(req,env,u,helpers);if(retailTender)return retailTender;
 const commercialPlansWork=await handleCommercialPlansWork(req,env,u,helpers);if(commercialPlansWork)return commercialPlansWork;
 const commercialReviewWork=await handleCommercialReviewWork(req,env,u,helpers);if(commercialReviewWork)return commercialReviewWork;
 const practiceProjectsWork=await handlePracticeProjectsWork(req,env,u,helpers);if(practiceProjectsWork)return practiceProjectsWork;
 const practiceReviewWork=await handlePracticeReviewWork(req,env,u,helpers);if(practiceReviewWork)return practiceReviewWork;
 const cashbook=await handleCashbook(req,env,u,helpers);if(cashbook)return cashbook;
 const contracts=await handleCommercialContracts(req,env,u,helpers);if(contracts)return contracts;
 const commercial=await handleCommercialDrafts(req,env,u,helpers);if(commercial)return commercial;
 const triage=await handleRequestTriage(req,env,u,helpers);if(triage)return triage;
 const clientChecklist=await handleClientChecklist(req,env,u,helpers);if(clientChecklist)return clientChecklist;
 if(p==='/api/z-devices')return handleZDevices(req,env,u,{...helpers,body});
 const zEvidence=await handleZEvidence(req,env,u,helpers);if(zEvidence)return zEvidence;
 const management=await handleManagementReport(req,env,u,{...helpers,audit});if(management)return management;
 const aging=await handlePartnerAging(req,env,u,{accountant,json,ok,err,first,all,checkClient,limit});if(aging)return aging;
 const counterparties=await handleCounterparty(req,env,u,{accountant,json,ok,err,first,all,checkClient,limit});if(counterparties)return counterparties;
 if(p.startsWith('/api/invoice-tracker')||p==='/api/paperwork/archive'){
  const helpers={json,err,ok,sql,first,all,run,audit,checkClient,accountant,limit,uuid,clean,reservePilot,mimeOf,sha};
  const response=await handleInvoiceTracker(req,env,u,helpers)||await handleMonthArchive(req,env,u,helpers);if(response)return response;
 }
 if(p.startsWith('/api/hub/')){
  const helpers={json,err,ok,sql,first,all,run,audit,checkClient,accountant,limit,uuid,clean,reservePilot,mimeOf,sha};
  const response=await handleClientActivity(req,env,u,helpers)||await handleHubMessages(req,env,u,helpers)||await handleHubDeliverables(req,env,u,helpers);
  if(response)return response;
 }
 if(p==='/api/integration-requests'&&m==='GET'){
  return json({requests:await all(env,'SELECT id,software,email_state,created_at FROM integration_requests WHERE workspace_id=? AND user_id=? ORDER BY created_at DESC,id DESC LIMIT 30',u.workspace_id,u.id),emailReady:relayReady(env)});
 }
 if(p==='/api/integration-requests'&&m==='POST'){
  await limit(req,env,'integration-request');ok(encryptionReady(env),'Solicitările securizate sunt momentan indisponibile.');
  const b=await body(),requestKey=String(b.request_key??'');ok(/^[a-f0-9-]{36}$/.test(requestKey),'Identificator invalid.');
  let payload;try{payload=validateRequest(b)}catch(e){throw err(400,e.message)}
  let row=await first(env,'SELECT id,encrypted,email_state FROM integration_requests WHERE workspace_id=? AND user_id=? AND request_key=?',u.workspace_id,u.id,requestKey);
  if(!row){
   const id=uuid(),encrypted=await crypt(env,'encrypt',{workspace:u.workspace_id,user:u.id,payload});
   row=await first(env,"INSERT INTO integration_requests(id,workspace_id,user_id,request_key,software,encrypted) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM integration_requests WHERE user_id=? AND created_at>=datetime('now','start of day'))<3 AND (SELECT count(*) FROM integration_requests WHERE created_at>=datetime('now','start of day'))<50 ON CONFLICT(workspace_id,user_id,request_key) DO NOTHING RETURNING id,encrypted,email_state",id,u.workspace_id,u.id,requestKey,payload.software,encrypted,u.id);
   if(!row)row=await first(env,'SELECT id,encrypted,email_state FROM integration_requests WHERE workspace_id=? AND user_id=? AND request_key=?',u.workspace_id,u.id,requestKey);
   if(!row)throw err(429,'Limita de solicitări a fost atinsă. Reîncearcă mâine.');
  }
  const saved=await crypt(env,'decrypt',row.encrypted);if(saved.workspace!==u.workspace_id||saved.user!==u.id)throw err(403,'Solicitare indisponibilă.');
  if(row.email_state==='pending'&&relayReady(env)){
    const lease=await first(env,"UPDATE integration_requests SET email_state='sending' WHERE id=? AND workspace_id=? AND user_id=? AND email_state='pending' RETURNING id",row.id,u.workspace_id,u.id);
    if(lease){try{row.email_state=await sendIntegrationRelay(env,row.id,saved.payload)?'accepted':'pending'}catch{row.email_state='unknown'}await run(env,'UPDATE integration_requests SET email_state=? WHERE id=? AND workspace_id=? AND user_id=?',row.email_state,row.id,u.workspace_id,u.id)}
    else row.email_state=(await first(env,'SELECT email_state FROM integration_requests WHERE id=? AND workspace_id=? AND user_id=?',row.id,u.workspace_id,u.id)).email_state;
  }
  return json({id:row.id,state:row.email_state,mailto:row.email_state==='accepted'||row.email_state==='sending'?null:mailtoRequest(row.id,saved.payload)});
 }
 const integrationDraft=p.match(/^\/api\/integration-requests\/([a-f0-9-]+)\/draft$/);
 if(integrationDraft&&m==='GET'){
  const row=await first(env,'SELECT id,encrypted,email_state FROM integration_requests WHERE id=? AND workspace_id=? AND user_id=?',integrationDraft[1],u.workspace_id,u.id);if(!row)throw err(404,'Solicitare indisponibilă.');
  const saved=await crypt(env,'decrypt',row.encrypted);if(saved.workspace!==u.workspace_id||saved.user!==u.id)throw err(403,'Solicitare indisponibilă.');
  return json({id:row.id,state:row.email_state,mailto:row.email_state==='accepted'||row.email_state==='sending'?null:mailtoRequest(row.id,saved.payload)});
 }
 if(p==='/api/connectors'&&m==='GET'){
  accountant(u);return json({encryptionReady:encryptionReady(env),connections:await all(env,'SELECT client_id,provider,state,checked_at,updated_at FROM external_connections WHERE workspace_id=? ORDER BY client_id,provider',u.workspace_id)});
 }
 if(['/api/connectors/config','/api/connectors/check','/api/connectors/preview','/api/connectors/remove'].includes(p)&&m==='POST'){
  accountant(u);if(isPilot(u))throw err(403,'Conectorii reali nu sunt disponibili în pilot. Nu introduce date reale.');
  await limit(req,env,'external-connector');const b=await body(),provider=String(b.provider??''),c=await checkClient(env,u,b.client_id);ok(activeConnector(provider),'Conectorul nu este activ.');
  if(p==='/api/connectors/config'){
   ok(encryptionReady(env),'Criptarea cheilor nu este configurată.');
   ok(b.confirm===true,'Confirmă că ai dreptul de acces la firma selectată.');
   let credentials;try{credentials=connectorCredentials(provider,b)}catch(e){throw err(400,e.message)}
   const revision=uuid(),encrypted=await crypt(env,'encrypt',{workspace:u.workspace_id,client:c.id,cui:c.cui,provider,credentials});
   await env.DB.batch([sql(env,"INSERT INTO external_connections(workspace_id,client_id,provider,encrypted,revision) VALUES(?,?,?,?,?) ON CONFLICT(workspace_id,client_id,provider) DO UPDATE SET encrypted=excluded.encrypted,revision=excluded.revision,state='configured',checked_at=NULL,updated_at=CURRENT_TIMESTAMP",u.workspace_id,c.id,provider,encrypted,revision),audit(env,u,'connector.configured',c.id,provider)]);
   return json({state:'configured',message:'Cheia a fost salvată criptat. Verifică accesul.'});
  }
  if(p==='/api/connectors/remove'){
   await env.DB.batch([sql(env,'DELETE FROM external_connections WHERE workspace_id=? AND client_id=? AND provider=?',u.workspace_id,c.id,provider),audit(env,u,'connector.removed',c.id,provider)]);return json({ok:true});
  }
  const row=await first(env,'SELECT encrypted,revision,state FROM external_connections WHERE workspace_id=? AND client_id=? AND provider=?',u.workspace_id,c.id,provider);
  if(!row)throw err(404,'Configurează conectorul acestei firme.');
  if(p==='/api/connectors/preview'&&row.state!=='verified')throw err(409,'Verifică accesul înainte de previzualizare.');
  let bundle;try{bundle=await crypt(env,'decrypt',row.encrypted)}catch{throw err(409,'Cheia nu poate fi decriptată. Configurează din nou.')}
  if(bundle.workspace!==u.workspace_id||bundle.client!==c.id||bundle.cui!==c.cui||bundle.provider!==provider)throw err(409,'Configurarea nu corespunde firmei.');
  if(provider==='fgo')await reserveFgoRead(env,helpers,c.cui);
  await recordUsage(env,u.workspace_id,'connector_calls');
  let output;try{output=await readConnector(provider,bundle.credentials,c.cui,{preview:p.endsWith('/preview')});}
  catch(e){
   const updated=await first(env,"UPDATE external_connections SET state='failed',checked_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND provider=? AND revision=? RETURNING revision",u.workspace_id,c.id,provider,row.revision);
   if(!updated)throw err(409,'Configurarea s-a schimbat. Verifică din nou.');
   await run(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',uuid(),u.workspace_id,u.id,'connector.failed',c.id,provider);
   throw err(502,e.httpStatus!==undefined?e.message:'Răspunsul conectorului nu a putut fi validat.');
  }
  const updated=await first(env,"UPDATE external_connections SET state='verified',checked_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND provider=? AND revision=? RETURNING revision",u.workspace_id,c.id,provider,row.revision);
  if(!updated)throw err(409,'Configurarea s-a schimbat. Încearcă din nou.');
  await run(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',uuid(),u.workspace_id,u.id,p.endsWith('/preview')?'connector.previewed':'connector.verified',c.id,provider);
  return json({state:'verified',...output});
 }
 const declarationDesk=await handleDeclarationDesk(req,env,u,{...helpers,audit});if(declarationDesk)return declarationDesk;
 const notifications=await handleNotifications(req,env,u,helpers);if(notifications)return notifications;
 const paperRequests=await handlePaperRequests(req,env,u,helpers);if(paperRequests)return paperRequests;
 const saftRuns=await handleSaftRuns(req,env,u,{...helpers,audit});if(saftRuns)return saftRuns;
 const sagaCompare=await handleSagaCompare(req,env,u,{...helpers,audit});if(sagaCompare)return sagaCompare;
 const lawSheets=await handleLawSheets(req,env,u,{...helpers,audit});if(lawSheets)return lawSheets;
 const grantCalls=await handleGrantCalls(req,env,u,{...helpers,audit});if(grantCalls)return grantCalls;
 const monthPath=await handleMonthPath(req,env,u,helpers);if(monthPath)return monthPath;
 const monthFlow=await handleMonthFlow(req,env,u,{...helpers,audit,createExport:async(env,u,c,period,items)=>{
  const versions=selectionMap(items);if(!versions)throw err(400,'Reîncarcă lista.');return createExport(env,u,c,period,period,versions);
 },exportPreview:async(env,u,c,period,ids)=>invoicePreview(await all(env,...invoiceQuery(u.workspace_id,c.id,period,ids)),c,[period,period],{sha,validateInvoice,cui})});if(monthFlow)return monthFlow;
 const yearOpening=await handleYearOpening(req,env,u,{...helpers,audit});if(yearOpening)return yearOpening;
 const assetBooks=await handleAssetBooks(req,env,u,{...helpers,audit});if(assetBooks)return assetBooks;
 const pfaRegister=await handlePfaRegister(req,env,u,{...helpers,audit});if(pfaRegister)return pfaRegister;
 const trade=await handleTrade(req,env,u,{...helpers,audit});if(trade)return trade;
 const firmBooks=await handleFirmBooks(req,env,u,{...helpers,audit});if(firmBooks)return firmBooks;
 const takeover=await handleTakeover(req,env,u,{...helpers,audit});if(takeover)return takeover;
 const dailyTakings=await handleDailyTakings(req,env,u,{...helpers,audit});if(dailyTakings)return dailyTakings;
 const newsTasks=await handleNewsTasks(req,env,u,{...helpers,audit});if(newsTasks)return newsTasks;
 const fiscalRules=await handleFiscalRules(req,env,u,{...helpers,audit});if(fiscalRules)return fiscalRules;
 if(p==='/api/form-status'&&m==='GET'){accountant(u);return json(await formStatus(env,helpers));}
 if(p==='/api/fiscal-news'&&m==='GET'){accountant(u);return json(await getFiscalNews(env.DB));}
 if(p==='/api/grant-catalog'&&m==='GET'){accountant(u);const category=url.searchParams.get('category')||'all',page=Number(url.searchParams.get('page')||1);ok(GRANT_CATEGORIES.some(c=>c.id===category)&&Number.isInteger(page)&&page>=1&&page<=100,'Filtru sau pagină invalidă.');return json(await getGrantCatalog(env.DB,{category,page}));}
 if(p==='/api/grants'&&m==='GET'){accountant(u);const category=url.searchParams.get('category')||'all',page=Number(url.searchParams.get('page')||1);ok(GRANT_CATEGORIES.some(c=>c.id===category)&&Number.isInteger(page)&&page>=1&&page<=100,'Filtru sau pagină invalidă.');return json(await getGrantPage(env.DB,{category,page}));}
 if(p==='/api/bnr/rates'&&m==='GET'){accountant(u);return json(await getBnrRates(env.DB));}
 const bankAllocation=await handleBankAllocations(req,env,u,{accountant,json,ok,err,first,all,checkClient,limit,sha,tokenFrom,now,uuid,sql});if(bankAllocation)return bankAllocation;
 if(p==='/api/bank/statements'&&m==='GET'){
  accountant(u);const c=await checkClient(env,u,url.searchParams.get('client'));
  return json({statements:await all(env,'SELECT b.id,b.name,b.account,COALESCE(b.source_format,b.format) AS format,b.row_count,b.date_from,b.date_to,b.credit,b.debit,b.created_at,(SELECT count(*) FROM bank_links l WHERE l.statement_id=b.id) AS linked,(SELECT count(DISTINCT a.row_index) FROM bank_allocations a WHERE a.statement_id=b.id) AS allocated_rows FROM bank_statements b WHERE b.workspace_id=? AND b.client_id=? ORDER BY b.created_at DESC,b.id LIMIT 100',u.workspace_id,c.id)});
 }
 if(p==='/api/bank/statements'&&m==='POST'){
  accountant(u);
  const maxWire=2_000_000;ok((req.headers.get('Content-Type')||'').split(';')[0].trim()==='application/json','Cerere JSON necesară.');
  if(Number(req.headers.get('Content-Length'))>maxWire)throw err(413,'Extras prea mare.');
  const reader=req.body?.getReader();if(!reader)throw err(400,'Extras invalid.');let wire=0,rawBody='';const decoder=new TextDecoder('utf-8',{fatal:true});
  try{for(;;){const {done,value}=await reader.read();if(done)break;wire+=value.byteLength;if(wire>maxWire){await reader.cancel();throw err(413,'Extras prea mare.');}rawBody+=decoder.decode(value,{stream:true});}rawBody+=decoder.decode()}catch(e){if(e.status)throw e;throw err(400,'Cerere invalidă.')}finally{reader.releaseLock()}
  let b;try{b=JSON.parse(rawBody)}catch{throw err(400,'Cerere JSON invalidă.')}
  ok(b&&typeof b==='object'&&!Array.isArray(b),'Extras invalid.');const c=await checkClient(env,u,b.client_id);ok(b.confirm===true,'Confirmă firma, contul și faptul că extrasul este în RON.');
  ok(typeof b.raw==='string'&&enc.encode(b.raw).length<=BANK_BYTES&&['csv','camt','mt940'].includes(b.format),'Extras invalid sau prea mare.');
  let rows,account,mt=null;try{
   if(b.format==='camt'){const parsed=parseBankCamt(b.raw);rows=parsed.rows;account=parsed.account}
   else if(b.format==='mt940'){mt=parseBankMT940(b.raw);rows=mt.rows;account=mt.account;if(b.account!==account)throw Error('Contul confirmat nu corespunde extrasului MT940.')}
   else{rows=parseBankCSV(b.raw,b.map??{});account=clean(b.account,64).toUpperCase();if(/^RO[0-9A-Z ]{22,30}$/.test(account))account=account.replace(/ /g,'')}
  }catch(e){throw err(400,e.message)}
  ok(account&&/^[A-Z0-9 ._\\-]{3,64}$/.test(account),'Introdu IBAN-ul sau un identificator unic al contului bancar.');
  const signature=await sha(JSON.stringify(rows.map(r=>JSON.stringify(r)).sort())),fingerprint=mt?await sha(mt.fingerprint):null,statementKey=mt?.statement_key||null,start=rows.map(r=>r.date).sort()[0],end=rows.map(r=>r.date).sort().at(-1),totals=bankTotals(rows);
  const findExisting=()=>first(env,"SELECT id,signature,mt940_fingerprint,mt940_statement_key FROM bank_statements WHERE workspace_id=? AND client_id=? AND account=? AND (signature=? OR (? IS NOT NULL AND mt940_fingerprint=?) OR (? IS NOT NULL AND mt940_statement_key=?)) ORDER BY CASE WHEN signature=? OR mt940_fingerprint=? THEN 0 ELSE 1 END,id LIMIT 1",u.workspace_id,c.id,account,signature,fingerprint,fingerprint,statementKey,statementKey,signature,fingerprint);
  const duplicate=existing=>{if(mt&&existing.signature!==signature&&existing.mt940_fingerprint!==fingerprint)throw err(409,'Același număr MT940 există deja cu alte tranzacții. Verifică extrasul anterior.');return json({id:existing.id,duplicate:true})};
  const existing=await findExisting();if(existing)return duplicate(existing);
  const overlap=()=>first(env,'SELECT id FROM bank_statements WHERE workspace_id=? AND client_id=? AND account=? AND date_from<=? AND date_to>=? LIMIT 1',u.workspace_id,c.id,account,end,start);
  if(await overlap()&&b.overlap!==true)throw err(409,'Există deja un extras pentru acest cont în perioada aleasă. Verifică suprapunerea; importă numai dacă tranzacțiile sunt diferite.');
  const id=uuid();await reservePilot(env,u,{bank:1});
  await env.DB.batch([sql(env,"INSERT INTO bank_statements(id,workspace_id,client_id,user_id,account,name,format,signature,source,rows,row_count,date_from,date_to,credit,debit,source_format,mt940_statement_key,mt940_fingerprint) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE (?=1 OR NOT EXISTS(SELECT 1 FROM bank_statements WHERE workspace_id=? AND client_id=? AND account=? AND date_from<=? AND date_to>=?)) ON CONFLICT DO NOTHING",id,u.workspace_id,c.id,u.id,account,clean(b.name)||'Extras',mt?'csv':b.format,signature,b.raw,JSON.stringify(rows),rows.length,start,end,totals.credit,totals.debit,mt?'mt940':null,statementKey,fingerprint,b.overlap===true?1:0,u.workspace_id,c.id,account,end,start),sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM bank_statements WHERE id=? AND workspace_id=?)",uuid(),u.workspace_id,u.id,'bank.imported',id,mt?'mt940':'',id,u.workspace_id)]);
  const actual=await findExisting();if(!actual)throw err(409,'Extrasul se suprapune cu un import nou. Verifică din nou perioada.');
  if(actual.id!==id)return duplicate(actual);return json({id,duplicate:false},201);
 }
 const bm=p.match(/^\/api\/bank\/statements\/([a-f0-9-]+)(?:\/(original|csv|match))?$/);
 if(bm){
  accountant(u);const st=await first(env,'SELECT * FROM bank_statements WHERE workspace_id=? AND id=?',u.workspace_id,bm[1]);if(!st)throw err(404,'Extras inexistent.');
  const c=await checkClient(env,u,st.client_id),rows=JSON.parse(st.rows),links=await all(env,'SELECT l.row_index,l.document_id,d.data,d.status FROM bank_links l JOIN documents d ON d.id=l.document_id AND d.workspace_id=? AND d.client_id=? WHERE l.statement_id=?',u.workspace_id,c.id,st.id);
  const mapped=Object.fromEntries(links.map(l=>[l.row_index,{id:l.document_id,number:JSON.parse(l.data).number,status:l.status}]));
  if(m==='DELETE'&&!bm[2]){const b=await body();ok(b.confirm===true,'Confirmă eliminarea extrasului.');const deleted=await first(env,'DELETE FROM bank_statements WHERE id=? AND workspace_id=? AND NOT EXISTS(SELECT 1 FROM bank_links WHERE statement_id=?) AND NOT EXISTS(SELECT 1 FROM bank_allocations WHERE statement_id=?) RETURNING id',st.id,u.workspace_id,st.id,st.id);if(!deleted)throw err(409,'Elimină toate asocierile înainte de a șterge extrasul.');await run(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',uuid(),u.workspace_id,u.id,'bank.removed',st.id,'');return json({ok:true})}
  if(m==='GET'&&!bm[2]){const allocations=allocationsByRow(await readBankAllocations(env,u,{all},st.id));const rests=Object.fromEntries((await all(env,'SELECT row_index,kind,amount_cents,note FROM bank_remainders WHERE statement_id=? AND workspace_id=?',st.id,u.workspace_id)).map(x=>[x.row_index,x]));return json({statement:{id:st.id,name:st.name,account:st.account,format:st.source_format||st.format,client_id:st.client_id,date_from:st.date_from,date_to:st.date_to,credit:st.credit,debit:st.debit,rows,links:mapped,allocations,rests}});}
  if(m==='GET'&&(bm[2]==='original'||bm[2]==='csv')){
   const original=bm[2]==='original',allocations=original?{}:allocationsByRow(await readBankAllocations(env,u,{all},st.id)),rests=original?[]:await all(env,'SELECT row_index,kind,amount_cents,note FROM bank_remainders WHERE statement_id=? AND workspace_id=?',st.id,u.workspace_id);return new Response(original?st.source:bankReviewCSV(rows,Object.fromEntries(links.map(l=>[l.row_index,l.document_id])),allocations,Object.fromEntries(rests.map(x=>[x.row_index,x]))),{headers:{'Content-Type':original?'application/octet-stream':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="'+(original?'extras.'+(st.source_format==='mt940'?'mt940':st.format==='camt'?'xml':'csv'):'centralizator-bancar.csv')+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(bm[2]==='match'){
   const b=m==='POST'?await body():null,indexText=String(m==='POST'?b.index:url.searchParams.get('index')??'');ok(/^\d+$/.test(indexText)&&Number(indexText)<rows.length,'Tranzacție invalidă.');const i=Number(indexText),row=rows[i];
   if(await first(env,'SELECT id FROM bank_allocations WHERE statement_id=? AND row_index=? LIMIT 1',st.id,i))throw err(409,'Tranzacția are alocări parțiale. Elimină-le înainte de asocierea integrală.');
   if(m==='GET'){
    const candidates=await all(env,"SELECT d.id,d.data FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status IN ('approved','exported') AND json_valid(d.data) AND json_extract(d.data,'$.currency')='RON' AND round(coalesce(json_extract(d.data,'$.payable'),json_extract(d.data,'$.total'))*100)=? AND json_extract(d.data,'$.date') BETWEEN date(?,'-180 days') AND ? AND NOT EXISTS(SELECT 1 FROM bank_links l WHERE l.document_id=d.id AND (l.statement_id!=? OR l.row_index!=?)) AND NOT EXISTS(SELECT 1 FROM bank_allocations a WHERE a.document_id=d.id) LIMIT 200",u.workspace_id,c.id,Math.abs(row.cents),row.date,row.date,st.id,i);
    return json({candidates:candidates.map(d=>({id:d.id,data:JSON.parse(d.data)})).filter(d=>matchBankInvoice(row,d.data,c.cui)).map(d=>({id:d.id,number:d.data.number,date:d.data.date,party:row.cents>0?d.data.buyer?.name:d.data.seller?.name,reference:bankReferenceMatch(row,d.data)})).sort((a,b)=>Number(b.reference)-Number(a.reference)||b.date.localeCompare(a.date)).slice(0,30)});
   }
   if(m==='POST'){
    if(b.document_id===null){await env.DB.batch([sql(env,'DELETE FROM bank_links WHERE statement_id=? AND row_index=?',st.id,i),audit(env,u,'bank.unlinked',st.id,String(i))]);return json({ok:true})}
    ok(b.confirm===true,'Confirmă asocierea manuală.');const d=await checkDoc(env,u,b.document_id);ok(d.client_id===c.id&&d.kind==='invoice'&&['approved','exported'].includes(d.status)&&documentData(d.data)&&matchBankInvoice(row,documentData(d.data),c.cui),'Factura nu corespunde tranzacției.');
    if(await first(env,'SELECT id FROM bank_allocations WHERE document_id=? LIMIT 1',d.id))throw err(409,'Factura are deja alocări parțiale.');const used=await first(env,'SELECT statement_id,row_index FROM bank_links WHERE document_id=?',d.id);if(used&&(used.statement_id!==st.id||used.row_index!==i))throw err(409,'Factura este deja asociată altei tranzacții.');
    try{await env.DB.batch([sql(env,'INSERT INTO bank_links(statement_id,row_index,document_id,user_id) VALUES(?,?,?,?) ON CONFLICT(statement_id,row_index) DO UPDATE SET document_id=excluded.document_id,user_id=excluded.user_id,created_at=CURRENT_TIMESTAMP',st.id,i,d.id,u.id),audit(env,u,'bank.linked',st.id,String(i))])}catch(e){if(allocationConflict(e))throw err(409,'Factura sau tranzacția este deja asociată/alocată.');throw e}return json({ok:true});
   }
  }
 }
 if(p==='/api/paperwork'&&m==='GET'){
  const period=url.searchParams.get('period');ok(validPeriod(period),'Alege luna dosarului.');const args=[period,period,period,u.workspace_id];let where='c.workspace_id=?';
  if(u.role==='client'){where+=' AND c.id=?';args.push(u.client_id)}
  const packets=await all(env,"SELECT c.id AS client_id,c.name AS client_name,c.cui,COALESCE(p.status,'draft') AS status,p.submitted_at,p.note,COUNT(d.id) AS total,COALESCE(SUM(CASE WHEN d.status='review' OR (d.id IS NOT NULL AND CASE WHEN json_valid(d.data) THEN json_type(d.data)<>'object' ELSE 1 END) THEN 1 ELSE 0 END),0) AS review,COALESCE(SUM(CASE WHEN d.status='rejected' THEN 1 ELSE 0 END),0) AS rejected,COALESCE(SUM(CASE WHEN d.kind='z' THEN 1 ELSE 0 END),0) AS z,COALESCE(SUM(CASE WHEN d.kind='invoice' THEN 1 ELSE 0 END),0) AS invoice FROM clients c LEFT JOIN monthly_packets p ON p.workspace_id=c.workspace_id AND p.client_id=c.id AND p.period=? LEFT JOIN documents d ON d.workspace_id=c.workspace_id AND d.client_id=c.id AND (d.intake_period=? OR (d.intake_period IS NULL AND substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,1,7)=?)) WHERE "+where+" GROUP BY c.id ORDER BY c.name",...args);
  return json({packets});
 }
 if(p==='/api/paperwork/documents'&&m==='GET'){
  const period=url.searchParams.get('period'),c=await checkClient(env,u,u.role==='client'?u.client_id:url.searchParams.get('client'));ok(validPeriod(period),'Alege luna dosarului.');
  const ds=await all(env,"SELECT d.*,c.name AS client_name FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.client_id=? AND (d.intake_period=? OR (d.intake_period IS NULL AND substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,1,7)=?)) ORDER BY COALESCE(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,''),d.created_at LIMIT 1001",u.workspace_id,c.id,period,period);
  return json({documents:ds.slice(0,1000).map(d=>displayDoc(d,u)),truncated:ds.length>1000,warnings:u.role==='accountant'?zSequenceWarnings(ds.slice(0,1000).filter(d=>d.kind==='z').map(d=>displayDoc(d,u))):[]});
 }
 if(p==='/api/paperwork/submit'&&m==='POST'){
  if(u.role!=='client')throw err(403,'Confirmarea aparține clientului.');
  const b=await body(),c=await checkClient(env,u,u.client_id);ok(validPeriod(b.period)&&b.confirm===true,'Confirmă luna și documentele.');
  const count=await first(env,"SELECT count(*) AS n FROM documents WHERE workspace_id=? AND client_id=? AND (intake_period=? OR (intake_period IS NULL AND substr(CASE WHEN json_valid(data) THEN json_extract(data,'$.date') END,1,7)=?))",u.workspace_id,c.id,b.period,b.period);
  ok(count.n>0||b.no_documents===true,'Încarcă documentele sau confirmă explicit că nu ai documente.');
  await env.DB.batch([sql(env,"INSERT INTO monthly_packets(workspace_id,client_id,period,status,submitted_at,submitted_by,note) VALUES(?,?,?,'submitted',CURRENT_TIMESTAMP,?,?) ON CONFLICT(workspace_id,client_id,period) DO UPDATE SET status='submitted',submitted_at=CURRENT_TIMESTAMP,submitted_by=excluded.submitted_by,note=excluded.note",u.workspace_id,c.id,b.period,u.id,clean(b.note,500)),audit(env,u,'paperwork.submitted',c.id,b.period)]);
  return json({ok:true});
 }
 const bulkWorkflow=await handleBulkWorkflow(req,env,u,{accountant,json,limit,ok,err,sha,tokenFrom,uuid,now,sql,first,all});if(bulkWorkflow)return bulkWorkflow;
 if(p==='/api/tasks'&&m==='GET'){
  const period=url.searchParams.get('period'),active=url.searchParams.get('active')==='1';if(period!==null)ok(validPeriod(period),'Perioadă invalidă.');
  if(u.role==='accountant')ok(period||active,'Alegeți luna de lucru.');
  const args=[u.workspace_id];let where='t.workspace_id=?';
  if(u.role==='client'){where+=' AND t.client_id=? AND t.kind IS NOT NULL AND t.status!=\'cancelled\'';args.push(u.client_id)}
  if(period){where+=' AND t.period=?';args.push(period)}
  else where+=" AND t.status IN ('open','submitted')";
  const fields=u.role==='client'?'t.id,t.client_id,t.period,t.title,t.kind,t.due_date,t.status':'t.id,t.client_id,t.period,t.title,t.note,t.kind,t.due_date,t.status,t.template_key,t.created_at,t.updated_at';const tasks=await all(env,'SELECT '+fields+',c.name AS client_name,(SELECT count(*) FROM workflow_task_documents td JOIN documents doc ON doc.id=td.document_id AND doc.workspace_id=t.workspace_id AND doc.client_id=t.client_id AND doc.kind=t.kind WHERE td.task_id=t.id) AS document_count FROM workflow_tasks t JOIN clients c ON c.id=t.client_id AND c.workspace_id=t.workspace_id WHERE '+where+' ORDER BY CASE t.status WHEN \'submitted\' THEN 0 WHEN \'open\' THEN 1 ELSE 2 END, COALESCE(t.due_date,\'9999-12-31\'), c.name,t.created_at,t.id'+(u.role==='client'?' LIMIT 100':'') ,...args);
  return json({tasks});
 }
 if(p==='/api/tasks'&&m==='POST'){
  accountant(u);const b=await body(),c=await checkClient(env,u,b.client_id),title=clean(b.title,160),note=clean(b.note,1000),kind=b.kind||null,due=b.due_date||null;
  ok(validPeriod(b.period)&&title&&(!kind||['invoice','receipt','z','bank','other'].includes(kind))&&(!due||validDueDate(due)),'Completați perioada, titlul și un termen valid.');
  const id=uuid();await env.DB.batch([sql(env,'INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,note,kind,due_date,created_by) VALUES(?,?,?,?,?,?,?,?,?)',id,u.workspace_id,c.id,b.period,title,note,kind,due,u.id),audit(env,u,'task.created',id)]);return json({id},201);
 }
 if(p==='/api/tasks/template'&&m==='POST'){
  accountant(u);const b=await body(),c=await checkClient(env,u,b.client_id);ok(validPeriod(b.period),'Perioadă invalidă.');
  await env.DB.batch([...workflowTemplate.map(([key,title])=>sql(env,'INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,template_key,created_by) VALUES(?,?,?,?,?,?,?) ON CONFLICT(client_id,period,template_key) DO NOTHING',uuid(),u.workspace_id,c.id,b.period,title,key,u.id)),audit(env,u,'task.template',c.id,b.period)]);
  return json({ok:true});
 }
 const tdm=p.match(/^\/api\/tasks\/([a-f0-9-]+)\/documents$/);
 if(tdm&&m==='GET'){accountant(u);const t=await first(env,'SELECT id,client_id FROM workflow_tasks WHERE id=? AND workspace_id=?',tdm[1],u.workspace_id);if(!t)throw err(404,'Solicitare inexistentă.');return json({documents:await all(env,'SELECT d.id,d.name,d.kind,d.status,d.created_at,c.name AS client_name FROM workflow_task_documents td JOIN documents d ON d.id=td.document_id JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE td.task_id=? AND d.workspace_id=? AND d.client_id=? ORDER BY d.created_at DESC',t.id,u.workspace_id,t.client_id)});}
 const tm=p.match(/^\/api\/tasks\/([a-f0-9-]+)$/);
 if(tm&&m==='PATCH'){
  accountant(u);const t=await first(env,'SELECT id,client_id,status FROM workflow_tasks WHERE workspace_id=? AND id=?',u.workspace_id,tm[1]);if(!t)throw err(404,'Sarcină inexistentă.');
  await checkClient(env,u,t.client_id);const b=await body();
  if(b.status!==undefined)ok(['open','done','cancelled'].includes(b.status),'Stare invalidă.');
  if(b.due_date!==undefined)ok(b.due_date===null||validDueDate(b.due_date),'Termen invalid.');
  if(b.status===undefined&&b.due_date===undefined)throw err(400,'Nicio modificare.');
  const sets=[],args=[];if(b.status!==undefined){sets.push('status=?');args.push(b.status)}if(b.due_date!==undefined){sets.push('due_date=?');args.push(b.due_date)}
  await env.DB.batch([sql(env,'UPDATE workflow_tasks SET '+sets.join(',')+',updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND id=?',...args,u.workspace_id,t.id),audit(env,u,'task.updated',t.id,b.status||'termen')]);
  return json({ok:true});
 }
 if(p==='/api/company-lookup'&&m==='POST'){accountant(u);await limit(req,env,'companylookup');const b=await body();ok(/^\d{2,10}$/.test(cui(b.cui)),'CUI invalid.');await registryGate(env);try{const company=await lookupCompany(b.cui);if(!company)throw err(404,'CUI negăsit în registrul ANAF.');return json({company});}catch(e){if(e.status)throw e;throw err(502,'Registrul ANAF indisponibil. Completați datele manual.');}}
 const confidentialResult=await handleClientConfidential(req,env,u,{accountant,json,limit,ok,err,sha,tokenFrom,uuid,now,sql,first,all});if(confidentialResult)return confidentialResult;
 const profileResult=await handleClientProfiles(req,env,u,{accountant,json,limit,ok,err,sha,tokenFrom,uuid,now,sql,first,all});if(profileResult)return profileResult;
 const imported=await handleClientImport(req,env,u,{accountant,json,limit,ok,err,sha,tokenFrom,uuid,now,sql,first,all});if(imported)return imported;
 if(p==='/api/clients'&&m==='GET'){return json({...(u.role==='accountant'?{reviews:await all(env,reviewCountsSQL,u.workspace_id)}:{}),clients:await all(env,'SELECT * FROM clients WHERE workspace_id=?'+(u.role==='client'?' AND id=?':'')+' ORDER BY name',u.workspace_id,...(u.role==='client'?[u.client_id]:[]))})}
 if(p==='/api/clients'&&m==='POST'){accountant(u);const b=await body(),c={id:uuid(),name:clean(b.name),cui:cui(b.cui),email:isPilot(u)?'':email(b.email)};ok(c.name&&/^\d{2,10}$/.test(c.cui)&&(!c.email||validEmail(c.email)),'Nume, CUI valid, email opțional.');if(await first(env,'SELECT id FROM clients WHERE workspace_id=? AND cui=?',u.workspace_id,c.cui))throw err(409,'CUI existent.');if(isPilot(u)){const saved=await first(env,'INSERT INTO clients(id,workspace_id,name,cui,email) SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM clients WHERE workspace_id=?)<? RETURNING id',c.id,u.workspace_id,c.name,c.cui,c.email,u.workspace_id,PILOT.clients);if(!saved)throw err(429,'Pilotul include maximum '+PILOT.clients+' firme de test.');await run(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',uuid(),u.workspace_id,u.id,'client.created',c.id,'')}else await env.DB.batch([sql(env,'INSERT INTO clients(id,workspace_id,name,cui,email) VALUES(?,?,?,?,?)',c.id,u.workspace_id,c.name,c.cui,c.email),audit(env,u,'client.created',c.id)]);return json({client:c},201)}
 if(p==='/api/invite'&&m==='POST'){accountant(u);const b=await body(),c=await checkClient(env,u,b.client_id),e=isPilot(u)?'client-'+c.id+'@example.invalid':email(b.email||c.email);ok(validEmail(e),'Email valid obligatoriu.');if(await first(env,'SELECT id FROM users WHERE email=?',e))throw err(409,'Acest email are deja un cont.');const code=rand();await env.DB.batch([...(isPilot(u)?[sql(env,'UPDATE invitations SET consumed=1 WHERE workspace_id=? AND client_id=? AND consumed=0',u.workspace_id,c.id)]:[]),sql(env,'INSERT INTO invitations(hash,workspace_id,client_id,email,expires) VALUES(?,?,?,?,?)',await sha(code),u.workspace_id,c.id,e,now()+86400*7),audit(env,u,'invite.generated',c.id)]);return json({link:url.origin+'/#invite='+code,expiresDays:7})}
 const kindReview=await handleDocumentKindReview(req,env,u,helpers);if(kindReview)return kindReview;
 const lifecycle=await handleDocumentLifecycle(req,env,u,helpers);if(lifecycle)return lifecycle;
 if(p==='/api/document-index'&&m==='GET'){
  accountant(u);
  const client=url.searchParams.get('client');if(client)await checkClient(env,u,client);
  let plan;try{plan=documentIndex(url.searchParams,u.workspace_id)}catch(e){throw err(400,e.message)}
  const [summary,page]=await env.DB.batch([sql(env,...plan.counts),sql(env,...plan.rows)]);
  const stats={total:0};
  for(const row of summary.results){stats[row.bucket]=row.n;stats.total+=row.n}
  const documents=page.results.slice(0,40).map(d=>plan.archived?{id:d.id,created_at:d.created_at,name:d.name,client_id:d.client_id,client_name:d.client_name,kind:d.kind,archived_at:d.archived_at,work_period:d.work_period,revision:d.archive_revision,state:d.lifecycle_state}:{...displayDoc(d,u),work_period:d.work_period});
  const last=documents.at(-1);
  return json({stats,documents,next:page.results.length>40?{before:last.created_at,before_id:last.id}:null});
 }
 if(p==='/api/archive'&&m==='GET'){
  accountant(u);const q=url.searchParams,query=q.get('q')||'',client=q.get('client')||'',kind=q.get('kind')||'',status=q.get('status')||'',period=q.get('period')||'',periodScope=q.get('period_scope')||'intake';
  ok(['intake','work','unknown'].includes(periodScope)&&q.getAll('period_scope').length<=1&&!(periodScope==='unknown'&&period),'Alege atribuirea lunii; pentru perioada necunoscută lasă luna necompletată.');
  let match;try{match=archiveMatch(query,u.workspace_id)}catch(e){throw err(400,e.message)}
  const terms=['d.workspace_id=?','c.workspace_id=d.workspace_id'],args=[u.workspace_id];
  if(client){await checkClient(env,u,client);terms.push('d.client_id=?');args.push(client)}
  if(kind){ok(['invoice','receipt','z','bank','other'].includes(kind),'Tip document invalid.');terms.push('d.kind=?');args.push(kind)}
  if(status){ok(['review','approved','exported','rejected'].includes(status),'Stare invalidă.');terms.push('d.status=?');args.push(status)}
  if(periodScope==='unknown')terms.push('('+controlDocumentPeriod('d')+') IS NULL');
  else if(period){ok(validPeriod(period),'Luna dosarului este invalidă.');terms.push(periodScope==='work'?'('+controlDocumentPeriod('d')+')=?':'d.intake_period=?');args.push(period)}
  if(match){terms.push('document_archive_fts MATCH ?');args.push(match)}
  const before=q.get('before')||'',beforeId=q.get('before_id')||'';
  if(before||beforeId){ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(before)&&/^[a-zA-Z0-9_-]{1,80}$/.test(beforeId),'Cursor invalid.');terms.push('(d.created_at<? OR (d.created_at=? AND d.id<?))');args.push(before,before,beforeId)}
  const from=match?'document_archive_fts JOIN documents d ON d.rowid=document_archive_fts.rowid':'documents d';
  const rows=await all(env,"SELECT d.id,d.client_id,c.name AS client_name,d.kind,d.name,d.status,d.source,d.created_at,d.intake_period,d.note,"+controlDocumentPeriod('d')+" AS work_period,CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.number') END AS number,CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.total') END AS total,CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.currency') END AS currency,CASE WHEN json_valid(d.data) THEN json_type(d.data)<>'object' ELSE 1 END AS invalid_data FROM "+from+" JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE "+terms.join(' AND ')+" ORDER BY d.created_at DESC,d.id DESC LIMIT ?",...args,ARCHIVE_PAGE+1);
  const more=rows.length>ARCHIVE_PAGE,page=rows.slice(0,ARCHIVE_PAGE),last=page.at(-1);
  return json({documents:page.map(({number,total,currency,invalid_data,...r})=>({...r,...(invalid_data?{data:null,data_issue:'invalid_json'}:{data:{number,total,currency}})})),next:more?{before:last.created_at,before_id:last.id}:null});
 }
 if(p==='/api/documents'&&m==='GET'){const id=url.searchParams.get('client');let args=[u.workspace_id],where='d.workspace_id=?';if(u.role==='client'||id){const c=await checkClient(env,u,u.role==='client'?u.client_id:id);where+=' AND d.client_id=?';args.push(c.id)}const ds=await all(env,'SELECT d.*,c.name AS client_name FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE '+where+' ORDER BY d.created_at DESC LIMIT 300',...args);return json({documents:ds.map(d=>displayDoc(d,u))})}
 if(p==='/api/documents'&&m==='POST'){const f=await readDocumentUpload(req,err),c=await checkClient(env,u,u.role==='client'?u.client_id:String(f.get('client_id'))),file=f.get('file'),kind=String(f.get('kind'));ok(['invoice','receipt','z','bank','other'].includes(kind),'Tip document invalid.');ok(file instanceof File&&file.size>0&&file.size<=10_000_000,'Fișier necesar, maxim 10 MB.');const taskId=String(f.get('task_id')||'');let task=null;if(taskId){task=await first(env,"SELECT id,kind,period FROM workflow_tasks WHERE id=? AND client_id=? AND workspace_id=? AND kind IS NOT NULL AND status IN ('open','submitted')",taskId,c.id,u.workspace_id);if(!task)throw err(404,'Solicitare indisponibilă.');ok(task.kind===kind,'Tipul documentului nu corespunde solicitării.');}const requestedPeriod=String(f.get('period')||'');if(requestedPeriod)ok(validPeriod(requestedPeriod),'Luna dosarului invalidă.');if(task&&requestedPeriod&&requestedPeriod!==task.period)throw err(400,'Luna nu corespunde solicitării.');const replaced=await replacedDocument(env,{first,err},u,c.id,String(f.get('replaces')||''));if(replaced)ok(replaced.kind===kind,'Trimite același tip de document.');const intakePeriod=replaced?.intake_period||task?.period||requestedPeriod||null;const result=await addDoc(env,u,c,{intakePeriod,bytes:new Uint8Array(await file.arrayBuffer()),name:file.name,kind,rawText:String(f.get('raw_text')??'').slice(0,100000)});if(replaced)result.replaced=await linkReplacement(env,{sql,audit},u,c.id,replaced,result.id);if(task){
 const session=await sha(tokenFrom(req)),stamp=now(),guard="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND (owner.role='accountant' OR (owner.role='client' AND owner.client_id=?)) AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
 const args=[session,u.id,stamp,u.workspace_id,c.id];
 await env.DB.batch([
  sql(env,"INSERT INTO workflow_task_documents(task_id,document_id) SELECT t.id,d.id FROM workflow_tasks t JOIN documents d ON d.id=? AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id AND d.kind=t.kind AND d.intake_period=t.period WHERE t.id=? AND t.workspace_id=? AND t.client_id=? AND t.status IN ('open','submitted') AND "+guard+" ON CONFLICT DO NOTHING",result.id,task.id,u.workspace_id,c.id,...args),
  sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,? ,'' WHERE changes()=1",uuid(),u.workspace_id,u.id,'task.documents_received',task.id),
  sql(env,"UPDATE workflow_tasks SET status='submitted',updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND client_id=? AND status IN ('open','submitted') AND EXISTS(SELECT 1 FROM workflow_task_documents td JOIN documents d ON d.id=td.document_id AND d.workspace_id=workflow_tasks.workspace_id AND d.client_id=workflow_tasks.client_id AND d.kind=workflow_tasks.kind AND d.intake_period=workflow_tasks.period WHERE td.task_id=workflow_tasks.id AND td.document_id=?) AND "+guard,task.id,u.workspace_id,c.id,result.id,...args)
 ]);
 const linked=await first(env,"SELECT td.document_id FROM workflow_task_documents td JOIN workflow_tasks t ON t.id=td.task_id JOIN documents d ON d.id=td.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id AND d.kind=t.kind AND d.intake_period=t.period WHERE t.id=? AND t.workspace_id=? AND t.client_id=? AND t.status IN ('open','submitted') AND td.document_id=?",task.id,u.workspace_id,c.id,result.id);
 result.request_linked=!!linked;
 }return json(result,201)}
 if(p.startsWith('/api/invoice-origins/')){
  const proof=await invoiceOrigins(req,env,u,{accountant,checkDoc,first,err,json,sha,decodeInvoiceZip});if(proof)return proof;
 }
 const dm=p.match(/^\/api\/documents\/([a-f0-9-]+)(?:\/(file|approve|reject))?$/);
 if(dm){const d=await checkDoc(env,u,dm[1]),op=dm[2];if(op==='file'&&m==='GET'){const key=canonicalRecoveryObjectKey('document',d);if(!key||d.object_key!==key)throw err(404,'Original indisponibil.');const f=await env.FILES.get(key);if(!f){await reportMissingOriginal(env,{sql},d);throw err(404,'Original indisponibil. Cabinetul vede incidentul în Integritatea originalelor.');}await recordUsage(env,u.workspace_id,'downloads');return new Response(f.body,{headers:{'Content-Type':d.mime,'Content-Disposition':'attachment; filename*=UTF-8\'\''+encodeURIComponent(d.name),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
 if(m==='GET'){
  const document=displayDoc(d,u);
  if(u.role==='accountant'&&d.source==='upload'){
   const origin=await first(env,'SELECT role,name,client_id FROM users WHERE workspace_id=? AND id=?',u.workspace_id,d.uploader);
   if(origin?.role==='accountant')document.intake_origin={channel:'office',operator:origin.name};
   if(origin?.role==='client'&&origin.client_id===d.client_id)document.intake_origin={channel:'portal'};
  }
  Object.assign(document,await correctionOf(env,{first},d));
  return json({document});
 }accountant(u);if(!documentData(d.data))throw err(409,'Datele documentului sunt indisponibile. Originalul este păstrat; este necesară o procedură separată de recuperare.');if(d.status==='exported')throw err(409,'Document exportat; nu modificați fără proces de corecție.');if(d.kind==='invoice'&&await first(env,'SELECT statement_id FROM bank_links WHERE document_id=? UNION ALL SELECT statement_id FROM bank_allocations WHERE document_id=? LIMIT 1',d.id,d.id))throw err(409,'Factura este asociată sau alocată unui extras. Elimină asocierea în Bancă înainte de a modifica factura.');
 if(op==='reject'&&m==='POST'){const b=await body(),message=clean(b.note,1000);ok(message,'Introduceți motivul vizibil clientului.');let area;try{area=correctionArea(b.area)}catch(e){throw err(400,e.message)}const result=await env.DB.batch([sql(env,"UPDATE documents SET status='rejected',client_correction=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND client_id=? AND status IS ? AND data IS ? AND note IS ? AND raw_text IS ? AND client_correction IS ? AND updated_at IS ? AND bank_revision IS ? AND status!='exported'",message,d.id,u.workspace_id,d.client_id,d.status,d.data,d.note,d.raw_text,d.client_correction,d.updated_at,d.bank_revision),sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",uuid(),u.workspace_id,u.id,'document.rejected',d.id),sql(env,"INSERT INTO document_corrections(document_id,workspace_id,client_id,area) SELECT id,workspace_id,client_id,? FROM documents WHERE id=? AND workspace_id=? AND status='rejected' AND changes()=1 ON CONFLICT(document_id) DO UPDATE SET area=excluded.area,replacement_id=NULL,created_at=CURRENT_TIMESTAMP",area?JSON.stringify(area):null,d.id,u.workspace_id)]);if(!(result[0].meta?.changes??result[0].changes))throw err(409,'Documentul s-a modificat sau a fost arhivat. Reîncarcă lista.');return json({ok:true})}
 if(m==='PATCH'||op==='approve'&&m==='POST'){const b=await body(),data=b.data;ok(data&&typeof data==='object'&&!Array.isArray(data)&&JSON.stringify(data).length<180000,'Date invalide.');const c=await checkClient(env,u,d.client_id);delete data.sagaReceipt;delete data.sagaReceiptDraft;if(d.kind==='receipt'&&documentData(d.data)?.sagaReceiptDraft)data.sagaReceiptDraft=documentData(d.data).sagaReceiptDraft;data.kind=d.kind;const dup=duplicateKey(data),approve=op==='approve';
 if(approve){const issues=d.kind==='invoice'?validateInvoice(data,c):d.kind==='z'?validateZ(data):d.kind==='receipt'?validateReceipt(data):[];if(issues.length)throw err(400,issues.join(' '));if(dup&&['invoice','z'].includes(d.kind)&&await first(env,"SELECT id FROM documents WHERE client_id=? AND duplicate_key=? AND kind=? AND id<>? AND status IN ('approved','exported')",c.id,dup,d.kind,d.id))throw err(409,'Document duplicat (număr și serie). Verificați înainte de aprobare.');ok(b.confirm===true,'Confirmați verificarea originalului.');}
 const editAuditId=uuid(),stmts=[sql(env,"UPDATE documents SET data=?,duplicate_key=?,status=?,note=?,client_correction=NULL,raw_text=COALESCE(?,raw_text),updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND client_id=? AND status IS ? AND data IS ? AND note IS ? AND raw_text IS ? AND client_correction IS ? AND updated_at IS ? AND bank_revision IS ? AND status<>'exported'",JSON.stringify(data),dup,approve?'approved':'review',clean(b.note,1000),typeof b.raw_text==='string'?clean(b.raw_text,100000):null,d.id,u.workspace_id,d.client_id,d.status,d.data,d.note,d.raw_text,d.client_correction,d.updated_at,d.bank_revision),sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",editAuditId,u.workspace_id,u.id,approve?'document.approved':'document.edited',d.id)];
 if(approve&&d.kind==='invoice')for(const l of data.lines)stmts.push(sql(env,'INSERT INTO mappings(workspace_id,client_id,supplier_cui,description,account,deduction) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM audit WHERE id=? AND workspace_id=? AND target=?) ON CONFLICT(client_id,supplier_cui,description) DO UPDATE SET account=excluded.account,deduction=excluded.deduction',u.workspace_id,c.id,cui(data.seller.cui),l.description.toLowerCase().trim(),l.account,l.deduction??'',editAuditId,u.workspace_id,d.id));
 const result=await env.DB.batch(stmts).catch(error=>{if(String(error.message).includes('invoice_origin_already_approved'))throw err(409,'Factura din cealaltă sursă a fost deja aprobată. Verifică originalele.');throw error});if(!(result[0].meta?.changes??result[0].changes))throw err(409,'Documentul s-a modificat sau a fost arhivat. Reîncarcă lista.');return json({ok:true})}}
 if(p==='/api/z-summary'&&m==='GET'){accountant(u);const c=await checkClient(env,u,url.searchParams.get('client'));const period=url.searchParams.get('period');if(period)ok(validPeriod(period),'Lună invalidă.');const damaged=await first(env,"SELECT id FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='z' AND d.status='approved' AND CASE WHEN json_valid(d.data) THEN json_type(d.data)<>'object' ELSE 1 END LIMIT 1",u.workspace_id,c.id);if(damaged)throw err(409,'Un raport Z aprobat are date indisponibile; centralizatorul nu a fost creat.');const ds=await all(env,"SELECT d.data,d.note,c.name AS client_name,c.cui AS client_cui FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.client_id=? AND d.kind='z' AND d.status='approved'"+(period?" AND substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,1,7)=?":'')+" ORDER BY CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,d.created_at",u.workspace_id,c.id,...(period?[period]:[]));if(!ds.length)throw err(404,'Nu există rapoarte Z aprobate.');const csv=zSummaryCSV(ds.map(d=>({...d,data:JSON.parse(d.data)})));return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="Raport-Z-'+c.cui+'.csv"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
 if(p==='/api/exports'&&m==='GET'){accountant(u);return json({exports:await all(env,`SELECT e.id,e.client_id,e.created_at,e.document_ids,e.saga_state,e.saga_sent_at,c.name AS client_name,attempt.started_at,attempt.retry_at,attempt.http_status,actor.name AS started_by,(SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM json_each(r.result_json) z WHERE json_extract(z.value,'$.state') IS NOT 'matched') THEN 1 ELSE 0 END FROM export_evidence_reviews r WHERE r.export_id=e.id AND r.workspace_id=e.workspace_id AND r.client_id=e.client_id ORDER BY r.version_no DESC LIMIT 1) AS manual_match FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id LEFT JOIN saga_import_attempts attempt ON attempt.workspace_id=e.workspace_id AND attempt.export_id=e.id LEFT JOIN users actor ON actor.id=attempt.actor AND actor.workspace_id=e.workspace_id WHERE e.workspace_id=? ORDER BY e.created_at DESC,e.id DESC LIMIT 50`,u.workspace_id)})}
 if(p==='/api/exports/preview'&&m==='GET'){
  accountant(u);
  const q=url.searchParams,c=await checkClient(env,u,q.get('client')),period=q.get('period'),end=q.get('end')??period,page=Number(q.get('page')||0);
  ok(validPeriod(period)&&validPeriod(end)&&end>=period&&Number.isSafeInteger(page)&&page>=0&&page<=100000,'Lună sau pagină invalidă.');
  const rows=await all(env,...invoiceQuery(u.workspace_id,c.id,period,null,page,end));
  return json({items:await invoicePreview(rows.slice(0,100),c,[period,end],{sha,validateInvoice,cui}),more:rows.length>100});
 }
 if(p==='/api/exports'&&m==='POST'){
  accountant(u);const b=await body(),c=await checkClient(env,u,b.client_id),versions=selectionMap(b.items);
  ok(b.confirm===true,'Confirmați exportul.');
  const end=b.end===undefined?b.period:b.end;
  if(!validPeriod(b.period)||!validPeriod(end)||end<b.period||end!==b.period&&b.confirmRange!==true||!versions)throw err(409,'Deschide luna și confirmă între 1 și 100 de facturi din previzualizare.');
  return json(await createExport(env,u,c,b.period,end,versions));
 }
 const em=p.match(/^\/api\/exports\/([a-f0-9-]+)$/);if(em&&m==='GET'){accountant(u);const e=await first(env,'SELECT e.*,c.cui FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id WHERE e.id=? AND e.workspace_id=?',em[1],u.workspace_id);if(!e)throw err(404,'Export inexistent.');const key=canonicalRecoveryObjectKey('export',e);if(!key||e.object_key!==key)throw err(404,'Fișier export indisponibil.');const o=await env.FILES.get(key);if(!o)throw err(404,'Fișier export indisponibil.');return new Response(o.body,{headers:{'Content-Type':'application/xml','Content-Disposition':'attachment; filename="F_'+e.cui+'_multiple_'+e.created_at.slice(0,10).replaceAll('-','')+'.xml"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
 if(p==='/api/integrations/status'&&m==='GET'){
  accountant(u);const checks=await all(env,`SELECT x.client_id,x.provider,x.state,x.http_status,x.message,x.checked_at,CASE WHEN x.provider='anaf' THEN (SELECT max(json_extract(r.report,'$.lastComplete')) FROM anaf_sync_reports r WHERE r.workspace_id=x.workspace_id AND r.client_id=x.client_id AND json_extract(r.report,'$.cui')=c.cui) END AS synced_at,c.name AS client_name FROM integration_checks x JOIN clients c ON c.id=x.client_id AND c.workspace_id=x.workspace_id WHERE x.workspace_id=? ORDER BY x.checked_at DESC`,u.workspace_id);
  // Only local metadata for actual saved connections. No key, token, certificate,
  // external lookups or document data are returned here; firm scope is explicit.
  const external=isPilot(u)?[]:await all(env,"SELECT x.client_id,x.provider,x.state,x.checked_at,c.name AS client_name FROM external_connections x JOIN clients c ON c.id=x.client_id AND c.workspace_id=x.workspace_id WHERE x.workspace_id=? ORDER BY c.name,x.provider",u.workspace_id);
  const transport=!isPilot(u)&&env.ANAF_ETRANSPORT_ENABLED==='true'?await all(env,"SELECT g.client_id,'etransport' AS provider,g.state,g.environment,g.authorized_at AS checked_at,c.name AS client_name FROM anaf_transport_grants g JOIN anaf_transport_apps a ON a.workspace_id=g.workspace_id AND a.revision=g.app_revision JOIN clients c ON c.id=g.client_id AND c.workspace_id=g.workspace_id AND c.cui=g.company_cui WHERE g.workspace_id=? AND (g.environment='test' OR ?='true') ORDER BY c.name",u.workspace_id,env.ANAF_ETRANSPORT_PROD_ENABLED??''): [];
  const sorted=isPilot(u)?[]:await all(env,"SELECT l.client_id,'sorted' AS provider,l.state,c.name AS client_name FROM sorted_bridge_links l JOIN clients c ON c.id=l.client_id AND c.workspace_id=l.workspace_id WHERE l.workspace_id=? AND l.owner_id=? AND l.state='connected' AND l.token_expires>? ORDER BY c.name",u.workspace_id,u.id,now());
  return json({viesReadEnabled:viesReadEnabled(env,u),checks,savedConnections:[...external,...transport,...sorted.map(c=>({...c,real_enabled:env.HARVEST_SORTED_REAL_SYNC_ENABLED==='true'}))]});
 }
 if(p==='/api/registry/history'&&m==='GET'){
  accountant(u);const c=await checkClient(env,u,url.searchParams.get('client'));
  return json({items:await all(env,'SELECT operation_date,checked_at,outcome,vat,inactive FROM registry_observations WHERE workspace_id=? AND client_id=? AND cui=? ORDER BY checked_at DESC,rowid DESC LIMIT 20',u.workspace_id,c.id,c.cui)});
 }
 if(p==='/api/registry/check'&&m==='POST'){
  accountant(u);await limit(req,env,'registry-check');const b=await body(),c=await checkClient(env,u,b.client_id);
  const date=b.date??accountingDay();
  await registryGate(env);const x=await observeRegistry(c,date,lookupCompany);
  const state=x.outcome==='found'?'verified':'failed',event=uuid();
  const [saved]=await env.DB.batch([
   sql(env,`INSERT INTO registry_observations(id,workspace_id,client_id,cui,operation_date,outcome,vat,inactive,actor)
    SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=? AND cui=?)`,
    event,u.workspace_id,c.id,c.cui,date,x.outcome,x.vat,x.inactive,u.id,u.workspace_id,c.id,c.cui),
   sql(env,`INSERT INTO integration_checks(workspace_id,client_id,provider,state,http_status,message)
    SELECT ?,?,'registry',?,?,? WHERE changes()=1
    ON CONFLICT(workspace_id,client_id,provider) DO UPDATE SET state=excluded.state,http_status=excluded.http_status,message=excluded.message,checked_at=CURRENT_TIMESTAMP`,
    u.workspace_id,c.id,state,x.httpStatus,x.message),
   sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'registry.checked',?,? WHERE changes()=1",uuid(),u.workspace_id,u.id,c.id,x.outcome)
  ]);
  if(!saved.meta.changes)throw err(409,'Firma s-a modificat. Repetă verificarea.');
  return json({...x,state});
 }
 const anafLink=await handleAnafLinkOwner(req,env,u,{...helpers,audit,anafConfig});if(anafLink)return anafLink;
 const anafAuto=await handleAnafAuto(req,env,u,{...helpers,audit});if(anafAuto)return anafAuto;
 if(p==='/api/anaf/config'&&m==='POST'){
  accountant(u);await limit(req,env,'anaf-config');const b=await body(),clientId=String(b.client_id??'').trim(),clientSecret=String(b.client_secret??'').trim();
  ok(encryptionReady(env),'Criptarea nu este configurată.');ok(validCredential(clientId)&&validCredential(clientSecret),'Introdu client ID și client secret generate de ANAF.');
  const revision=uuid(),redirectUri=callbackUrl(url.origin),encrypted=await crypt(env,'encrypt',{clientId,clientSecret,redirectUri});
  await env.DB.batch([sql(env,'INSERT INTO anaf_apps(workspace_id,encrypted,revision) VALUES(?,?,?) ON CONFLICT(workspace_id) DO UPDATE SET encrypted=excluded.encrypted,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP',u.workspace_id,encrypted,revision),sql(env,'DELETE FROM anaf_connections WHERE workspace_id=?',u.workspace_id),sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='anaf'",u.workspace_id),sql(env,'DELETE FROM oauth_states WHERE user_id IN (SELECT id FROM users WHERE workspace_id=?)',u.workspace_id),sql(env,'DELETE FROM anaf_auth_attempts WHERE workspace_id=?',u.workspace_id),sql(env,'DELETE FROM anaf_authorization_links WHERE workspace_id=?',u.workspace_id),audit(env,u,'anaf.config_saved',u.workspace_id)]);
  return json({ok:true,redirectUri});
 }
 if(p==='/api/anaf/config/remove'&&m==='POST'){accountant(u);await env.DB.batch([sql(env,'DELETE FROM anaf_apps WHERE workspace_id=?',u.workspace_id),sql(env,'DELETE FROM anaf_connections WHERE workspace_id=?',u.workspace_id),sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='anaf'",u.workspace_id),sql(env,'DELETE FROM oauth_states WHERE user_id IN (SELECT id FROM users WHERE workspace_id=?)',u.workspace_id),sql(env,'DELETE FROM anaf_auth_attempts WHERE workspace_id=?',u.workspace_id),sql(env,'DELETE FROM anaf_authorization_links WHERE workspace_id=?',u.workspace_id),audit(env,u,'anaf.config_removed',u.workspace_id)]);return json({ok:true})}
 if(p==='/api/anaf/check'&&m==='POST'){
  accountant(u);await limit(req,env,'anaf-check');const b=await body(),c=await checkClient(env,u,b.client_id);
  const cfg=await anafConfig(env,u),pin={revision:cfg?.revision};
  const check={db:env.DB,stmt:(...args)=>sql(env,...args),workspace:u.workspace_id,user:u.id,event:uuid(),client:c,pin};
  try{
   if(!cfg)throw err(409,'Configurează și autorizează ANAF.');
   // ANAF's demo endpoint only helps to separate token from mandate problems.
   // Its availability or wording never decides access to e-Factura.
   try{const hello=await anafRequest(env,u,ANAF_HELLO,{name:'Harvest'},pin);await hello.body?.cancel().catch(()=>{})}
   catch(e){if(e.accessChanged||e.httpStatus===401)throw e}
   await readAnafMessages(await anafFetch(env,u,'listaMesajeFactura',{zile:'1',cif:c.cui},pin));
  }catch(e){
   if(e.accessChanged)throw e;
   const x=checkError(e);
   if(!pin.encrypted)return json({state:'failed',httpStatus:x.httpStatus,message:x.message});
   return json(await saveAccessCheck(check,'failed',x.httpStatus,x.message));
  }
  return json(await saveAccessCheck(check,'verified',200,'OAuth · e-Factura · producție · citire listă pentru CUI '+c.cui+'. Nu s-au importat documente.'));
 }
 if(p==='/api/saga/check'&&m==='POST'){
  accountant(u);await limit(req,env,'saga-check');const b=await body(),c=await checkClient(env,u,b.client_id),account=String(b.account??'').trim(),day=String(b.date||accountingDay()),side=String(b.side||'D');
  ok(/^[0-9.]{1,25}$/.test(account)&&validDueDate(day)&&['D','C'].includes(side),'Alege cont contabil, dată și tip sold.');
  const initial=await first(env,'SELECT state,encrypted FROM saga_connections WHERE workspace_id=?',u.workspace_id);if(!initial||initial.state!=='ready')throw err(409,'Configurează sau reautorizează cheia SAGA WEB.');
  const lock=await first(env,"UPDATE saga_connections SET state='sending',updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND state='ready' AND encrypted=? RETURNING updated_at",u.workspace_id,initial.encrypted);if(!lock)throw err(409,'O altă operațiune SAGA este în curs.');
  let result;try{const credential=await crypt(env,'decrypt',initial.encrypted);result=await checkSagaRead({key:credential.key,company:c.cui,account,date:day.split('-').reverse().join('.'),side})}catch{result={verified:false,httpStatus:0,token:null,reauthorize:true}}
  const encrypted=result.token?await crypt(env,'encrypt',{key:result.token}):initial.encrypted;
  const message=result.verified?'SAGA a confirmat citirea soldului pentru firma selectată. Nicio sumă nu a fost salvată.':result.httpStatus===401||result.httpStatus===403?'Cheia sau accesul la firmă a fost refuzat de SAGA.':result.httpStatus===429?'SAGA limitează apelurile. Reîncearcă mai târziu.':result.httpStatus===400?'Verifică dacă firma și contul selectat există în SAGA.':result.httpStatus?'SAGA nu a confirmat citirea soldului (HTTP '+result.httpStatus+').':'Conexiunea nu a putut fi verificată. Verifică cheia înainte de reîncercare.';
  const state=result.verified?'verified':'failed';
  const [saved]=await env.DB.batch([
   sql(env,"UPDATE saga_connections SET state=?,encrypted=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND state='sending' AND encrypted=? AND updated_at=?",result.reauthorize?'reauthorize':'ready',encrypted,u.workspace_id,initial.encrypted,lock.updated_at),
   sql(env,`INSERT INTO integration_checks(workspace_id,client_id,provider,state,http_status,message)
    SELECT ?,?,'saga',?,?,? WHERE changes()=1
    ON CONFLICT(workspace_id,client_id,provider) DO UPDATE SET state=excluded.state,http_status=excluded.http_status,message=excluded.message,checked_at=CURRENT_TIMESTAMP`,
    u.workspace_id,c.id,state,result.httpStatus||null,message),
   sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'saga.checked',?,? WHERE changes()=1",uuid(),u.workspace_id,u.id,c.id,state)
  ]);
  if(!saved.meta.changes)throw err(409,'Verificarea a fost întreruptă. Reîncarcă starea SAGA.');
  return json({state,httpStatus:result.httpStatus||null,message});
 }
 if(p==='/api/saga/interrupt'&&m==='POST'){
  accountant(u);const b=await body();
  ok(b.confirm===true&&typeof b.started==='string','Confirmă verificarea în SAGA.');
  const changed=await interruptTransfer({db:env.DB,stmt:(...args)=>sql(env,...args),workspace:u.workspace_id,user:u.id},b.started,uuid());
  if(!changed)throw err(409,'Operațiunea s-a schimbat sau este încă în termen.');
  return json({state:'reauthorize'});
 }
 if(p==='/api/saga/status'&&m==='GET'){accountant(u);const s=await first(env,"SELECT state,updated_at,updated_at<=datetime('now','-10 minutes') AS stale,(SELECT MAX(retry_at) FROM saga_import_attempts a WHERE a.workspace_id=saga_connections.workspace_id AND retry_at>unixepoch()) AS retry_at FROM saga_connections WHERE workspace_id=?",u.workspace_id);return json({retryAt:s?.retry_at??null,interrupted:s?.state==='sending'&&s.stale===1,configured:!!env.TOKEN_ENCRYPTION_KEY&&env.TOKEN_ENCRYPTION_KEY.length>=32,connected:!!s,state:s?.state??'not_connected',updated_at:s?.updated_at??null,readbackEnabled:sagaReadbackEnabled(env,u)})}
 if(p==='/api/saga/connect'&&m==='POST'){accountant(u);await limit(req,env,'saga-config');const b=await body(),key=String(b.key??'').trim();ok(key.length>=10&&key.length<=4096&&/^[\x21-\x7E]+$/.test(key),'Introduceți cheia API generată în SAGA WEB.');const saved=await first(env,"INSERT INTO saga_connections(workspace_id,encrypted,state) VALUES(?,?,'ready') ON CONFLICT(workspace_id) DO UPDATE SET encrypted=excluded.encrypted,state='ready',updated_at=CURRENT_TIMESTAMP WHERE saga_connections.state!='sending' RETURNING workspace_id",u.workspace_id,await crypt(env,'encrypt',{key}));if(!saved)throw err(409,'O operațiune SAGA este în curs.');await env.DB.batch([sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='saga'",u.workspace_id),audit(env,u,'saga.key_saved',u.workspace_id)]);return json({ok:true})}
 if(p==='/api/saga/disconnect'&&m==='POST'){accountant(u);const removed=await first(env,"DELETE FROM saga_connections WHERE workspace_id=? AND state!='sending' RETURNING workspace_id",u.workspace_id);if(!removed&&await first(env,'SELECT workspace_id FROM saga_connections WHERE workspace_id=?',u.workspace_id))throw err(409,'Verifică mai întâi operațiunea în curs.');await env.DB.batch([sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='saga'",u.workspace_id),audit(env,u,'saga.disconnected',u.workspace_id)]);return json({ok:true})}
 const sm=p.match(/^\/api\/exports\/([a-f0-9-]+)\/saga$/);
 if(sm&&m==='POST'){accountant(u);const b=await body();ok(b.confirm===true,'Confirmați trimiterea lotului către SAGA WEB, fără import automat.');const e=await first(env,'SELECT e.*,c.cui FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id WHERE e.id=? AND e.workspace_id=?',sm[1],u.workspace_id);if(!e)throw err(404,'Export inexistent.');const key=canonicalRecoveryObjectKey('export',e);if(!key||e.object_key!==key)throw err(404,'Fișier export indisponibil.');if(e.saga_state!=='not_sent')throw err(409,'Lotul a fost deja încercat. Verificați modulul Import date în SAGA; nu retrimiteți automat.');
 const s=await first(env,'SELECT state,encrypted FROM saga_connections WHERE workspace_id=?',u.workspace_id);if(!s||s.state!=='ready')throw err(409,'Conectați sau reautorizați SAGA WEB.');const credential=await crypt(env,'decrypt',s.encrypted),o=await env.FILES.get(key);if(!o)throw err(404,'Fișier export indisponibil.');const xml=await o.text(),filename='F_'+e.cui+'_multiple_'+e.created_at.slice(0,10).replaceAll('-','')+'.xml';
 const transfer={db:env.DB,stmt:(...args)=>sql(env,...args),workspace:u.workspace_id,user:u.id,id:e.id,encrypted:s.encrypted};
 if(!await claimTransfer(transfer))throw err(409,'Lot încercat, verificat manual sau acces temporar limitat. Consultă istoricul SAGA.');
 let result;try{result=await submitSagaBatch({key:credential.key,company:e.cui,filename,xml});}catch{result={state:'unknown',httpStatus:0,token:null,reauthorize:true}}
 const newEncrypted=result.token?await crypt(env,'encrypt',{key:result.token}):s.encrypted;
 if(!await finishTransfer(transfer,newEncrypted,result,uuid()))throw err(409,'Starea operațiunii s-a schimbat. Verifică istoricul și Import date în SAGA înainte de orice altă acțiune.');
 return json({state:result.state,httpStatus:result.httpStatus,retryAfter:result.retryAfter??null});}
 if(p==='/api/anaf/status'&&m==='GET'){
  accountant(u);const cfg=await anafConfig(env,u),c=cfg?await first(env,'SELECT updated_at FROM anaf_connections WHERE workspace_id=? AND app_revision=?',u.workspace_id,cfg.revision):null;
  const lastAuthorizationAttempt=cfg?await first(env,'SELECT stage,reason,provider_error,http_status,started_at,updated_at FROM anaf_auth_attempts WHERE workspace_id=? AND app_revision=?',u.workspace_id,cfg.revision):null;
  return json({configured:!!cfg,connected:!!c,source:cfg?.source??null,callback:callbackUrl(url.origin),callbackMatches:!cfg||cfg.redirectUri===callbackUrl(url.origin),encryptionReady:encryptionReady(env),lastAuthorized:c?.updated_at??null,link:cfg?await first(env,'SELECT stage,reason,provider_error,http_status,expires,created_at,updated_at FROM anaf_authorization_links WHERE workspace_id=? AND app_revision=?',u.workspace_id,cfg.revision):null,lastAuthorizationAttempt});
 }
 if(p==='/api/anaf/connect'&&m==='POST'){
  accountant(u);await limit(req,env,'anaf-connect');const cfg=await anafConfig(env,u);ok(cfg,'Înregistrează aplicația Harvest la ANAF și salvează credențialele OAuth.');ok(cfg.redirectUri===callbackUrl(url.origin),'Adresa de revenire s-a schimbat. Actualizează aplicația ANAF și salvează din nou credențialele.');
  const state=rand(),stateHash=await sha(state),sessionHash=await sha(tokenFrom(req));
  await env.DB.batch([sql(env,'DELETE FROM oauth_states WHERE user_id=? OR expires<=?',u.id,now()),sql(env,'INSERT INTO oauth_states(hash,user_id,expires,app_revision,session_hash) VALUES(?,?,?,?,?)',stateHash,u.id,now()+1800,cfg.revision,sessionHash),sql(env,"INSERT INTO anaf_auth_attempts(workspace_id,user_id,app_revision,state_hash,session_hash,stage) VALUES(?,?,?,?,?,'started') ON CONFLICT(workspace_id) DO UPDATE SET user_id=excluded.user_id,app_revision=excluded.app_revision,state_hash=excluded.state_hash,session_hash=excluded.session_hash,stage='started',reason=NULL,provider_error=NULL,http_status=NULL,started_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP",u.workspace_id,u.id,cfg.revision,stateHash,sessionHash)]);
  return json({url:authorizeUrl(cfg,state)});
 }
 if(p==='/api/anaf/callback'&&m==='GET'){
  accountant(u);const cfg=await anafConfig(env,u),sessionHash=await sha(tokenFrom(req)),q=url.searchParams;
  const fail=async(reason,providerError=null,httpStatus=null,matchState=null)=>{
   if(cfg)try{await run(env,"UPDATE anaf_auth_attempts SET stage=?,reason=?,provider_error=?,http_status=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND user_id=? AND app_revision=? AND session_hash=? AND stage='started'"+(matchState?' AND state_hash=?':''),matchState?'failed':'started',reason,safeAnafOAuthError(providerError),Number.isInteger(httpStatus)&&httpStatus>=400&&httpStatus<=599?httpStatus:null,u.workspace_id,u.id,cfg.revision,sessionHash,...(matchState?[matchState]:[]))}catch{}
   return Response.redirect(url.origin+'/#connections-error',303);
  };
  if(!cfg)return fail('config_changed');
  if(cfg.redirectUri!==callbackUrl(url.origin))return fail('callback_mismatch');
  if(['state','code','error'].some(k=>q.getAll(k).length>1))return fail('bad_callback');
  const rawState=q.get('state'),incomingError=safeAnafOAuthError(q.get('error'));
  if(!rawState)return fail('state_missing',incomingError);
  if(!/^[a-f0-9]{64}$/.test(rawState))return fail('state_invalid',incomingError);
  const stateHash=await sha(rawState);
  const stored=await first(env,'SELECT app_revision,session_hash,expires FROM oauth_states WHERE hash=? AND user_id=?',stateHash,u.id);
  if(!stored)return fail('state_invalid',incomingError);if(stored.expires<=now())return fail('state_invalid',incomingError,null,stateHash);
  if(stored.session_hash!==sessionHash)return fail('state_session',incomingError,null,stateHash);
  if(stored.app_revision!==cfg.revision)return fail('config_changed',incomingError,null,stateHash);
  const state=await first(env,'DELETE FROM oauth_states WHERE hash=? AND user_id=? AND expires>? AND app_revision=? AND session_hash=? RETURNING app_revision',stateHash,u.id,now(),cfg.revision,sessionHash);
  if(!state)return fail('state_invalid',incomingError,null,stateHash);
  if(q.has('error'))return fail('callback_error',incomingError,null,stateHash);
  const code=q.get('code');if(!code||code.length>8192)return fail('code_missing',null,null,stateHash);
  let t;try{t=await tokenRequest(cfg,{grant_type:'authorization_code',code,redirect_uri:cfg.redirectUri})}catch(e){return fail(e.anafAuthReason||'token_network',e.providerError,e.httpStatus,stateHash)}
  try{
   const fresh=await first(env,"SELECT 1 ok FROM anaf_auth_attempts a JOIN sessions s ON s.hash=a.session_hash AND s.user_id=a.user_id WHERE a.workspace_id=? AND a.user_id=? AND a.state_hash=? AND a.session_hash=? AND a.app_revision=? AND a.stage='started' AND s.expires>?",u.workspace_id,u.id,stateHash,sessionHash,cfg.revision,now());
   if(!fresh)return fail('config_changed',null,null,stateHash);
   await saveToken(env,u,t,cfg,false,{stateHash,sessionHash});
   await env.DB.batch([sql(env,"UPDATE anaf_auth_attempts SET stage='authorized',reason=NULL,provider_error=NULL,http_status=NULL,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND user_id=? AND state_hash=? AND session_hash=? AND app_revision=?",u.workspace_id,u.id,stateHash,sessionHash,cfg.revision),sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='anaf'",u.workspace_id),audit(env,u,'anaf.authorized',u.workspace_id)]);
   return Response.redirect(url.origin+'/#connections',303);
  }catch{return fail('save_failed',null,null,stateHash)}
 }
 if(p==='/api/anaf/disconnect'&&m==='POST'){accountant(u);await env.DB.batch([sql(env,'DELETE FROM anaf_connections WHERE workspace_id=?',u.workspace_id),sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='anaf'",u.workspace_id),sql(env,'DELETE FROM oauth_states WHERE user_id IN (SELECT id FROM users WHERE workspace_id=?)',u.workspace_id),sql(env,'DELETE FROM anaf_auth_attempts WHERE workspace_id=?',u.workspace_id),sql(env,'DELETE FROM anaf_authorization_links WHERE workspace_id=?',u.workspace_id),audit(env,u,'anaf.disconnected',u.workspace_id)]);return json({ok:true})}
 if((p==='/api/anaf/sync'&&m==='POST')||(p==='/api/anaf/sync-report'&&m==='GET')){
  accountant(u);
  const b=m==='GET'?Object.fromEntries(url.searchParams):await body();
  const c=await checkClient(env,u,b.client_id),days=Number(b.days??30),cfg=await anafConfig(env,u);
  ok(Number.isInteger(days)&&days>=1&&days<=SPV_MAX_DAYS,'Interval ANAF invalid.');
  ok(!b.retry||Array.isArray(b.retry)&&b.retry.length>0&&b.retry.length<=20&&b.retry.every(id=>typeof id==='string'&&/^\d{1,40}$/.test(id)),'Selecție de erori invalidă.');
  if(!cfg)throw err(409,'Configurează accesul ANAF.');
  if(m==='GET'){
   const prior=await first(env,'SELECT report FROM anaf_sync_reports WHERE workspace_id=? AND client_id=? AND days=? AND revision=?',u.workspace_id,c.id,days,cfg.revision);
   return json({report:prior?reportView(JSON.parse(prior.report)):null});
  }
  return json(await importInvoices(env,u,c,days,cfg,b.retry));
 }
 const ocrPreview=await handleDocumentOcrPreviews(req,env,u,helpers);if(ocrPreview)return ocrPreview;
 const companyWorkspace=await handleCompanyWorkspace(req,env,u,helpers);if(companyWorkspace)return companyWorkspace;
 const ownActivity=await handleAccountantActivity(req,env,u,helpers);if(ownActivity)return ownActivity;
 const activity=await handleAuditView(req,env,u,helpers);if(activity)return activity;
 throw err(404,'Endpoint inexistent.');
}
export default {
 async scheduled(event,env){
  // The second copy of new originals comes first and runs all day; everything else belongs to the night.
  try{const r=await runOriginalCopies(env,{all,first,run,now});if(r?.failed)throw Error('copies failed')}
  catch(e){const code=await recordFailure(env,new Request('https://harvest.invalid/api/originals/copies',{method:'POST'}),e);console.error('Harvest scheduled run failed',code,e.name)}
  if(event?.cron==='*/15 5-23 * * *')return;
  // Public sources first: they are shared by all cabinets and take one tick each.
  try{if(await runPlatformJobs(env,{all,first,sql,run,now}))return}
  catch(e){const code=await recordFailure(env,new Request('https://harvest.invalid/api/platform/jobs',{method:'POST'}),e);console.error('Harvest scheduled run failed',code,e.name)}
  try{await runAnafAuto(env,{all,first,sql,run,now,uuid,audit},async(u,c)=>{const cfg=await anafConfig(env,u);if(!cfg)throw err(409,'Configurează accesul ANAF.');return importInvoices(env,u,c,AUTO_DAYS,cfg)})}
  catch(e){const code=await recordFailure(env,new Request('https://harvest.invalid/api/anaf/auto',{method:'POST'}),e);console.error('Harvest scheduled run failed',code,e.name)}
 },
 async email(message,env){await receiveMailForward(message,env)},
 async fetch(req,env){
  try{return await route(req,env)}
  catch(e){
   if(e.status)return json({error:e.message},e.status);
   const code=await recordFailure(env,req,e);console.error('Harvest request failed',code,e.name);
   return json({error:'Operațiunea a eșuat. Reîncearcă; dacă se repetă, comunică administratorului codul '+code+'.',support_code:code},500);
  }
 }
};
