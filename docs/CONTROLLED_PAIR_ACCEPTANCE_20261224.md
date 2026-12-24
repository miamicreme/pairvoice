# Controlled pair acceptance — release gate

**Status: NOT CERTIFIED.** Local tests exercise public entry, language and redirect behavior only. Do not use a production participant, provider credential, or payment destination.

## Prerequisites
- Record commit SHA, staging URL, database project ref, and CI run.
- Verify staging URL and database project match isolated staging (not production), configuration and auth callback origin are correct, and required Edge/Resend secrets are present without printing values.
- Verify PayPal mode is explicitly sandbox with sandbox credentials and webhook; keep production PAYOUT disabled. Do not use real payouts for verification.
- Confirm two controlled, accessible inboxes, unique approved test phone identities, an isolated test campaign/version and permission to use recording-provider sandbox or a clearly labeled mock adapter. Do not send a dummy recording to a real buyer campaign.
- Verify actual reviewed Spanish/English legal documents exist for the specific staging campaign/version; use published versions, never invented translations.
- Ensure staging schema includes all candidate migrations (including 0041); reconcile drift, do not reset a live database.

## Evidence checklist
| Gate | Required evidence | Status |
|---|---|---|
| Public navigation | Run `npm run build && node scripts/verify-localized-entry.mjs` locally. Repeat against staging in browser with EN and ES settings. | Local fixture passed; staging pending |
| A and B sign-up | Two separate inboxes, unique identities and campaign enrollment; blocked duplicate identity. | Pending |
| Email | Real delivery to both controlled inboxes; confirmation GET does not consume token; explicit POST signs in; correct staging origin; campaign/partner context survives. | Pending |
| Pair | A shares code; B follows link; A accepts; both see same pair; a non-member cannot access it. | Pending |
| Recording | Readiness gates pass before work; sandbox/mock provider access, submission recorded once; PAUSED blocks new starts. | Pending |
| Review | Admin records test approval; pair advances; duplicate approval does not duplicate earnings. | Pending |
| Wallet | Earnings match approved campaign; reservation and idempotency checks pass; no cross-account data access. | Pending |
| Payout | Sandbox only: request, processing, provider reference, reconciliation, one ledger deduction, tracking in both admin and participant UI. No real funds. | Pending |
| Cleanup | Mark controlled test fixtures as such and reconcile sandbox artifacts; no production changes. | Pending |

Record test IDs, screenshots without sensitive tokens, timestamps and database state per gate. No gate is PASS solely because a homepage responds 200 or CI passes. Browser testing and actual inbox delivery cannot be replaced by mocked HTTP.
