# FunCrowd Phase 1 — controlled manual provider handoff
Date: 2026-12-24. Scope: canonical staging branch phase-2-production-workflow; never auto-submit to real campaigns or pay real funds during acceptance.

## Responsibility map
1. PairVoice: public acquisition, campaign/version, individual verified identities, eligibility, partner invitation/matching, consent and ten readiness gates including capacity and credentials.
2. PairVoice operations: obtain authorized per-campaign access from the buyer. Verify each campaign's invitation-code scope, recipient accounts, capacity and device support. Never reuse live credentials in staging or share another participant's password.
3. PairVoice: prepare a single idempotent provider work run only after readiness. Select the configured HTTPS mobile destination; do not substitute another OS store or invent a desktop recorder. The store link installs/opens the app, but is not a verified project deep link.
4. Participants: open FunCrowd on the supported phone, use assigned credentials/code and follow buyer instructions, connect with the assigned partner, complete and upload the specified conversations. Current public campaigns require 7 x 21–22 minutes (target). Spain strictly >20 and <24 minutes; follow campaign-specific recording rules, language, environment, utterance and prohibited-topic instructions. Exact authenticated in-app interactions remain subject to buyer confirmation.
5. Participants return to PairVoice and report external submission. It is a claim, not external receipt or approval. PairVoice records current run/attempt, deduplicates submissions and displays pending review.
6. Internal QA: confirm participant identity, correct campaign/version and two-person pairing; compare authorized provider submission evidence/session count, duration, upload status and quality expectations. If correction needed, record notes and an explicit rework decision; do not credit earnings. Rework increments attempt and keeps prior history; final rejection creates no earnings.
7. Client QA: verify accepted current submission against actual buyer/provider report. Record reference and non-sensitive verification notes in the admin QA console. Do not approve on self-report, screenshots alone without authenticated corroboration, or an unverified receipt. Direct approval API cannot bypass the FunCrowd review route. Manual verification is operator-attested; no official FunCrowd API or webhook is confirmed. 
8. Approval transaction creates each member's immutable earned share exactly once. Participant requests available balance using a verified payout method; sandbox worker verifies provider result before final reconciliation. No production payout until authorized live credentials and deployment approval.

## Campaign setup/launch checklist
| Field | US English | Spain Spanish |
|---|---|---|
| Active staging slug | us-english-v1 | es-spain-v1 |
| Provider | FUNCROWD | FUNCROWD |
| Published offer | USD 60/pair | USD 50/pair |
| Default equal split | 30/30 | 25/25 |
| Sessions/target | 7 / 21–22 min | 7 / 21–22 min |
| Provider access | Authorized credentials; campaign code absent in staging | Campaign invitation present; scope not confirmed |
| Mobile URLs | iOS and Android configured | iOS and Android configured |
| Desktop | No verified destination | No verified destination |
| Business-plan gross revenue | 100 + 5 | 75 + 4 |
| Business-plan gross spread | 45 | 29 |
| Staging economics discrepancy | base NULL, referral 0 | base 75, referral 0 |

Never silently change a published campaign version or claim revenue not contractually verified. Resolve the commercial configuration through versioned campaign management before scaling. Do not display stored invitation codes in screenshots or logs.

## Acceptance record
Canonical live deployment before this change: 65507b7274281ad4d8d3317caeada637fe1b113c. Active staging database is the original PairVoice Staging project; duplicate service and database are not the target. Existing staging SQL tests manual_external_work_adapter, work_access_rework, admin_earning_dedup passed in three rollback-only cycles each. This verifies SQL behavior, not real FunCrowd action or payout. Changed web code must pass build, typecheck, and the three-cycle application regression before deployment. Browser/device and authorized external-provider evidence are still required for end-to-end certification.

## Remaining operational dependencies
- Authorized US credential inventory and buyer confirmation of Spain invitation scope, campaign capacity and exact in-app flow.
- Provider-confirmed submission reference/report and accepted/rework/rejected notifications (manual process until authorized integration is available).
- Dedicated PayPal sandbox client ID, secret, webhook ID and receiver; no fake settlement.
- Two controlled separate participant inboxes, authorized QA admin, and isolated test campaign for three complete runtime cycles. Never send test recordings to real client projects.

## Documented in-app workflow (historical user-supplied guide, reviewed October 2026)
The illustrated FunCrowd Workflow Transcript and User Manual v2 was reconstructed from the owner's videos: it shows guidance and historical chat, not a successful authenticated live run. This detail is therefore an operating checklist to reconfirm for each current buyer campaign, not guaranteed UI or rules.

| Checkpoint | Participant / operator action | Evidence or exception |
|---|---|---|
| Samples | Each participant separately submits the organizer-requested sample and gets approval before paid recording. | Approved A and B; no duplicate participation. |
| Phone readiness | Both use supported phones, quiet separate places, Wi-Fi, adequate battery/storage, microphone permissions. | Each confirms campaign-specific setup; verify the older 4 GB guidance with buyer. |
| Account/profile | Register or use the assigned account; verify email; nickname/full name and profile/resume as required. | Both working profiles, correct provider registration emails (not passwords). |
| Project access | Project menu, use current full invitation supplied by organizer, join prescribed task, verify Available/Processing. | Correct project membership for both. Code is not partner invitation. |
| Topics | Obtain the current approved topic list and choose the required distinct topics; send for approval if required. | Approval and duration rules, not historical example task IDs or codes. |
| Partner connection | Recorder 2 shares exact FunCrowd registration email; Recorder 1 uses Partner to invite; Recorder 2 accepts. | Both connected to the same project and pair. |
| Consent/start | Follow app consent/signature prompts, full name matching nickname if asked; Recorder 1 chooses topic and starts the call; Recorder 2 accepts. | Correct topic/session; both consent. |
| Each conversation | Required opening phrase/recorder number/topic per buyer, natural balanced unscripted exchange, approved duration, no unwanted noise, keep app active. | Topic, actual duration, upload status, issue/rework. |
| Upload | End call, open upload list, upload and verify uploaded state. Keep screen active. Play back only as authorized. Do not unintentionally use destructive re-record control. | All required distinct topics uploaded, no missing/corrupt files. |
| PairVoice claim | Return and report completion of current attempt. | Participant claim only; review, don't pay. |
| Provider acceptance | Operator reconciles authorized report, all seven sessions, approval/rework/rejection. | Store current acceptance reference and verification notes; approval alone triggers ledger. |

Known differences: US historical guide says hold phone like normal call, while Spain supplied instructions say phone on table 10–20 cm away; never mix setup rules. Historical duration and topic-list counts conflict; use the applicable current version confirmed by buyer. Never copy historical credentials or compensation into a new campaign. Session-level provider reporting is currently a manual operations checklist, not yet a persisted PairVoice per-topic tracker.
