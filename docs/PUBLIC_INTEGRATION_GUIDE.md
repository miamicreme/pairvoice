# PairVoice public integration guide (2026-12-24)

Canonical participant documentation: /guide?lang=en or /guide?lang=es.
Canonical public integration documentation: /integrations?lang=en or /integrations?lang=es.
The web pages are the current public reference. Staging review only until approved for production.

## Public catalog

GET /api/opportunities — no PairVoice API key, read-only. Response: { "opportunities": [...] }. Active, published campaigns only; staging can show explicitly flagged QA fixtures. Not a capacity guarantee.

Fields: slug, name, countryCode, languageCode, locale, accentTarget, participantCount, sessionCount, sessionMinutesMin, sessionMinutesMax, deviceRequirement, participantPayoutCents, payoutCurrency, payoutUnit, jobFamily, recordingMode, requiresPair, requirements. Nullable fields and variable requirements are possible; duration fields are rounded minute targets, not exact acceptance windows. Consumers must tolerate unknown fields and nulls. HTTP 200 catalog (possibly empty), 500 unable to load, 503 not configured; retry transient errors with backoff. See the web reference for example and field types.

## Participant lifecycle

Published offer → /join?campaign=SLUG&lang=en (or es) → authenticated individual identity → partner link/matching → published legal consent and readiness checks → authorized provider access → provider recordings and verified uploads → participant submission claim → internal/client verification → approved, rework, rejected or cancelled. On hold: stop work. Rework: current authorized attempt only.

The returning-gig dashboard filters out prior enrollments, nonmatching markets/languages and QA fixtures. Returning participants can apply using their verified account after explicit age and operational communications confirmations; the existing registration RPC remains the source of enrollment eligibility and duplicate protection. A new eligible campaign is not the same as repeating a one-per-participant campaign.

## Integration boundary and onboarding
PairVoice owns account, enrollment, partner, consent/readiness, work-attempt handoff and review. FunCrowd owns provider-side account, project, topics, calls and uploads. An authorized operator reconciles the provider evidence; no verified public FunCrowd API, webhook, SDK, SLA, automatic acceptance or project deep-link contract is claimed. Do not use internal authenticated endpoints as third-party integration APIs. No real credentials, audio, emails or invite codes belong in public documentation.

Before adding a provider: obtain authorization, define versioned market/language/eligibility/device and recording rules, samples, separate consent, access scope and capacity, project/attempt references, evidence and correction path, support escalation and a test environment. For more detail see FUNCROWD_PHASE_1_OPERATIONS.md (internal operational reference).

Release checklist and participant-experience engineering record: [PARTICIPANT_EXPERIENCE_RELEASE.md](PARTICIPANT_EXPERIENCE_RELEASE.md).

## Guided preparation, session reporting and correction
See [FUNCROWD_GUIDED_WORKFLOW.md](FUNCROWD_GUIDED_WORKFLOW.md). The bilingual participant checklist reports individual preparation and each current-attempt topic, organizer approval claim, duration and upload status. It never overrides official gates. Saved reports are required before FunCrowd participant submission; client verification remains manual. Private session routes are not integrations for third parties. QA can specify participant-facing correction text and topic numbers without exposing internal notes. The previous attempt is retained and uploads must be reconfirmed for the new attempt.
