// Only these event codes and static Romanian descriptions are public.
export const AUDIT_CATEGORIES=Object.freeze({
 "security": "Securitate cont",
 "access": "Cabinet și acces",
 "documents": "Documente și rapoarte",
 "workflow": "Sarcini și dosare",
 "bank": "Bancă și reconciliere",
 "integrations": "Conexiuni externe",
 "other": "Alte operațiuni"
});
export const AUDIT_CATALOG=Object.freeze({
 'practice_projects.project_created':{label:'Proiect privat creat',category:'workflow'},
 'practice_projects.project_updated':{label:'Proiect privat modificat',category:'workflow'},
 'practice_projects.project_archived':{label:'Proiect privat arhivat',category:'workflow'},
 'practice_projects.template_created':{label:'Model de pași creat',category:'workflow'},
 'practice_projects.template_updated':{label:'Model de pași modificat',category:'workflow'},
 'practice_projects.template_archived':{label:'Model de pași arhivat',category:'workflow'},
 'practice_projects.instantiated':{label:'Jaloane private pregătite',category:'workflow'},
 'practice_projects.step_reviewed':{label:'Stare jalon consemnată',category:'workflow'},
 'projectbudget.created':{label:'Buget proiect salvat',category:'workflow'},
 'projectbudget.updated':{label:'Buget proiect corectat',category:'workflow'},
 'projectbudget.archived':{label:'Buget proiect arhivat',category:'workflow'},
 'monthlyquality.created':{label:'Revizuire lunară consemnată',category:'workflow'},
 'monthlyquality.updated':{label:'Revizuire lunară actualizată',category:'workflow'},
 'monthlyquality.archived':{label:'Revizuire lunară arhivată',category:'workflow'},
 'commercial_work.created':{label:'Fișă comercială de lucru creată',category:'documents'},
 'commercial_work.fulfill':{label:'Livrare declarată înregistrată',category:'documents'},
 'commercial_work.reverse':{label:'Livrare declarată corectată',category:'documents'},
 'commercial_work.archive':{label:'Fișă comercială de lucru arhivată',category:'documents'},
 'paymentproposal.created':{label:'Propunere de plată salvată',category:'bank'},
 'paymentproposal.reviewed':{label:'Propunere de plată revizuită',category:'bank'},
 'paymentproposal.cancelled':{label:'Propunere de plată anulată',category:'bank'},
 'prospect.created':{label:'Relație prospect salvată',category:'workflow'},
 'prospect.updated':{label:'Relație prospect corectată',category:'workflow'},
 'prospect.cancelled':{label:'Relație prospect închisă',category:'workflow'},
 'installmentplan.created':{label:'Plan de tranșe salvat',category:'workflow'},
 'installmentplan.updated':{label:'Plan de tranșe corectat',category:'workflow'},
 'installmentplan.archived':{label:'Plan de tranșe anulat',category:'workflow'},
 'cashforecast.created':{label:'Scenariu de numerar salvat',category:'bank'},
 'cashforecast.updated':{label:'Scenariu de numerar corectat',category:'bank'},
 'cashforecast.archived':{label:'Scenariu de numerar anulat',category:'bank'},
 'finance_review.created':{label:'Comparație financiară salvată',category:'bank'},
 'finance_review.reviewed':{label:'Comparație financiară verificată',category:'bank'},
 'finance_review.reopened':{label:'Comparație financiară redeschisă',category:'bank'},
 'finance_review.cancelled':{label:'Comparație financiară anulată',category:'bank'},
 'stocklot.created':{label:'Observație lot salvată',category:'documents'},
 'stocklot.updated':{label:'Observație lot corectată',category:'documents'},
 'stocklot.archived':{label:'Observație lot anulată',category:'documents'},
 'landedcost.created':{label:'Repartizare costuri accesorii salvată',category:'documents'},
 'landedcost.updated':{label:'Repartizare costuri accesorii corectată',category:'documents'},
 'landedcost.archived':{label:'Repartizare costuri accesorii anulată',category:'documents'},
 'asset.evidence_recorded':{label:'Observație bun sau vehicul înregistrată',category:'documents'},
 'asset.evidence_reversed':{label:'Observație bun sau vehicul corectată',category:'documents'},
 'procurement.offer_created':{label:'Ofertă furnizor înregistrată',category:'documents'},
 'procurement.commitment_created':{label:'Angajament de cumpărare salvat',category:'documents'},
 'procurement.receipt_added':{label:'Recepție declarată adăugată',category:'documents'},
 'procurement.bill_matched':{label:'Poziție factură verificată în aprovizionare',category:'documents'},
 'procurement.reversed':{label:'Dovadă aprovizionare corectată',category:'documents'},
 'procurement.cancelled':{label:'Angajament de cumpărare anulat',category:'documents'},
 'workspace.preset_changed':{label:'Șablonul spațiului schimbat',category:'access'},
 'saft_validation_evidence.created':{label:'Observație validator D406 consemnată',category:'documents'},
 'payment_instrument.created':{label:'Instrument de plată declarat salvat',category:'workflow'},
 'payment_instrument.revised':{label:'Instrument de plată declarat revizuit',category:'workflow'},
 'document_security_review.created':{label:'Observație securitate document salvată',category:'workflow'},
 'document_security_review.revised':{label:'Observație securitate document revizuită',category:'workflow'},
 'production_variance.created':{label:'Abatere producție declarată salvată',category:'workflow'},
 'production_variance.corrected':{label:'Abatere producție declarată corectată',category:'workflow'},
 'production_variance.reopened':{label:'Abatere producție redeschisă',category:'workflow'},
 'production_variance.reviewed':{label:'Abatere producție revizuită',category:'workflow'},
 'production_variance.acknowledged':{label:'Excepție producție consemnată',category:'workflow'},
 'production_variance.cancelled':{label:'Abatere producție anulată',category:'workflow'},
 'product_contribution.created':{label:'Contribuție produs declarată salvată',category:'workflow'},
 'product_contribution.corrected':{label:'Contribuție produs corectată',category:'workflow'},
 'product_contribution.reopened':{label:'Contribuție produs redeschisă',category:'workflow'},
 'product_contribution.reviewed':{label:'Contribuție produs revizuită',category:'workflow'},
 'product_contribution.acknowledged':{label:'Excepție contribuție consemnată',category:'workflow'},
 'product_contribution.cancelled':{label:'Contribuție produs anulată',category:'workflow'},
 'payroll_variable.created':{label:'Input salarial variabil salvat',category:'workflow'},
 'payroll_variable.revised':{label:'Input salarial variabil revizuit',category:'workflow'},
 'payroll_variable.handoff_created':{label:'Fotografie input salarial variabil salvată',category:'workflow'},
 'private_client_digest.created':{label:'Digest privat client salvat',category:'workflow'},
 'private_client_digest.revised':{label:'Digest privat client revizuit',category:'workflow'},
 'receivable_followup.created':{label:'Caz urmărire creanță salvat',category:'workflow'},
 'receivable_followup.revised':{label:'Caz urmărire creanță revizuit',category:'workflow'},
 'sales_delivery.created':{label:'Control vânzare salvat',category:'workflow'},
 'sales_delivery.corrected':{label:'Control vânzare corectat',category:'workflow'},
 'sales_delivery.reopened':{label:'Control vânzare redeschis',category:'workflow'},
 'sales_delivery.reviewed':{label:'Control vânzare revizuit',category:'workflow'},
 'sales_delivery.acknowledged':{label:'Excepție vânzare consemnată',category:'workflow'},
 'sales_delivery.cancelled':{label:'Control vânzare anulat',category:'workflow'},
 'sales_warehouse_evidence.created':{label:'Observație depozit/retur salvată',category:'workflow'},
 'sales_warehouse_evidence.revised':{label:'Observație depozit/retur revizuită',category:'workflow'},
 'supplier_gap.created':{label:'Observație furnizor recurent salvată',category:'workflow'},
 'supplier_gap.corrected':{label:'Observație furnizor recurent corectată',category:'workflow'},
 'activity_tariff.profile_created':{label:'Profil tarif volum salvat',category:'workflow'},
 'activity_tariff.profile_corrected':{label:'Profil tarif volum corectat',category:'workflow'},
 'activity_tariff.profile_archived':{label:'Profil tarif volum arhivat',category:'workflow'},
 'activity_tariff.annex_created':{label:'Anexă volum estimativă salvată',category:'workflow'},
 'activity_tariff.annex_corrected':{label:'Anexă volum estimativă corectată',category:'workflow'},
 'activity_tariff.annex_reopened':{label:'Anexă volum redeschisă',category:'workflow'},
 'activity_tariff.annex_reviewed':{label:'Anexă volum revizuită',category:'workflow'},
 'activity_tariff.annex_acknowledged':{label:'Excepție anexă volum consemnată',category:'workflow'},
 'activity_tariff.annex_cancelled':{label:'Anexă volum anulată',category:'workflow'},
 'owner_task_timer.started':{label:'Cronometru titular pornit',category:'workflow'},
 'owner_task_timer.stopped':{label:'Cronometru titular oprit',category:'workflow'},
 'owner_task_timer.reviewed':{label:'Interval titular revizuit',category:'workflow'},
 'practice_lifecycle_evidence.created':{label:'Evidență cabinet salvată',category:'workflow'},
 'practice_lifecycle_evidence.revised':{label:'Evidență cabinet revizuită',category:'workflow'},
 'current_close.view_created':{label:'Vedere ciorne salvată',category:'workflow'},
 'current_close.view_corrected':{label:'Vedere ciorne corectată',category:'workflow'},
 'current_close.view_archived':{label:'Vedere ciorne arhivată',category:'workflow'},
 'current_close.roll_created':{label:'Control rulaj salvat',category:'workflow'},
 'current_close.roll_corrected':{label:'Control rulaj corectat',category:'workflow'},
 'current_close.roll_reopened':{label:'Control rulaj redeschis',category:'workflow'},
 'current_close.roll_reviewed':{label:'Control rulaj revizuit',category:'workflow'},
 'current_close.roll_acknowledged':{label:'Excepție rulaj consemnată',category:'workflow'},
 'current_close.roll_cancelled':{label:'Control rulaj anulat',category:'workflow'},
 'alerts.updated':{label:'Sumar zilnic configurat',category:'workflow'},
 'vector.updated':{label:'Vector fiscal actualizat',category:'workflow'},
 'institution.scope':{label:'Aplicabilitatea instituției actualizată',category:'integrations'},
 'etva.review':{label:'Comparație e-TVA consemnată',category:'workflow'},
 'fiscal_account_evidence.created':{label:'Evidență fiscală declarată salvată',category:'workflow'},
 'fiscal_account_evidence.revised':{label:'Evidență fiscală declarată revizuită',category:'workflow'},
 'channel_settlement.imported':{label:'Decont canal importat',category:'documents'},
 'channel_settlement.compared':{label:'Comparație bancară decont salvată',category:'workflow'},
 'channel_settlement.reviewed':{label:'Revizuire privată decont',category:'workflow'},
 'retail_tender.created':{label:'Control încasări retail salvat',category:'workflow'},
 'retail_tender.corrected':{label:'Control încasări retail corectat',category:'workflow'},
 'retail_tender.reviewed':{label:'Control încasări retail revizuit',category:'workflow'},
 'retail_tender.reopened':{label:'Control încasări retail redeschis',category:'workflow'},
 'retail_tender.cancelled':{label:'Control încasări retail anulat',category:'workflow'},
 'mail.filed':{label:'Atașament email clasat pentru verificare',category:'documents'},
 'mail.forward_address_rotated':{label:'Adresă secretă de primire generată',category:'workflow'},
 'mail.forward_address_revoked':{label:'Adresă secretă de primire revocată',category:'workflow'},
 'mail.forward_discarded':{label:'Original email eliminat din carantină',category:'documents'},
 'mail.graph_connected':{label:'Conexiune Microsoft Graph autorizată',category:'workflow'},
 'mail.graph_disconnected':{label:'Conexiune Microsoft Graph deconectată',category:'workflow'},
 'commercial_service.occurrence_created':{label:'Recurență comercială consemnată',category:'workflow'},
 'commercial_service.occurrence_corrected':{label:'Recurență comercială corectată',category:'workflow'},
 'commercial_service.meter_created':{label:'Fișă consum declarată',category:'workflow'},
 'commercial_service.meter_corrected':{label:'Fișă consum corectată',category:'workflow'},
 'practice.fee_declared':{label:'Onorariu cabinet declarat',category:'workflow'},
 'practice.fee_receipt':{label:'Încasare onorariu declarată',category:'workflow'},
 'practice.fee_reverse':{label:'Corecție încasare onorariu',category:'workflow'},
 'practice.fee_void':{label:'Onorariu anulat intern',category:'workflow'},
 'practice.renewal_decided':{label:'Decizie reînnoire consemnată',category:'workflow'},
 'export_evidence.review_saved':{label:'Rezultat import SAGA consemnat',category:'workflow'},
 'fiscal.package_reviewed':{label:'Pachet dovezi lunare revizuit',category:'documents'},
 'fiscal.dossier_inspected':{label:'Original fiscal inspectat local',category:'documents'},
 'fiscal.dossier_validator_reported':{label:'Rezultat validator extern consemnat manual',category:'documents'},
 'bank_coverage.account_created':{label:'Cont bancar așteptat creat',category:'bank'},
 'bank_coverage.account_corrected':{label:'Cont bancar așteptat corectat',category:'bank'},
 'bank_coverage.control_created':{label:'Control extras consemnat',category:'bank'},
 'bank_coverage.control_corrected':{label:'Control extras corectat',category:'bank'},
 'bank.exception_reviewed':{label:'Excepție bancară revizuită',category:'bank'},
 'payroll.employee_created':{label:'Referință personal creată',category:'workflow'},
 'payroll.employee_updated':{label:'Referință personal actualizată',category:'workflow'},
 'payroll.time_created':{label:'Pontaj pregătitor consemnat',category:'workflow'},
 'payroll.time_updated':{label:'Pontaj pregătitor actualizat',category:'workflow'},
 'payroll.absence_created':{label:'Control absență consemnat',category:'workflow'},
 'payroll.absence_updated':{label:'Control absență actualizat',category:'workflow'},
 'payroll.handoff_created':{label:'Dosar input salarial pregătit',category:'workflow'},
 'payroll.handoff_signed':{label:'Dosar input salarial confirmat intern',category:'workflow'},
 'payroll.handoff_csv':{label:'CSV input salarial descărcat',category:'workflow'},
 'team.capacity_planned':{label:'Capacitate declarată echipă',category:'workflow'},
 'team.task_estimated':{label:'Estimare sarcină consemnată',category:'workflow'},
 'team.handover_requested':{label:'Predare echipă pregătită',category:'workflow'},
 'team.handover_reviewed':{label:'Predare echipă revizuită',category:'workflow'},
 'team.firm_responsibility':{label:'Responsabil firmă consemnat',category:'workflow'},
 'team.task_responsibility':{label:'Responsabil sarcină consemnat',category:'workflow'},
 'historical_ledger.created':{label:'Balanță istorică depusă',category:'documents'},
 'historical_ledger.reviewed':{label:'Control istoric consemnat',category:'documents'},
 'historical_ledger.acknowledged':{label:'Diferențe istorice consemnate',category:'documents'},
 'historical_ledger.rejected':{label:'Balanță istorică respinsă',category:'documents'},
 'historical_ledger.reopened':{label:'Control istoric redeschis',category:'documents'},
 'historical_staging.created':{label:'Referință istorică depusă',category:'documents'},
 'historical_staging.reviewed':{label:'Referință istorică verificată',category:'documents'},
 'historical_staging.rejected':{label:'Referință istorică respinsă',category:'documents'},
 'historical_staging.reopened':{label:'Verificare istorică redeschisă',category:'documents'},
 'practice.plan_created':{label:'Plan lunar cabinet creat',category:'workflow'},
 'practice.plan_updated':{label:'Plan lunar cabinet modificat',category:'workflow'},
 'practice.log_created':{label:'Timpul cabinetului înregistrat',category:'workflow'},
 'practice.log_corrected':{label:'Înregistrare de timp corectată',category:'workflow'},
 'practice.log_archived':{label:'Înregistrare de timp arhivată',category:'workflow'},
 'declaration.profile_created':{label:'Profil de declarație creat',category:'workflow'},
 'declaration.profile_updated':{label:'Profil de declarație actualizat',category:'workflow'},
 'declaration.profile_archived':{label:'Profil de declarație arhivat',category:'workflow'},
 'grant.call_sheet':{label:'Fișa unui apel de finanțare salvată',category:'workflow'},
 'grant.submission_confirmed':{label:'Depunere finanțare confirmată',category:'workflow'},
 'grant.review_created':{label:'Analiză finanțare creată',category:'workflow'},
 'grant.review_updated':{label:'Cerințe finanțare verificate manual',category:'workflow'},
 'grant.review_archived':{label:'Analiză finanțare arhivată',category:'workflow'},
 'grant.feedback_saved':{label:'Preferință finanțări actualizată',category:'workflow'},
 'declaration.created':{label:'Fișă declarație creată',category:'workflow'},
 'declaration.updated':{label:'Stare declarație confirmată manual',category:'workflow'},
 'asset.created':{label:'Bun înregistrat',category:'documents'},
 'asset.depreciation_plan_created':{label:'Proiecție internă de amortizare salvată',category:'documents'},
 'deferred.created':{label:'Plan în avans creat',category:'documents'},
 'deferred.updated':{label:'Plan în avans actualizat',category:'documents'},
 'deferred.archived':{label:'Plan în avans arhivat',category:'documents'},
 'advance_settlement.created':{label:'Avans declarat în registru',category:'documents'},
 'advance_settlement.expense_added':{label:'Justificare avans adăugată',category:'documents'},
 'advance_settlement.return_added':{label:'Restituire declarată adăugată',category:'documents'},
 'advance_settlement.reversed':{label:'Înregistrare avans corectată',category:'documents'},
 'asset.updated':{label:'Fișă bun actualizată',category:'documents'},
 'asset.archived':{label:'Bun arhivat',category:'documents'},
 'asset.deadline_created':{label:'Termen bun adăugat',category:'workflow'},
 'asset.deadline_closed':{label:'Termen bun închis',category:'workflow'},
 'sorted.code_issued':{label:'Cod Sorted generat',category:'integrations'},
 'sorted.connected':{label:'Sorted conectat la firmă',category:'integrations'},
 'sorted.revoked':{label:'Conexiune Sorted revocată',category:'integrations'},
 'sorted.snapshot_received':{label:'Instantaneu Sorted primit',category:'integrations'},
 'cost.centre_created':{label:'Centru de cost creat',category:'documents'},
 'cost.budget_created':{label:'Buget lunar creat',category:'documents'},
 'cost.budget_updated':{label:'Buget lunar modificat',category:'documents'},
 'cost.expense_added':{label:'Cheltuială internă adăugată',category:'documents'},
 'cost.corrected':{label:'Cheltuială internă corectată',category:'documents'},
 'stock.product_created':{label:'Articol de stoc creat',category:'documents'},
 'stock.location_created':{label:'Gestiune de lucru creată',category:'documents'},
 'stock.move_added':{label:'Mișcare de stoc adăugată',category:'documents'},
 'stock.count_posted':{label:'Diferențe de inventar înregistrate în stoc',category:'documents'},
 'stock.corrected':{label:'Mișcare de stoc corectată',category:'documents'},
 'stock_count.created':{label:'Fișă de numărare creată',category:'documents'},
 'stock_count.saved':{label:'Numărătoare fizică salvată',category:'documents'},
 'stock_count.reviewed':{label:'Fișă de numărare verificată',category:'documents'},
 'stock_count.cancelled':{label:'Fișă de numărare anulată',category:'documents'},
 'stock.replenishment_saved':{label:'Plan intern de aprovizionare salvat',category:'documents'},
 'recipe.created':{label:'Rețetă de lucru creată',category:'documents'},
 'recipe.updated':{label:'Rețetă de lucru actualizată',category:'documents'},
 'recipe.archived':{label:'Rețetă de lucru arhivată',category:'documents'},
 'cashbook.opened':{label:'Jurnal de numerar deschis',category:'bank'},
 'cashbook.opening_updated':{label:'Sold inițial declarat modificat',category:'bank'},
 'cashbook.entry_added':{label:'Operațiune de numerar adăugată',category:'bank'},
 'cashbook.corrected':{label:'Operațiune de numerar corectată',category:'bank'},
 'harvest_ai.hints_reset':{label:'Mapări Harvest AI uitate',category:'access'},
 'contract.created':{label:'Fișă de contract creată',category:'documents'},
 'contract.updated':{label:'Fișă de contract modificată',category:'documents'},
 'contract.archived':{label:'Fișă de contract arhivată',category:'documents'},
 'asset_close.recorded':{label:'Evidență de închidere bunuri/valută salvată',category:'documents'},
 'asset_close.reversed':{label:'Evidență de închidere bunuri/valută corectată',category:'documents'},
 'annual_finance.created':{label:'Fișă financiară anuală creată',category:'documents'},
 'annual_finance.edited':{label:'Fișă financiară anuală corectată',category:'documents'},
 'annual_finance.reopened':{label:'Fișă financiară anuală redeschisă',category:'documents'},
 'annual_finance.cancelled':{label:'Fișă financiară anuală anulată',category:'documents'},
 'annual_finance.reviewed':{label:'Fișă financiară anuală revizuită',category:'documents'},
 'journal_draft.bulk_corrected':{label:'Corecție în masă a ciornelor',category:'documents'},
 'close_studio.sealed':{label:'Lună de ciorne sigilată',category:'documents'},
 'close_studio.reopened':{label:'Lună de ciorne redeschisă',category:'documents'},
 'supplier_rule.saved':{label:'Regulă de furnizor salvată',category:'work'},
 'papers.requested':{label:'Acte lipsă cerute clientului',category:'workflow'},
 'declaration.checked':{label:'Rezultat DUKIntegrator consemnat',category:'workflow'},
 'declaration_identity.saved':{label:'Date de antet pentru declarații salvate',category:'workflow'},
 'asset.book_saved':{label:'Fișă de mijloc fix salvată',category:'documents'},
 'pfa.regime_saved':{label:'Regim PFA confirmat',category:'documents'},
 'pfa.lines_saved':{label:'Categorii în registrul PFA confirmate',category:'documents'},
 'saga.compared':{label:'Lot comparat cu jurnalul SAGA',category:'documents'},
 'law_sheet.saved':{label:'Fișă „Ce se schimbă?” salvată',category:'documents'},
 'firm_activities.saved':{label:'Activitățile firmei salvate',category:'documents'},
 'firm_books.saved':{label:'Programul registrelor oficiale ales',category:'documents'},
 'takeover.saved':{label:'Preluare de firmă salvată ca ciornă',category:'documents'},
 'takeover.approved':{label:'Preluare de firmă aprobată',category:'documents'},
 'takeover.discarded':{label:'Preluare de firmă anulată',category:'documents'},
 'year_opening.saved':{label:'Solduri reportate în anul nou',category:'documents'},
 'close_studio.annual_saved':{label:'Dosar anual de pregătire salvat',category:'documents'},
 'close_studio.pack_download':{label:'Pachet anual privat descărcat',category:'documents'},
 'journal_draft.created':{label:'Ciornă notă contabilă creată',category:'documents'},
 'journal_draft.updated':{label:'Ciornă notă contabilă modificată',category:'documents'},
 'journal_draft.archived':{label:'Ciornă notă contabilă arhivată',category:'documents'},
 'work_account.created':{label:'Cont de lucru creat',category:'documents'},
 'work_account.updated':{label:'Cont de lucru modificat',category:'documents'},
 'work_account.archived':{label:'Cont de lucru arhivat',category:'documents'},
 'recipient.created':{label:'Destinatar comercial creat',category:'documents'},
 'recipient.updated':{label:'Destinatar comercial modificat',category:'documents'},
 'recipient.archived':{label:'Destinatar comercial arhivat',category:'documents'},
 'catalog.created':{label:'Poziție catalog creată',category:'documents'},
 'catalog.updated':{label:'Poziție catalog modificată',category:'documents'},
 'catalog.archived':{label:'Poziție catalog arhivată',category:'documents'},
 'commercial.created':{label:'Ciornă comercială creată',category:'documents'},
 'commercial.updated':{label:'Ciornă comercială modificată',category:'documents'},
 'commercial.archived':{label:'Ciornă comercială arhivată',category:'documents'},
 "account.mfa_disabled": {
  "label": "Autentificare 2FA dezactivată",
  "category": "security"
 },
 "account.mfa_enabled": {
  "label": "Autentificare 2FA activată",
  "category": "security"
 },
 "account.mfa_recovery_rotated": {
  "label": "Coduri de recuperare regenerate",
  "category": "security"
 },
 "account.password_changed": {
  "label": "Parolă schimbată",
  "category": "security"
 },
 "account.sessions_revoked": {
  "label": "Sesiuni revocate",
  "category": "security"
 },
 "account.mfa_reset_by_owner":{label:"2FA resetat de titularul cabinetului",category:"security"},
 "anaf.auto_enabled":{label:"Import e-Factura automat pornit",category:"integrations"},
 "anaf.auto_disabled":{label:"Import e-Factura automat oprit",category:"integrations"},
 "anaf.auto_synced":{label:"Import e-Factura automat rulat",category:"integrations"},
 "fiscal_rule.registered":{label:"Versiune de regulă fiscală înregistrată",category:"access"},
 "fiscal_rule.withdrawn":{label:"Regulă fiscală retrasă",category:"access"},
 "fiscal_rule.analysis":{label:"Analiză cerută după retragerea unei reguli",category:"work"},
 "news.tasks_created":{label:"Sarcini create dintr-o noutate fiscală",category:"work"},
 "document.replaced":{label:"Document corectat primit",category:"documents"},
 "platform.job_changed":{label:"Rulare programată modificată",category:"security"},
 "platform.form_reviewed":{label:"Fișier oficial ANAF revizuit",category:"documents"},
 "saft.checked":{label:"Fișier D406 verificat",category:"declarations"},
 "originals.checked":{label:"Originale verificate în stocare",category:"documents"},
 "originals.restored":{label:"Original restaurat, identic",category:"documents"},
 "assistant.answer_approved":{label:"Răspuns aprobat pentru Harvest AI",category:"settings"},
 "assistant.answer_retired":{label:"Răspuns Harvest AI retras",category:"settings"},
 "assistant.settings_changed":{label:"Setare Harvest AI modificată",category:"settings"},
 "personal_data.exported":{label:"Copie a datelor personale exportată",category:"security"},
 "personal_data.confidential_erased":{label:"Fișă confidențială ștearsă definitiv",category:"security"},
 "personal_data.account_closed":{label:"Cont de portal închis și anonimizat",category:"security"},
 "anaf.link_created":{label:"Link de autorizare ANAF creat",category:"integrations"},
 "anaf.link_revoked":{label:"Link de autorizare ANAF anulat",category:"integrations"},
 "anaf.link_authorized":{label:"ANAF autorizat prin link",category:"integrations"},
 "access.requested":{label:"Acces la conexiuni reale solicitat",category:"access"},
 "access.approved":{label:"Acces real aprobat unui cabinet",category:"access"},
 "access.returned_to_pilot":{label:"Cabinet revenit la accesul pilot",category:"access"},
 "anaf.authorized": {
  "label": "ANAF autorizat",
  "category": "integrations"
 },
 "anaf.checked": {
  "label": "Acces e-Factura verificat",
  "category": "integrations"
 },
 "anaf.config_removed": {
  "label": "Credențiale ANAF eliminate",
  "category": "integrations"
 },
 "anaf.config_saved": {
  "label": "Credențiale ANAF salvate",
  "category": "integrations"
 },
 "anaf.disconnected": {
  "label": "ANAF deconectat",
  "category": "integrations"
 },
 "bank.rest_explained":{label:"Rest bancar explicat",category:"bank"},
 "bank.rest_removed":{label:"Explicația restului eliminată",category:"bank"},
 "bank.allocation_created": {
  "label": "Alocare bancară înregistrată",
  "category": "bank"
 },
 "bank.allocation_removed": {
  "label": "Alocare bancară eliminată",
  "category": "bank"
 },
 "bank.imported": {
  "label": "Extras bancar importat",
  "category": "bank"
 },
 "bank.linked": {
  "label": "Tranzacție asociată",
  "category": "bank"
 },
 "bank.removed": {
  "label": "Extras bancar eliminat",
  "category": "bank"
 },
 "bank.unlinked": {
  "label": "Asociere eliminată",
  "category": "bank"
 },
 "client.created": {
  "label": "Client adăugat",
  "category": "access"
 },
 "connector.configured": {
  "label": "Conector configurat",
  "category": "integrations"
 },
 "connector.failed": {
  "label": "Verificare conector eșuată",
  "category": "integrations"
 },
 "connector.previewed": {
  "label": "Previzualizare conector",
  "category": "integrations"
 },
 "connector.removed": {
  "label": "Conector eliminat",
  "category": "integrations"
 },
 "connector.verified": {
  "label": "Conector verificat",
  "category": "integrations"
 },
 "document.month_changed": {"label":"Luna dosarului modificată","category":"documents"},
 "document.archived": {"label":"Document arhivat","category":"documents"},
 "document.restored": {"label":"Document restaurat","category":"documents"},
 "document.purged": {"label":"Document de test eliminat","category":"documents"},
 "document.approved": {
  "label": "Document aprobat",
  "category": "documents"
 },
 "document.reclassified": {"label":"Tip document schimbat","category":"documents"},
 "document.edited": {
  "label": "Document actualizat",
  "category": "documents"
 },
 "document.received": {
  "label": "Document primit",
  "category": "documents"
 },
 "document.rejected": {
  "label": "Corectură solicitată",
  "category": "documents"
 },
 "export.created": {
  "label": "Export generat",
  "category": "documents"
 },
 "hub.message_sent": {
  "label": "Mesaj trimis",
  "category": "workflow"
 },
 "invite.generated": {
  "label": "Invitație generată",
  "category": "access"
 },
 "invite.revoked": {
  "label": "Invitație revocată",
  "category": "access"
 },
 "invoice_tracking.corrected": {
  "label": "Urmărire corectată",
  "category": "bank"
 },
 "invoice_tracking.created": {
  "label": "Factură urmărită",
  "category": "bank"
 },
 "invoice_tracking.payment_recorded": {
  "label": "Încasare/plată înregistrată",
  "category": "bank"
 },
 "invoice_tracking.payment_reversed": {
  "label": "Încasare/plată stornată",
  "category": "bank"
 },
 "obligation.acknowledged": {
  "label": "Obligație citită de client",
  "category": "workflow"
 },
 "obligation.created": {
  "label": "Obligație comunicată",
  "category": "workflow"
 },
 "obligation.state": {
  "label": "Stare obligație actualizată",
  "category": "workflow"
 },
 "paperwork.archive.download": {
  "label": "Arhivă lunară descărcată",
  "category": "documents"
 },
 "paperwork.submitted": {
  "label": "Dosar lunar confirmat",
  "category": "workflow"
 },
 "registry.checked": {
  "label": "Registru ANAF verificat",
  "category": "integrations"
 },
 "report.published": {
  "label": "Raport publicat",
  "category": "documents"
 },
 "report.reviewed_csv": {
  "label": "CSV facturi verificate descărcat",
  "category": "documents"
 },
 "report.revoked": {
  "label": "Acces raport retras",
  "category": "documents"
 },
 "saga.checked": {
  "label": "Acces SAGA verificat",
  "category": "integrations"
 },
 "saga.disconnected": {
  "label": "SAGA deconectat",
  "category": "integrations"
 },
 "saga.key_saved": {
  "label": "Cheie SAGA salvată",
  "category": "integrations"
 },
 "saga.queued": {
  "label": "Lot trimis în SAGA",
  "category": "integrations"
 },
 "saga.rejected": {
  "label": "Lot respins de SAGA",
  "category": "integrations"
 },
 "saga.unknown": {
  "label": "Rezultat SAGA de verificat",
  "category": "integrations"
 },
 "task.bulk_profile": {
  "label": "Profil lunar pregătit în lot",
  "category": "workflow"
 },
 "task.created": {
  "label": "Sarcină creată",
  "category": "workflow"
 },
 "task.documents_received": {
  "label": "Documente primite pentru solicitare",
  "category": "workflow"
 },
 "task.profile_archive": {
  "label": "Profil lunar propriu arhivat",
  "category": "workflow"
 },
 "task.profile_create": {
  "label": "Profil lunar propriu salvat",
  "category": "workflow"
 },
 "task.template": {
  "label": "Listă lunară generată",
  "category": "workflow"
 },
 "task.updated": {
  "label": "Sarcină actualizată",
  "category": "workflow"
 },
 "team.assigned": {
  "label": "Firme atribuite colaboratorului",
  "category": "access"
 },
 "team.disabled": {
  "label": "Acces colaborator revocat",
  "category": "access"
 },
 "team.document_downloaded": {
  "label": "Original descărcat de colaborator",
  "category": "documents"
 },
 "team.invite_revoked": {
  "label": "Invitație colaborator revocată",
  "category": "access"
 },
 "team.invited": {
  "label": "Colaborator invitat",
  "category": "access"
 },
 "team.joined": {
  "label": "Colaborator activat",
  "category": "access"
 },
 "workspace.registered": {
  "label": "Cabinet pilot creat",
  "category": "access"
 }
});
export const AUDIT_ACTORS=Object.freeze({self:'Contul tău',accountant:'Contabil',client:'Client',collaborator:'Colaborator',unknown:'Cont indisponibil'});
export function auditDescriptor(code){return Object.hasOwn(AUDIT_CATALOG,code)?{action:code,...AUDIT_CATALOG[code]}:{action:'other',label:'Operațiune neclasificată',category:'other'}}
