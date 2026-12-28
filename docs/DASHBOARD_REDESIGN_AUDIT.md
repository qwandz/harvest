# Harvest Conta — dashboard redesign audit

Baseline: **f0f29bbfee892e6f01f39525c9295003692ea98e** (verified identical to remote main). This is a static code audit, not a deployed UI assessment, browser sweep, security certification or claim of feature completeness. All future validation uses synthetic records only. No app or Worker changes in this audit.

## 1. Scope and architecture

- `src/workspace-navigation.js` `WORKSPACE_SECTIONS` is the canonical 13-section list: **118 options**, 114 leaf route IDs and 4 dialogue actions (prefixed `!`). `src/workspace-preset-ui.js` adds the standalone `accountant-control` option to the complete catalogue, giving the advertised 119 tools: **115 leaf routes (89 mounted and 26 inline views) plus four dialogue actions**. These counts describe entry points, not independent backends. Do not count a shared mode twice as a distinct backend or a navigational group as an extra tool.
- `DASHBOARD_NAV` adds `home`, section hub IDs and leaf routes; `all-tools` is a searchable catalogue shell. `src/everyday-navigation.js` adds five focus destinations (`focus-clients`, `focus-work`, `focus-money`, `focus-growth`, `focus-settings`) and preset-dependent topic routes. `workspace-presets.js` is presentation-only (accountant, law, business), not authorization. The three presets must retain complete catalogue access.
- Owner renderer `app.js::render()` constructs shell, sidebar, topbar, BNR ticker, pilot banner, breadcrumbs, content, related routes, mobile navigation, drawer; then binds inline forms and mounts the selected module. `content()` first handles everyday destinations, then module placeholders, workspace hubs, inline views and special grant/AI surfaces. `disposeHarvestAI()` invokes both cleanup slots before every render. Many standalone modules own their DOM, form events, API client, lifecycle and view state: a common shell cannot by itself modernize those forms.
- Authenticated deep links `#view=<encoded owner route>` are accepted by `knownOwnerView` and routed through `nav`; the owner UI updates hash with replaceState, not a guaranteed browser-history stack. `space-taxi` resolves to `taxi-desk`. Navigation surfaces are useful test cases but not extra tools. `routeAction('!foo')` opens an action; never navigate to a fake route named `!foo`.
- `nav(p)` performs route-specific loading before `S.page=p`, resets document search/client/type/month filters, refreshes workflow data on home/work/docs, and renders. Keep established API calls/confirmations and asynchronous scope guards; test navigation races, rejected loads and stale drafts rather than assuming a CSS refactor preserves them.
- `grant-finder` hosts discovery, portfolio and private matching submodes (mountGrantFinder, mountGrantPortfolio, mountGrantMatch); `grant-reviews` hosts prepare/review. These are multiple workflows within existing catalogue options. `harvest-ai` has a separate migration/staging/ledger path, not an external AI service.

## 2. Canonical owner tool inventory (119)

Counts are generated from the exact catalogue; paths below are matched to `app.js::content()` and `render()`. Where a mount shares a screen, mode must be tested separately. This table is a smoke-test manifest, not evidence each route's every business action has been verified.

### Standalone control centre (1)

| Canonical option | Existing renderer / mount |
| --- | --- |
| `accountant-control` — Centrul de control contabil | mountControlCentre · #control-centre-screen; owner-local selected firm and period, source drilldowns |

### Documente și lună — `space-documents` (18)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `mail-inbox` — Inbox cabinet · email | mountMailInbox · #mail-inbox-screen |
| `supplier-gap-suggestions` — Sugestii documente recurente | mountSupplierGapSuggestions · #supplier-gap-screen |
| `daily-review` — Biroul de lucru zilnic | mountDailyReview · #daily-review-screen |
| `documents` — Documente | Inline content() → hero + table(filteredDocs()) |
| `monthly-readiness` — Prioritățile lunii | mountMonthlyReadiness · #monthly-readiness-screen |
| `work` — Închidere lunară | workView inline |
| `z-evidence` — Calendar rapoarte Z | zEvidenceView inline |
| `fiscal-account-comparison` — Comparații ROL și Trezorerie | mountFiscalAccountEvidence(comparison) · #fiscal-account-evidence-screen |
| `spv-authority-register` — Notificări și mandate SPV · evidență | mountFiscalAccountEvidence(authority) · #fiscal-account-evidence-screen |
| `declaration-queue` — Coada declarațiilor | mountQueueScreen · #declaration-queue-screen |
| `declaration-profiles` — Profiluri de declarații | mountDeclarationProfiles · #declaration-profiles-screen |
| `efactura-local-audit` — Control e-Factura locală | mountFiscalEvidenceWork(efactura) · #fiscal-evidence-work-screen |
| `fiscal-artifact-package` — Pachet dovezi lunare | mountFiscalEvidenceWork(package) · #fiscal-evidence-work-screen |
| `saft-source` — SAF-T · sursă și dovezi | mountSaftSource · #saft-source-screen |
| `declaration-work` — Declarații și recipise | Inline declarationView() + SAF-T action |
| `document-security-review` — Revizuire securitate documente · observații | mountDocumentSecurityReview · #document-security-review-screen |
| `archive` — Arhivă și căutare | archiveView inline |
| `!reminders-open` — Calendarul termenelor | Action reminders-open → remindersModal() |

### Pregătirea salarizării — `space-payroll-prep` (5)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `payroll-employees` — Referințe de personal | mountPayrollInputs(employees) · #payroll-inputs-screen |
| `payroll-monthly-time` — Pontaj pregătitor lunar | mountPayrollInputs(monthly-time) · #payroll-inputs-screen |
| `payroll-absence-evidence` — Control absențe declarate | mountPayrollEvidence(absence) · #payroll-evidence-screen |
| `payroll-variable-evidence` — Input salarial variabil · dovezi | mountPayrollVariableEvidence · #payroll-variable-screen |
| `payroll-handoff` — Dosar input salarial | mountPayrollEvidence(handoff) · #payroll-evidence-screen |

### Clienți și Harvest AI — `space-clients` (15)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `clients` — Clienți | Inline content() → portfolio disclosure cards |
| `prospect-intake` — Relații și solicitări noi | mountCommercialReviewWork(prospects) · #commercial-review-work-screen |
| `activity-tariff-annex` — Tarife după volum și anexe | mountActivityTariffAnnex · #activity-tariff-screen |
| `engagement-evidence` — Dovezi angajamente și contracte | mountPracticeLifecycleEvidence(engagements) · #practice-lifecycle-screen |
| `practice-runbook` — Instrucțiuni permanente pe firmă | mountPracticeLifecycleEvidence(runbooks) · #practice-lifecycle-screen |
| `practice-fees` — Onorarii și încasări declarate | mountPracticeFeesRenewals(fees) · #practice-fees-renewals-screen |
| `contract-renewal-decisions` — Decizii de reînnoire contracte | mountPracticeFeesRenewals(renewals) · #practice-fees-renewals-screen |
| `practice-worklog` — Planul cabinetului și jurnalul de timp | mountPractice · #practice-screen |
| `harvest-ai` — Harvest AI | mountHarvestAI · #harvest-ai-screen |
| `harvest-migration` — Analiză exporturi contabile | mountMigration · #harvest-migration-screen |
| `historical-ledger` — Control balanțe istorice | mountHistoricalLedger · #historical-ledger-screen |
| `historical-staging` — Registru istoric privat | mountHistoricalStaging · #historical-staging-screen |
| `private-client-digest` — Digest lunar privat client | mountPrivateClientDigest · #private-client-digest-screen |
| `hub` — Spațiu client | hubView inline |
| `!onboarding-open` — Ghid de pornire | Action onboarding-open → onboardingModal() |

### Proiecte, echipă și calitate — `space-projects-quality` (9)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `team-firm-responsibilities` — Responsabili pe firme | mountTeamResponsibilities(firms) · #team-responsibilities-screen |
| `owner-task-timer` — Cronometru privat pe sarcină | mountOwnerTaskTimer · #owner-task-timer-screen |
| `team-task-responsibilities` — Responsabili pe sarcini | mountTeamResponsibilities(tasks) · #team-responsibilities-screen |
| `team-capacity` — Capacitatea echipei | mountTeamCapacity(capacity) · #team-capacity-screen |
| `team-handover` — Predări și acoperire echipă | mountTeamCapacity(handover) · #team-capacity-screen |
| `practice-projects` — Proiecte și angajamente interne | mountPracticeProjectsWork(projects) · #practice-projects-work-screen |
| `practice-milestones` — Modele de pași și jaloane | mountPracticeProjectsWork(milestones) · #practice-projects-work-screen |
| `project-budget` — Buget și timp pe proiect | mountPracticeReviewWork(budget) · #practice-review-work-screen |
| `monthly-quality` — Revizuire lunară de calitate | mountPracticeReviewWork(quality) · #practice-review-work-screen |

### Bancă și rapoarte — `space-finance` (14)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `bank-expected-accounts` — Conturi bancare așteptate | mountBankCoverageControls(accounts) · #bank-coverage-controls-screen |
| `bank-statement-controls` — Control solduri extrase | mountBankCoverageControls(controls) · #bank-coverage-controls-screen |
| `bank-continuity` — Continuitatea extraselor | mountBankContinuityReview(continuity) · #bank-continuity-screen |
| `bank-row-review` — Excepții de tranzacții bancare | mountBankContinuityReview(review) · #bank-continuity-screen |
| `bank` — Bancă | bankView inline |
| `cashbook` — Jurnal de numerar | cashbookView inline |
| `advance-settlement` — Avansuri și justificări interne | mountAdvanceSettlement · #advance-settlement-screen |
| `payment-instrument-evidence` — Cecuri și bilete la ordin · evidență | mountPaymentInstrumentEvidence · #payment-instrument-screen |
| `tracker` — Încasări și plăți | trackerView inline |
| `counterparties` — Furnizori și clienți | counterpartyView inline |
| `receivable-followup-cases` — Cazuri de urmărire creanțe | mountReceivableFollowupCases · #receivable-followup-screen |
| `partner-aging` — Scadențe și fișe parteneri | agingHTML inline |
| `management` — Rapoarte interne | managementView inline |
| `invoice-evidence` — Evidența facturilor · cumpărări și vânzări | mountInvoiceEvidence · #invoice-evidence-screen |

### Deconturi retail și online — `space-commerce-control` (8)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `sales-delivery-match` — Control comandă–livrare–factură | mountSalesDeliveryMatch · #sales-delivery-match-screen |
| `sales-pickpack` — Observații picking și packing | mountSalesWarehouseEvidence(pickpack) · #sales-warehouse-screen |
| `sales-rma` — Inspecție retururi RMA | mountSalesWarehouseEvidence(rma) · #sales-warehouse-screen |
| `courier-settlements` — Borderouri ramburs curier | mountChannelSettlements(courier) · #channel-settlement-screen |
| `marketplace-settlements` — Deconturi marketplace | mountChannelSettlements(marketplace) · #channel-settlement-screen |
| `settlement-bank-compare` — Comparație decont–extras | mountChannelSettlements(compare) · #channel-settlement-screen |
| `settlement-exception-review` — Revizuire excepții decont | mountChannelSettlements(review) · #channel-settlement-screen |
| `retail-tender-review` — Control încasări retail · Z | mountRetailTenderReview · #retail-tender-review-screen |

### Planificare și control financiar — `space-finance-planning` (5)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `invoice-installments` — Planuri de tranșe | mountFinancePlans(installments) · #finance-plans-screen |
| `cash-forecast` — Scenarii de flux de numerar | mountFinancePlans(forecast) · #finance-plans-screen |
| `fx-review` — Comparații valutare | mountFinanceReview(fx) · #finance-review-work-screen |
| `payment-proposals` — Propuneri de plată pentru verificare | mountCommercialReviewWork(payments) · #commercial-review-work-screen |
| `balance-confirmation` — Confirmări de sold parteneri | mountFinanceReview(balance) · #finance-review-work-screen |

### Instrumente contabile — `space-accounting` (13)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `commercial-occurrence-reviews` — Revizuirea recurențelor comerciale | mountCommercialServicePlans(occurrences) · #commercial-service-plans-screen |
| `commercial-meter-worksheets` — Consum și tarif pe indici | mountCommercialServicePlans(meters) · #commercial-service-plans-screen |
| `commercial` — Ciorne comerciale | commercialView inline |
| `customer-orders` — Comenzi clienți de lucru | mountCommercialPlansWork(orders) · #commercial-plans-work-screen |
| `partner-price-lists` — Liste private de prețuri | mountCommercialPlansWork(prices) · #commercial-plans-work-screen |
| `cost-centres` — Centre de cost | costView inline |
| `deferred-schedules` — Cheltuieli și venituri în avans | mountDeferredSchedules · #deferred-schedules-screen |
| `work-accounts` — Plan de conturi de lucru | workAccountsView inline |
| `journal-drafts` — Ciorne note contabile | journalView inline |
| `draft-report-views` — Vederi salvate ale ciornelor | mountCurrentCloseEvidence(views) · #current-close-evidence-screen |
| `current-account-rollforward` — Control rulaje și solduri declarate | mountCurrentCloseEvidence(rollforwards) · #current-close-evidence-screen |
| `draft-account-activity` — Fișă de activitate pe cont · ciorne | mountDraftLedgerReports(activity) · #draft-account-activity-screen |
| `draft-trial-balance` — Balanță de control a ciornelor | mountDraftLedgerReports(balance) · #draft-trial-balance-screen |

### Stocuri și bunuri — `space-stock-assets` (12)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `work-assets` — Bunuri și vehicule | assetView inline |
| `asset-custody` — Custodia și predarea bunurilor | mountAssetEvidenceWork(custody) · #asset-evidence-work-screen |
| `vehicle-fuel` — Kilometraj și consum vehicule | mountAssetEvidenceWork(vehicle) · #asset-evidence-work-screen |
| `asset-depreciation` — Proiecții de amortizare internă | mountAssetDepreciation · #asset-depreciation-screen |
| `stock-work` — Gestiune stocuri | stockView inline |
| `stock-counts` — Inventare fizice de lucru | mountStockCounts · #stock-counts-screen |
| `stock-replenishment` — Necesar de aprovizionare | mountStockReplenishment · #stock-replenishment-screen |
| `stock-lots` — Loturi și termene de expirare | mountStockEvidenceWork(lot) · #stock-evidence-work-screen |
| `stock-landed-cost` — Repartizarea costurilor accesorii | mountStockEvidenceWork(landed) · #stock-evidence-work-screen |
| `production-variance-evidence` — Abateri consum și rezultat | mountProductionVarianceEvidence · #production-variance-screen |
| `product-contribution-evidence` — Contribuție pe produs · selecție | mountProductContributionEvidence · #product-contribution-screen |
| `stock-recipes` — Rețete și necesar materiale | mountStockRecipes · #stock-recipes-screen |

### Aprovizionare și recepție — `space-procurement` (4)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `supplier-quotes` — Oferte furnizori | mountProcurementWork(quote) · #procurement-work-screen |
| `purchase-commitments` — Angajamente de cumpărare | mountProcurementWork(commitment) · #procurement-work-screen |
| `purchase-receipts` — Recepții declarate și diferențe | mountProcurementWork(receipt) · #procurement-work-screen |
| `procurement-match` — Control comandă–recepție–factură | mountProcurementWork(match) · #procurement-work-screen |

### Taxi și transport — `space-taxi` (1)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `taxi-desk` — Dosar taxi | taxiView inline |

### Noutăți și finanțări — `space-intelligence` (3)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `fiscal-news` — Noutăți și finanțări | mountBriefing · #fiscal-news-screen |
| `grant-finder` — Finanțări și fonduri UE | mountFunding · #grant-finder-screen |
| `grant-reviews` — Analize finanțări | renderGrantReviews · #grant-reviews-screen |

### Integrări și cabinet — `space-integrations` (11)

| Canonical option | Existing renderer / mount / mode |
| --- | --- |
| `connections` — Conexiuni | connectionsView inline |
| `sorted-cabinet` — Sorted · gestiune | sortedView inline |
| `connectors` — Ecosistem software | connectorView inline |
| `anaf` — ANAF / SPV | Inline content() → pilot guard or import form |
| `export-manifest-control` — Control pachet SAGA | mountExportEvidenceControl(manifest) · #export-evidence-control-screen |
| `export-import-results` — Rezultat import SAGA declarat | mountExportEvidenceControl(results) · #export-evidence-control-screen |
| `exports` — Export SAGA | Inline content() → XML/CSV panels |
| `recovery-integrity` — Inventarul referințelor de stocare | mountRecoveryIntegrity · #recovery-integrity-screen |
| `audit` — Jurnal activitate | auditView inline |
| `!team-manager` — Echipă | Action team-manager → team manager modal |
| `!account-security` — Securitate cont | Action account-security → securityModal() |

## 3. Separate role surfaces (not counted as owner tools)

| Role / surface | Actual entry and route behavior | Required retained protections |
| --- | --- | --- |
| Owner / accountant | `render()`, `nav()`, `knownOwnerView`, 119 tools above, modal/profile actions, three presets | Worker account authorization, scoped firm checks, role-specific pilot gates, explicit confirmation and CAS/history; no permissions altered by visual presets |
| Staff / collaborator | `renderStaff()`, independent `.clientbar/.clientwrap` shell; assigned-firm selector, `#workflow-portal-staff-tasks`, `#workflow-portal-staff-docs`; `refreshStaff()` reads `/staff/clients`, `/staff/tasks?client=`, `/staff/documents?client=`; paging through `staffMore`, original download `/api/staff/documents/:id/file`, profile actions | Read-only for assigned firms. No owner catalogue, private reviews, financial reports, edits/approval or unassigned originals; server collaborator route allowlist remains unchanged. |
| Client / portal | `clientView()` and `clientHubView()`; `#workflow-portal-month`, `#workflow-portal-requests`, `#client-upload`, `#workflow-portal-hub`; camera/gallery, month selector, intake, requests/corrections, upload, explicit packet confirmation, document list, message/obligation/report hub; back and profile | Own assigned firm only. Preserve pending upload when switching period, explicit send/publish/submit semantics, private owner material never visible. `render()` routes non-accountants to portal instead of owner shell. |
| Anonymous | `init()` / auth / public landing with explicit setup/invite paths; owner hash only honored following valid owner auth | No private content flash, no synthetic or real client data in anonymous state; test blocked owner deep link. |

Role-specific account security actions belong in profile; do not make staff/client appear to have an owner settings tool even if account-specific security is permitted. Verify real Worker role gates, not CSS hiding.

## 4. Shared rendering families and CSS cascade

**Observed assets:** app imports 50 CSS files including `style.css`; current package uses Vite, plain JS markup, Manrope/Fraunces fonts and existing lucide-static icons. No React, Bootstrap, component kit or new dependency needed.

| Family | Actual patterns | Safe shared improvement |
| --- | --- | --- |
| Owner shell / everyday navigation | .shell, .sidebar, .main, .topbar, .mobile-nav, .mobile-drawer, .module-trail; `everydayView`, `workspaceBack`, `workflowRelated`, full catalogue details/search | Preserve all route IDs/actions, use one obvious current location + breadcrumb, compact side/menu groups, stable keyboard focus and short labels; explicit all-tools |
| Mounted registers (89 incl control) | placeholders #…-screen; many use .panel/.panelhead/.section, .task-list/.task-row/.task-main/.task-controls, .field, .notice, .btn, .pill, .monthly-stats; multi-mode reused mounts | Normalize heading, filter band, selected firm/date context, accessible status/empty/pending/stale/errors, primary action spacing, output cards and row action hierarchy through shared scoped CSS; individual form changes require inspecting each module |
| Inline registers (26) | `hero/panel/field/select/button/table`, `bindForms()`; e.g. documents filter tabs, partner-aging, bank, tracker, work, cashbook, stock, controls/exports | Standard filter/action placement, retained existing business inputs, wrap long strings, local table scrolling, sticky actions only where not covering fields |
| Four modal actions + other row/modal flows | `modal(title,html,wide)` + close, focus trigger; .modalback/.modal, existing confirmations/field errors, row dialog actions | Distinct read/edit/review confirmation, named dialog, focus restoration, scroll independent on mobile, actionable error summary, avoid nested modal rewrites |
| Complex workflows | hub inbox/read states, mail and migration file previews, grant workflow, document image/PDF preview, daily/monthly dashboards/control centre, multi-line allocations, export evidence, payroll pseudonyms | Bespoke interaction pass; do not flatten their states or alter source data, eligibility, number/date meaning or exact revisions |
| Staff/client portals | .clientbar/.clientwrap, .client-welcome, .workflow-portal-jumps/cards, .task-row and upload widgets | Portal-specific spacing/typography, actionable jumps, no owner UI or owner capabilities added |

Verified import order at this baseline: scoped module CSS first, `briefing.css`, `grant-match.css`, `grant-workflow.css`, `landing.css`, then `style.css`, `control-centre.css`, `workspace-presets.css`, `workflow-redesign.css`, `everyday-navigation.css`, final `harvest-palette.css`. Important: later base selectors may override earlier equally specific components; avoid an unscoped final CSS patch that breaks old views. Full import list:
- `src/hub-inbox.css`
- `src/mail-inbox.css`
- `src/mail-forward-ui.css`
- `src/commercial-service-plans.css`
- `src/practice-fees-renewals.css`
- `src/export-evidence-control.css`
- `src/fiscal-evidence-work.css`
- `src/bank-coverage-controls.css`
- `src/bank-continuity-review.css`
- `src/payroll-inputs.css`
- `src/payroll-evidence.css`
- `src/team-responsibilities.css`
- `src/team-capacity.css`
- `src/recovery-integrity.css`
- `src/saft-source.css`
- `src/historical-ledger.css`
- `src/stock-evidence-work.css`
- `src/finance-plans.css`
- `src/payment-instrument-evidence-ui.css`
- `src/document-security-review-ui.css`
- `src/production-variance-evidence-ui.css`
- `src/product-contribution-evidence-ui.css`
- `src/private-client-digest-ui.css`
- `src/payroll-variable-evidence-ui.css`
- `src/receivable-followup-cases-ui.css`
- `src/sales-delivery-match-ui.css`
- `src/sales-warehouse-evidence-ui.css`
- `src/supplier-gap-suggestions-ui.css`
- `src/activity-tariff-annex-ui.css`
- `src/owner-task-timer-ui.css`
- `src/practice-lifecycle-evidence-ui.css`
- `src/current-close-evidence-ui.css`
- `src/fiscal-account-evidence-ui.css`
- `src/channel-settlements-ui.css`
- `src/retail-tender-review-ui.css`
- `src/commercial-plans-work.css`
- `src/practice-review-work.css`
- `src/commercial-review-work.css`
- `src/asset-evidence-work.css`
- `src/procurement-work.css`
- `src/briefing.css`
- `src/grant-match.css`
- `src/grant-workflow.css`
- `src/landing.css`
- `src/style.css`
- `src/control-centre.css`
- `src/workspace-presets.css`
- `src/workflow-redesign.css`
- `src/everyday-navigation.css`
- `src/harvest-palette.css`

Base `style.css` declares 264px desktop sidebar, max-width 1600px main, grid/flex/cards, typography and controls, semantic status/empty/error and many breakpoints (1160, 1050, 1000/999, 900, 650, 620, 600, 480, 380 etc). `workflow-redesign.css` styles stage/portal cards, related actions, skip link. `everyday-navigation.css` handles the new everyday groups and disclosures; one-column at <=767px. `workspace-presets.css` handles full search/group cards; 2 columns below 1100, 1 below 350; long labels need test at 390. `harvest-palette.css` is the last palette override: dark olive sidebar, paper and green CTA, includes public marketing selectors. Preserve it; target private shell with scoped additions rather than recoloring entire app again.

## 5. High-traffic workflow recommendations (hypotheses to validate, not browser-measured defects)

**P0:** Common shell, table and form foundations; keep critical limits and semantic statuses. A single stable filter bar should clearly distinguish firm, period and filter state; no implicit selection of different firm. Use visible confirmed context and an obvious reset, labels and clear `role=status` for pending. Existing filters sometimes live in S state and sometimes in isolated module state; some nav clears filters. Do not silently transfer a choice between different workflows. Keep explicit source-data drilldowns already present in control/day/month views.

**P1 — document intake and monthly close:** home → work/tasks or documents is already layered (focus, topic, tool); keep everyday cards but surface frequent actions shortcuts without exposing the whole catalogue. Documents uses received-month/type disclosures and local-list counts; keep local count separate from archive/work-month coverage. Audit upload dialog, review/corrections, document PDF/preview, pagination/empty, source-month semantics, rejected/invalid badges. On mobile keep primary upload/review and filter reachable; no fixed table width or bottom navigation obstruction. Work/monthly readiness/control centre/declaration queue must distinguish no data, verified local state, manually saved due dates and genuine blockers; do not represent task completion as fiscal closure.

**P1 — banking and commercial:** Bank/aging/tracker/invoice evidence compare different sources and have existing exact money/date logic. Give source labels and selected firm prominence; use tabular numeric alignment without mixing currencies. Multi-line forms (journal, stock recipes/receipts, cost projections, allocations) need responsive row grouping, compact consistent labels, explicit units, add/remove/preview, clear errors and result summary; do not normalize decimal inputs via floats or change line counts/constraints. Ensure no new financial side effects from visual convenience.

**P1 — collaborators/client:** Existing portal jumps are useful; strengthen heading/focus/empty state and prevent mobile nav or camera controls obscuring text. Preserve upload pending guard on month switch, explicit client packet confirm and report/message controls. Staff own source scope and next-page controls need clear read-only state. Owner hub separates private digest from published messages/reports; distinguish them visually.

**P2 — intelligence and setup:** Funding discovery needs provider facts vs manual review, unknown deadlines, stale cached data, scope and source citation visible. Briefing 14-day source filter stays; no invented clinical advice, eligibility, or fiscal conclusion. Integrations/pilot screens should retain disabled real credential actions. Catalogue search should show result count, no fake matches, preserve full options and all presets.

**Improvement sequencing:** (A) all-route shell/form/table baseline, with every tool rendered and screenshot/assertions; (B) bespoke high-traffic forms/intake, work and document preview, bank/tracker, hub, grant, account/security; (C) observed outliers from sweep, then any remaining detail forms. A CSS token pass may cover every screen visually but does not equal individualized redesign, functional penetration of every editor, or an authorization audit. Report exact touched files, routes with actual edits, smoke-only routes, and per-flow verified behavior separately.

## 6. Synthetic route sweep / regression plan

Use exact branch checkout and existing `npm test` / `npm run build`, then local Worker with **fresh isolated D1/R2** (all migrations sorted, no remote DB, never production credentials). Use local synthetic bootstrap or registration, test fixtures via existing APIs or controlled DB inserts for eligible edge cases. No external calls: stub/intercept BNR/RSS/grant/ANAF/Graph/Sorted/SAGA etc. at controlled local boundary with synthetic responses, record intentionally unavailable states; do not change app production authorization. No use of real client names, credentials, fiscal docs, contacts, PII, filing, payment, purchase or messages.

1. Build canonical manifest from `WORKSPACE_SECTIONS` flattened + control centre. Assert 119 unique actions, 115 `nav:` leaf tools and 4 dialogue actions. Add 13 workspace hubs, five focus sections and every preset-specific topic, `home`, `all-tools` as separate navigation tests; `space-taxi` alias expected. Test all three owner presentation presets, complete-search results and every action accessible, owner hash navigation, active/sidebar/breadcrumb state. Derive expectations from table above, not a hand-entered scanner count.
2. Authenticate synthetic owner and seed two firms, one with no records and one with varied data; also second workspace, client portal account, collaborator with exactly one grant. Use explicit route via full-catalogue button when available (stronger than changing hash); validate deep-link separately, modal actions by click/read state. Use dedicated local UI browser contexts/screens not production. Each route asserts expected mount root still connected/nonempty after async work, exact semantic heading or action/empty state, no browser console error/pageerror, no unexplained HTTP 4xx/5xx (expected permission, stale or missing-data tests explicit), no hidden global spinner. Wait for specific loaded/empty state rather than screenshot while mounting.
3. Run desktop 1440×900 and mobile 390×844 for **all 119 options**, plus constrained 320/360 widths and 768/1024 transitions for representative table/forms. For each route save screenshot, active route/title, expected renderer, viewport/scrollWidth and overflow offender, focusable action/label count, console/network trace, source fixture status; screenshots on error and optionally every screen. Page horizontal overflow must be zero (intentional local .tablewrap scrollers allowed if usable); no clipped form field, inaccessible dialog footer, hidden nav/heading, overlay or truncated long Romanian title/ID. Keyboard Tab, Enter, Escape, skip link, drawer focus restoration, modal close and return focus, reduced motion. Screenshot review is required; DOM checks alone cannot prove visual quality.
4. For all mounted and inline families, exercise a first read/filter with populated scope and an empty firm where supported; every multi-mode route separately. For forms that require data before content, select the synthetic firm and load. Probe stale/over-limit and network rejection in representative groups; rapidly navigate A→B while deferred A request resolves, verify no stale A HTML or data in B. Back navigation and owner switch reset private state. Explicit route sweep alone is smoke coverage, not every editor; group results by loaded, empty, unavailable/stubbed, exception, visual failure.
5. Deep representative user flows on both viewports: owner add firm + synthetic invoice upload/review/reject; archive query; monthly task/template preview; client packet intake/correction and upload pending guard; daily/control source drilldown; journal balanced draft; banking import/eligible match preview (no external bank), tracker stale/payment evidence with synthetic records only; stock product/location/receipt simulation; grant source/category/draft/match stale; hub explicit synthetic messages only in isolated DB and never external sends; settings read-only or synthetic invite without emailing. Assert exact source state, confirmations and audit events unchanged by styling; do not execute external integrations. Include forms with dynamic line rows, optional fields, decimals, multi-currency, required confirmation, correction reason, history and CAS conflict.
6. Staff/client role sweep: anonymous owner route prompts auth, never private data. Staff portal assigned firm tasks/documents, next-page/file access, no owner navigation or edit. Cross-firm/foreign object and direct owner endpoints reject. Client assigned firm portal month/camera/gallery/document correction and own hub reports, never another firm's or private owner-only views. Verify isolation using native Worker tests in addition to UI. Test owner→client/staff logout/login handoff, stale browser back and owner-only hash.
7. Maintain result ledger with route ID, actual scope, viewport, fixture, expected vs observed outcome, errors and screenshot paths. Gate release on zero missing tools, no unauthorized role surface/route, no uncaught runtime errors, no unresolved horizontal body overflow, every tested primary action usable, all existing native tests passing plus targeted regression tests. Keep known intentionally unavailable external services explicit; do not mark them working. Report exact commit and build asset hashes, number of smoke screens per viewport, deeper flows tested, blockers and changed routes. Do not publish or deploy the sweep data.

## 7. External design-reference review (no code/dependencies copied)

- [Tabler MIT license](https://github.com/tabler/tabler/blob/dev/LICENSE), [Tabler dashboard README](https://github.com/tabler/tabler/blob/dev/README.md): useful structural inspiration for compact app shell, cards, filterable tables, consistent form sections and responsive hierarchy. Preserve native Harvest CSS/DOM and existing icons. Do not install the Bootstrap-based kit, its third-party assets or charts: their own licensing differs, and adding the kit would expand cascade/runtime and dependency surface. The README itself distinguishes bundled third-party licenses including chart libraries.
- [GOV.UK Frontend MIT license](https://github.com/alphagov/govuk-frontend/blob/main/LICENSE.txt), [repository licensing notes](https://github.com/alphagov/govuk-frontend), [error summary](https://design-system.service.gov.uk/components/error-summary/), [validation pattern](https://design-system.service.gov.uk/patterns/validation/): borrow conceptual accessibility patterns only: clear visible labels, linked error summary and consistent field-level errors, retaining submitted answers, clear confirmation and heading/focus. Documentation is separately OGL v3; do not copy prose, code or official branding. Use Romanian labels and Harvest warm palette.
- Legal/financial workflow semantics remain existing Harvest implementation. These references inform visual organization, not permissions, compliance or an accounting algorithm.

**Recommendation:** design the common private shell and semantic layout in existing CSS tokens; keep backend untouched, no external UI dependencies. Then test every canonical tool across roles and viewport, and prioritize specific form friction based on real synthetic observed findings instead of declaring all 119 workflows individually redesigned.

## Phase A — implemented coverage and verification

The shared module shell and responsive components apply to all 115 canonical owner
leaf views; the four catalogue modal actions keep their existing access and behavior.
The actual form/action order is additionally redesigned in these 21 views:

- Clients, documents, bank, private work.
- Grant finder (catalogue/matching/preparation states), grant reviews.
- Harvest AI, migration, historical staging, historical ledger, SAF-T evidence.
- Monthly readiness, declaration queue, declaration profiles, accountant control.
- Customer orders, partner price lists, prospect intake, payment proposals, invoice
  installments, cash forecast.

The other 94 leaf tools receive common typography, layout, controls, spacing,
headings and states, not a claim that every individual form was rewritten.
No new accounting capability, backend, migration, package, live integration or
production data is involved. Actual field selects remain; optional long content
uses keyboard-operable compact actions with visible focus. Existing permissions,
route IDs and data processing remain unchanged.

Native local D1/R2 and Chromium synthetic QA: 115 leaves at 390px and 1440px,
19 priority leaves at 768px (249 route visits); all four catalogue actions at
each size. Zero route errors or horizontal overflow in the final sweep. Captured
before/after key-page screenshots. Deep flows include actual registration,
empty cabinet first actions, creation and search of a synthetic firm, document
filters and scoped upload dialog, bank statement preview and explicit import,
private task creation, client/staff invitation and role checks; grant discovery,
private evidence review and ready/blocked/closed/stale distinctions.
External funding providers used controlled synthetic responses; this does not
verify production accounts, every populated form permutation, actual provider
availability or statutory applicability.

Phase B follow-up: individually streamline daily review, mail inbox, archives,
collaboration hub, tracker, receivable aging, cashbook, management, journal
drafts, work accounts, inventory, connections, exports, declarations and
commercial forms; then audit other populated settings/operations states before
claiming individual workflow completion across the full catalogue.
