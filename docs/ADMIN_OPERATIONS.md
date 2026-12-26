# PairVoice Admin Operations

The admin surface is an operating console, not a mock dashboard.

## Live functions
- approved-revenue/contribution dashboard
- pair queue with real current states
- server-validated pair state transitions
- credential inventory
- encrypted credential bundle creation
- atomic next-available credential reservation
- credential release into recording state
- activity and audit evidence for privileged changes

## Credential security
Passwords are encrypted server-side with AES-256-GCM using PAIRVOICE_CREDENTIAL_ENCRYPTION_KEY. The database stores ciphertext, not raw passwords. Inventory GET responses return usernames/status only.

## Revenue protection
The generic transition endpoint cannot move a pair into APPROVED, PAYABLE, PAID or PAYMENT_FAILED. Those financial states require dedicated idempotent operations.

## Professional gamification
Mission Control shows launch progress and operating badges. Badges are display-only and never change eligibility, QA, credentials or money.

## Administrator console hardening
- Mission Control uses service-role-only SQL aggregates. QA providers, QA slugs, and explicit simulation flags are excluded from real approved-pair milestones. Currency totals stay separate; client-revenue gaps and unallocated entries need finance reconciliation.
- The role-aware navigation provides separate leads, participants, campaigns/pairs, QA, payments, growth, operations, release readiness, legal, and owner-only team/audit screens.
- QA filters before pagination (oldest pending work first); payout queues paginate, and latest attempts are joined only for returned payout IDs.
- Lead and participant search is role-restricted and paginated. Communication consent is displayed; no automatic marketing outreach or participant suspension is performed by these views.
- Campaign copying creates an **inactive draft** without provider credentials, invitation codes, bindings, legal documents, or recording history. Configure and certify a draft separately before publication. Campaign pausing removes it from public listing; review existing commitments before pausing. Publishing/resuming requires separate release signoff.
- The authenticated, email-verified configured owner may claim access when no active SUPER_ADMIN exists; a lower-privilege account cannot block owner setup. Other membership changes require an existing email-verified identity, active owner role, and audited reason; self-modification is prohibited.
- New payout enablement is not available in the console. Never bypass current sandbox and production authorization gates.
- Release readiness and the API use one shared configuration check; mobile-only FunCrowd destinations are valid, invitation scope is a hard gate, and both site locales plus campaign locale are checked.

## Validation and remaining signoff
Deploy migration 0051 to staging ahead of the application build, following rollback-only testing. Verify new routes as each role, run admin regression three times, run the full CI suite, and check browser/mobile views. Verify the real organizer-approved FunCrowd handoff, authorized normal sandbox worker send/recovery, and production-equivalent migration rehearsal before production promotion. No new production roles, provider access, or live funds are created by the migration.
