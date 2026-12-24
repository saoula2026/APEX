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

## D7 — `verify_db.js` not run
- It imports `APP/server/config/database.js` (old server) — reading it is enough; running it would hit the old DB config. Recorded as superseded by local test DB.
