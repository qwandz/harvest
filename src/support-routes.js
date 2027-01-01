// The first part of every address Harvest itself defines. Anything else in an address may identify somebody
// and is never stored with an error. A test keeps this list complete.
export const API_AREAS=new Set(`access-request account accountant activity-tariff-annex advance-settlement anaf anaf-filing anaf-pdf anaf-transport anaf-validator annual-finance-work
archive asset-books asset-close-work asset-depreciation asset-evidence-work assistant audit bank bank-continuity-review bank-coverage-controls bnr
cashbook channel-settlements client client-confidential client-profiles clients close-studio commercial-catalog commercial-contracts commercial-drafts
commercial-plans-work commercial-recipients commercial-review-work commercial-service-plans company-lookup connections connectors control-centre
cost-centres counterparties current-close-evidence daily-alerts daily-review daily-takings declaration-desk declaration-profiles declaration-queue
declaration-work declarations deferred-schedules document-index document-kind-review document-lifecycle document-security-review documents
draft-ledger-reports etva-reviews export-evidence-control exports fgo-report finance-plans finance-review firm-activities firm-books
fiscal-account-evidence fiscal-dossier fiscal-evidence-work fiscal-news fiscal-rules form-status funding grant-calls grant-catalog grant-matches grant-reviews
grant-studio grants health historical-ledger historical-staging hub institution-evidence institution-profile integration-relay-key integration-requests
integrations invite invoice-evidence invoice-origins invoice-tracker journal-bulk-correction journal-drafts law-sheets login logout mail-forward
mail-graph mail-inbox management-report me messages mfa mfa-reset month-flow month-path monthly-readiness native-ledger news-tasks notifications
onboarding originals owner-task-timer paper-requests paperwork partner-aging payment-instrument-evidence payroll payroll-evidence payroll-inputs
payroll-variable-evidence personal-data pfa-register plan-interest platform portal practice-fees-renewals practice-lifecycle-evidence
practice-projects-work practice-review-work practice-worklog private-client-digest procurement-work product-contribution-evidence
production-variance-evidence receivable-followup-cases recovery-integrity register registry reminders reports request-triage retail-tender-review
saft-runs saft-source saft-validation-evidence saga saga-compare saga-receipts sales-delivery-match sales-warehouse-evidence setup sorted-bridge
sorted-cabinet staff stock-counts stock-evidence-work stock-recipes stock-replenishment stock-work supplier-gap-suggestions takeover tasks tax-vector
team team-capacity team-responsibilities trade-month work-accounts work-assets workspace-preset year-opening z-devices z-evidence z-summary`.split(/\s+/));
