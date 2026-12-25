# Staging release blocker closeout — 24 December 2026

Source validated: `cc9c60a3d7ab6df1af8ab813d0eac3c1066f9b6f`. Render's canonical staging service uses `phase-2-production-workflow`, not the unrelated historical `staging` ref. Production auto-deploys `main` after checks; do not merge main until acceptance is complete.

- Spain's supplied acceptance window is strictly more than 20 and less than 24 minutes (database bounds 1201–1439 seconds). Operational target remains 21–22 minutes. Marketplace clarifies the distinction without changing the published agreement. Buyer reconfirmation remains pending.
- QA fixtures are excluded from the production catalog, signup and work access, even if inadvertently seeded. On the exact configured staging hostname, QA fixtures remain available but are labeled simulation/no real payment and excluded from paid featured offers.
- Wallet lifetime totals use the service-only, currency-scoped summary RPC (0047), called after verified identity; activity bounds no longer truncate totals. Reserve and duplicate payout behavior remain controlled by the existing payout RPC.
- Audit search-path correction (0042) is incorporated unchanged from PR #5; it was already applied on the original staging database. The original staging database has the QA fixture; the production database has zero published active QA-tagged campaigns. The separate Pairvoice workspace staging service uses an old main deployment; it is not the target.
- PayPal live mode requires explicit production environment/site, and incomplete configuration prevents worker claims. Actual staging sandbox settlement is blocked pending dedicated sandbox client ID, client secret, webhook ID, and a sandbox receiver. No live transfer or fake settlement has been made.
- Non-forced `npm audit fix` resolved compatible dependency changes; Vitest upgraded to 5.1.2 to remove its remaining vulnerable transitive dependencies. Node 22.12+ on the existing 22.x line is now required.
- Staging SQL wallet summary, default-method/claim and reconciliation invariants passed three rollback-only cycles. Provider-confirmed end-to-end payout is not proven by these database simulations.
