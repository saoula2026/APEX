# Decisions log (append-only)

## D1 — Free models only (user instruction, 2026-12-25)
- Problem: subagent/reviewer model selection must not incur cost.
- Options: (a) default session model for all; (b) pin each dispatch to a verified $0 model.
- Choice: (b). Orchestrator + running audits use `opencode/muse-ember-1.1-free` ($0). Future workers pinned to OpenCode free or OpenRouter free IDs verified via the model catalog (cost input/output = 0). Reviewer uses a different free model than the author when available.
- Evidence: model catalog query 2026-12-25 (opencode free list, openrouter free list).
- Revert: dispatch without `model` (session default).

## D2 — Work in `develop` worktrees, never on `main` checkouts
- Evidence: APP main worktree carries pre-existing unstaged `D api-contract.html`; outer main untouched at `f57cc66`.
- Choice: outer worktree `/tmp/opencode/apex-outer-develop`, APP worktree `/tmp/opencode/apex-app-develop`, both on `develop` branched from `main`. Feature/fix branches + worktrees per task; `--no-ff` merges by orchestrator only.
- Revert: delete worktree/branch; `develop` can be reset to `main` (nothing pushed).

## D3 — Local test DB via throwaway initdb cluster (no system PG, no remote)
- Problem: system PostgreSQL has no usable role for us (`ays` role absent; postgres peer requires interactive sudo). `backend_pfe/migration/db.sql` is a context-only dump (its own line 1 warning; `USER-DEFINED` enum types lost; forward FK references) — not runnable as-is.
- Choice: initdb cluster at `/tmp/opencode/apex-pgtest-data`, port 55432, db `apex_test`, trust auth **localhost-only**. Schema for tests = dump transformed in `/tmp` (FK constraint lines dropped, enum types → `text`, `::type` casts removed) + `migrate_services.sql` applied verbatim. This is a test fixture, NOT a production migration proposal.
- Evidence: `backend_pfe/migration/db.sql:1-8`, `migrate_services.sql:1-18`; initdb started and schema applied 2026-12-25 (33 tables).
- Revert: `pg_ctl stop`, delete `/tmp/opencode/apex-pgtest-data`.

## D4 — PFE production URL UNKNOWN; no URL invented
- `frontend_pfe/.env` contains only the NAME `VITE_API_URL` (value not read). Backend has no committed `.env`.
- Choice: mobile reads single `EXPO_PUBLIC_API_URL`; `eas.json` production profile left without a hard-coded old-Railway value (placeholder documented in `.env.example`). Local QA uses `http://<LAN>:5000/api` / emulator `10.0.2.2`.
- Revert: set the env value at release build time.

## D5 — One-time upgrade invalidation of cached URL + tolerant session
- Evidence: `APP/src/utils/network.ts` probes production Railway first, caches winner in `@apex_resolved_api_url`, honors `customServerUrl` above env; tokens issued by old server share JWT shape but different DB/secrets on PFE.
- Choice: on boot, if cached/custom URL contains `pfe1-production.up.railway.app`, delete both keys once (versioned flag). If PFE refresh rejects the stored refresh token, existing `handleInvalidToken` path clears session → login. No forced logout for users already on PFE.
- Revert: remove the migration block; keys are re-creatable.

## D6 — Backend fixes must stay web-compatible
- Fix only where web behavior is preserved (ownership checks, stale service-line deletion, log/stack removal, input validation that web already satisfies). Anything needing a business rule (rounding, what market factor applies to, service budget pricing, email-on-export default) → keep behavior, list in final report questions.
- Evidence: current behaviors cited per-fix in `docs/plan.md` §3.

## D8 — Export email: drop arbitrary `?email=` destination, keep owner-email default (W0-FE evidence)
- Problem: `GET /api/projects/:id/export` emails the PDF to any `?email=`/body address (open relay-ish) or, by default, silently to the account owner on every export (`estimation.controller.js:343-372`).
- Evidence: web audit — web never sends `?email=` and ignores `X-Email-*` headers/filename (`frontend_pfe` export flow). Removing the arbitrary-destination override cannot break web.
- Choice (for W2-B1): ignore client-supplied email destinations; keep sending to the account owner's own address (existing visible behavior via inbox) but stop logging addresses; mobile will surface `X-Email-Sent` state honestly. If product wants no auto-email, that's a business question in the final report, not a silent change.
- Revert: restore the query/body read (one block).

## D11 — OpenCode free quota exhausted; switched to OpenRouter free (2026-12-26)
- `opencode/muse-ember-1.1-free` (and other OpenCode free) hit "Free usage limit reached" on subagent dispatch (B2 review + T4 worker errored). No Muse model exists under `openrouter` in the catalog (checked).
- Choice: remaining workers/reviewers pinned to verified-$0 OpenRouter free models (e.g. `openrouter/z-ai/glm-5.3:free`, `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`). Still zero paid models (D1 preserved). Reviewer ≠ author model maintained.
- Revert: switch pin back to `opencode/muse-ember-1.1-free` when quota resets.

## D10 — Remaining workers pinned to Muse free (user, 2026-12-25)
- User asked to continue with "Muse from OpenRouter". Catalog check: no Muse model is listed under provider `openrouter`; the only Muse is `opencode/muse-ember-1.1-free` (input/output cost 0, active). All further dispatches (workers + reviewers) pin `opencode/muse-ember-1.1-free`. Paid models remain prohibited (D1).
- Revert: dispatch without `model` pin.

## D9 — Test quality gate: tests must exercise production code (from W2-B5 review)
- A submitted test suite that constructs the buggy pattern itself and asserts the buggy outcome was rejected even though the fix diff was correct. Regression tests must import/call the real functions and fail on pre-fix code (red→green evidence required from the author).
- Evidence: `backend_pfe/tests/apperror-middleware.test.mjs` at `8b4d8ea` (tautological); rework dispatched 2026-12-25.

## D7 — `verify_db.js` not run
- It imports `APP/server/config/database.js` (old server) — reading it is enough; running it would hit the old DB config. Recorded as superseded by local test DB.
