# PairVoice participant experience and public documentation — staging release
Date: 2026-12-24. Target: participant experience ≥9/10, public integration documentation ≥9/10. Evaluation is a design and engineering assessment, not a measured satisfaction score until actual participant testing. Staging only; the production branch is not included.

## Product decision
The focus is repeat qualified participants: one account, clear next action, reliable work access and recovery, approved-work history, and discovery/application for distinct matching campaigns. Published compensation, wallet, ledger and payout settings are unchanged. Availability and eligibility are campaign-specific; no promise of guaranteed or unlimited work. One enrollment per campaign stays enforced; do not duplicate provider participation.

## Workflow map and responsibilities
1. Public marketplace: discover a published campaign, open its requirements and guide.
2. Sign up or sign in: verify individual identity, country/language, age and operational communications. Each participant owns their own account.
3. Pairing: link an existing partner by PairVoice code or request matching; each person must be eligible. PairVoice partner code is not a provider invitation.
4. Readiness: review exact published campaign legal documents and record both acceptances; check provider credentials, qualification, capacity, prior participation, device, samples and other gates. PairVoice does not waive checks.
5. Work: an authorized work attempt selects the supported device destination, uses provider credentials and campaign instructions; FunCrowd records and uploads externally. Participant checks all required uploads, then returns to report completion.
6. Review: explicit internal and external review. SUBMITTED, INTERNAL_QA and CLIENT_QA show wait/review rather than recording. REWORK_REQUIRED shows the current attempt and requires specific correction instructions; ON_HOLD tells participants to stop. No report is treated as provider acceptance.
7. Completion: APPROVED, PAYABLE, PAID and PAYMENT_FAILED retain approved work history (the last three are payout lifecycle states, not loss of approval); REJECTED/CANCELLED are distinct.
8. Return: account and eligible history are preserved. The dashboard recommends only distinct matching published campaigns, excludes all previous known enrollments and QA fixtures, and suppresses recommendations when history verification fails. Authenticated application reuses the existing verified profile, requiring explicit new age/communications confirmations and server-side campaign validation; the existing registration RPC enforces duplicate enrollment protection. It never trusts client-supplied identity, email, phone or market.

The UI invites participants to resolve their active project before applying for another from the dashboard. Campaign approval/capacity and operational readiness remain separately enforced. Existing general registration rules are unchanged.

## Implementation checklist
| Area | Change |
|---|---|
| Marketplace | Bilingual copy emphasizing clear work and returning for new eligible gigs, not payment transparency; published compensation remains |
| Dashboard | State-specific next action, history, new matching gigs, no inappropriate partner prompt for completed/review states |
| Consent | Connected to preparing/pending projects, bilingual loading and errors, explicit review checkbox, exact legal versions, retry and refresh |
| Work | Provider handoff checklist, rework guidance, help and recovery links; no simulated provider access |
| Returning enrollment | Authenticated endpoint using verified participant profile only; active profile, campaign publication, market/language, QA exclusion and existing registration RPC |
| Public docs | /guide and /integrations, EN/ES, accessible without account; lifecycle, provider boundary, catalog example and field reference, HTTP responses and onboarding checklist |
| Repository | This release record, PUBLIC_INTEGRATION_GUIDE.md, README links, prior FUNCROWD_PHASE_1_OPERATIONS.md |
| QA | Regression tests for state classification, language, docs, duplicate/QA/country filtering, verified identity, explicit acceptance, and three repeated CI cycles |

## Production release gate
- [ ] CI app: typecheck, full unit suite, three existing Phase 1 passes, three participant experience passes, build, dependency audit.
- [ ] CI database: migrations, all invariants, backup/restore drill, partner concurrency.
- [ ] Staging deploy and exact commit verification, smoke-test public guides in both languages and navigation three times.
- [ ] Controlled participant end-to-end round trip in an isolated QA project using separate verified identities, current legal documents, actual approved samples/credentials and provider confirmation; do not submit to a real client campaign during QA.
- [ ] Usability test with representative participants: first-step comprehension, account return, support/recovery, accessible mobile layout and completion; verify perceived score ≥9/10.
- [ ] Buyer verifies invitation scope and current recording requirements, correction/acceptance evidence, and authorized actual provider access. No official public FunCrowd API/webhook verified. No guaranteed availability.
- [ ] Explicit production promotion approval.

## Retention KPIs to capture in a controlled launch
Measure by market/campaign cohort: verified account-to-first eligible application rate; partner connection rate; readiness completion rate; median time to readiness; participant-reported submission to approval rate; rework and support rates; eligible participants returning to a different campaign at 30/60 days; second approved gig rate and participant satisfaction. Count only eligible distinct campaigns; never reward duplicate participation. No automated lifecycle outreach was added in this release; expansion depends on available campaigns, accurate marketing consent and delivery testing.

## Evidence location
Staging PR and CI provide versioned evidence for each code revision. Record live staging deployment SHA and public smoke checks in the release review after merge. Do not mark unexecuted provider or participant UAT as passed.

Initial functional revision `90a1cba637c6b1d0a17167574426ff9dc2b51589` passed GitHub Actions run [51685631083](https://github.com/miamicreme/pairvoice/actions/runs/51685631083): app typecheck, full tests, both three-cycle regression jobs, build, dependency audit, database migrations/invariants, backup/restore and concurrency checks. This is CI evidence, not live staging UAT. The revised landing copy and release documentation require a new green run on the final PR head.
