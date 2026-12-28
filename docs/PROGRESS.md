# APEX Integration — PROGRESS (orchestrator-owned)

Last sync with git: 2026-12-28 (outer `fix/end-to-end-local-stack@acad990`, APP `fix/end-to-end-local-stack@a35a289`).
Rule: this file is written only by the orchestrator. Git wins on conflict.

## Repos / branches

| Repo | Path | main | develop | Notes |
|---|---|---|---|---|
| Outer (backend_pfe + frontend_pfe + docs) | `/home/ays/Apps/APEX/APEX` | `f57cc66` untouched | `release/integration` equals `acad990`; work is on `fix/end-to-end-local-stack` | no extra worktrees |
| Mobile APP (own repo) | `/home/ays/Apps/APEX/APEX/APP` | `c6adb4e` untouched | `release/integration` equals `a35a289`; work is on `fix/end-to-end-local-stack` | no extra worktrees |

## Current handoff (2026-12-28)

- Added the login Link-asChild single-style fix and a regression test. APP Jest:
  45/45; `npx tsc --noEmit` passed.
- Backend save-leaf now reruns the engine from DB budget type and submitted
  dimensions; client totals, prices, quantities and result objects are ignored.
  Forged-total tests: 3/3; full backend serial run: 82/82.
- Full-scenario fixture now creates a schema-valid formula with an invalid
  expression instead of violating the real resource-catalog FK.
- Frontend Vitest: 1/1.
- Local services: PostgreSQL `127.0.0.1:55432`, backend `:5000`, web `:5173`,
  Expo web `:8081`. Expo `--offline` conflicts with `--localhost`; the script
  uses `--offline` alone and Expo bound successfully. Fresh `npm ci` + fresh DB
  rerun: backend 82/82, APP 45/45 + tsc, frontend 1/1 + build.
- Obscura matrix runs (2 passes): login, dashboard tabs, Arabic toggle, create
  project, open project, leaf calculate + save, settings sub-screens, history,
  all-calculations, chat no-crash, export button, backend-down dashboard error
  state, logout, register/forgot/OTP/reset logged-out renders — PASS with
  recorded console errors in `docs/errors.md`. Calculation-details by leaf id
  FAILS ("Calculation Not Found"). Obscura cannot emulate offline mode.
- Obscura browser reached the authenticated dashboard after UI login; captured
  `/tmp/opencode/apex-after-login.png` and
  `/tmp/opencode/obscura-login-result.json` before the last restart. Browser
  reported 0 console errors, 3 RN web deprecation/fallback warnings.
- No adb devices are connected and no emulator was started (user instruction).
  Native app, `adb logcat`, plan-switch/password-change completion,
  delete-leaf UI, and external-service success paths remain NOT RUN.
- `docs/errors.md` and `docs/test-matrix.md` now exist and reflect both Obscura
  passes. Fixes were committed on `fix/end-to-end-local-stack` and merged
  locally into `release/integration`; keep `main` untouched (no tag/merge)
  until native verification is complete.

## Tasks

| ID | Task | Owner | Repo/Branch | Status | Last commit | Next step |
|---|---|---|---|---|---|---|
| W0-BE | Backend route/security audit | subagent (free model) | outer `audit/backend-contract` | MERGED | `cef7628` → merge `642f34e` | folded into plan §3 (S1–S15 + AppError arg-order bug, auto-renew, validation gaps) |
| W0-FE | Web reference audit | subagent (free model) | outer `audit/frontend-contract` | MERGED | `8bab368` → merge `259b372` | web sends budget_type on calculate; web never sends `?email=`; web refresh stores "undefined" refreshToken (web bug, read-only — report only) |
| W0-MOB | Mobile call-map audit | subagent (free model) | APP `audit/mobile-calls` | MERGED | `811c32e` → merge `ce83123` | in APP `docs/integration/mobile-audit.md`; confirms plan §1 + token-prefix logging `api.ts:153`, unused plan-switch confirm step |
| W0-PLAN | `docs/plan.md` + this file | orchestrator | outer `develop` | DOING | (this commit) | fold audit findings in |
| W0-DB | Local test DB (initdb `/tmp/opencode/apex-pgtest-data` @55432, db `apex_test`) | orchestrator | local only | MERGED (env, not a repo) | — | seed fixtures per test task |
| W1-T1 | Test setup mobile (jest/expo minimal) + typecheck/lint scripts | subagent `opencode/big-pickle` (free), reviewed by `opencode/deepseek-v4.1-flash-free` | APP `feature/test-setup` | MERGED | `6583c7d` → merge `994fab6` | verified on develop: 9/9 tests, tsc 0; worktree+branch removed |
| W1-T2 | Base URL single source `EXPO_PUBLIC_API_URL` + upgrade cache invalidation | subagent `opencode/mimo-v2.6-flash-free`, reviewed by `opencode/flint-v1.1-free` (APPROVE after rework) | APP `feature/base-url` | MERGED | `b6eef50` → merge `f6bf33e` | develop verified 25/25 + tsc; worktree+branch removed |
| W1-T3 | HTTP client + auth/refresh alignment (`x-lang`, envelope `{success,data}`, no mock fallback, no `any`) | subagent `opencode/deepseek-v4.1-flash-free`, reviewed by `opencode/muse-ember-1.1-free` (APPROVE) | APP `feature/auth-http` | MERGED | `719bf14` → merge `b46a4d3` | develop verified 40/40 + tsc; minors logged: hooks old-500 fallback → T4/W2-P4, export compat toast → W2-P3 |
| W1-T4 | Shared types/mappers vs real PFE shapes (incl. budget_type on calculate, service lines typed, skipped arrays surfaced) | subagent (Muse free, quota-killed) completed by `openrouter/z-ai/glm-5.3:free`; reviewed DIRECTLY by orchestrator (free-quota exhausted on both providers — deviation logged D11) | APP `feature/api-types` | MERGED | `674736d` → merge `a11bb27` | develop verified 44/44 + tsc; mockData deleted; screen budget_type wiring → W2-P2 |
| W2-P1 | Projects + categories screens vs PFE | subagent `opencode/deepseek-v4.1-flash-free`, reviewed by `opencode/big-pickle` (APPROVE) | APP `feature/projects-categories` | MERGED | `ed574ec` → merge `7aef48f` | develop verified 44/44 + tsc; minors: hardcoded EN fallback string in useProjects (i18n nit) |
| W2-P2 | Estimation flow (calculate/save/delete, budget UI, skipped warning) | subagent `opencode/deepseek-v4.1-flash-free`, reviewed by `opencode/big-pickle` (APPROVE) | APP `feature/estimation` | MERGED | `8339bb0` → merge `0a06f0e` | develop verified 44/44 + tsc; residual console.warn in screens (non-blocking, cleanup candidate) |
| W2-P3 | Files/export (server PDF download → device file/share) | subagent `opencode/deepseek-v4.1-flash-free`, reviewed by same-model session (APPROVE; big-pickle quota) | APP `feature/export-files` | MERGED | `525d7d9` → merge `a4fd377` | develop verified 44/44 + tsc; translation conflicts resolved by union; share-sheet = manual device check |
| W2-P4 | Profile + subscription/plans vs PFE | subagent `opencode/deepseek-v4.1-flash-free`, reviewed by same-model session (APPROVE; big-pickle quota) | APP `feature/profile-subscription` | MERGED | `7516ffc` → merge `d512a58` | develop verified 44/44 + tsc + EN/AR parity 459/459; switch-confirm token entry = manual device check |
| W2-B1 | Backend fix: ownership on estimation read / save-leaf / remove-leaf / export | subagent `opencode/muse-ember-1.1-free`, reviewed by Muse free (APPROVE) | outer `fix/ownership-estimation` | MERGED | `169c750` → merge `0a8feb2` | develop verified 14/14 backend tests; leftover: dead unscoped `getExportData` helper → Wave-3 cleanup |
| W2-B2 | Backend fix: recalc must always replace service lines (+ exchange_rate_snapshot null) | subagent `opencode/muse-ember-1.1-free`, reviewed via `openrouter/free` (APPROVE) | outer `fix/recalc-service-lines` | MERGED | `671803b` → merge `df065d0` | develop verified recalc suite green; worktree+branch removed |
| W2-B2 | Backend fix: recalc must always replace service lines | TBD worker | outer `fix/recalc-service-lines` | TODO | — | failing test first |
| W2-B3 | Backend fix: remove token/PII logging (`console.log(req)`, refresh body, export email/data dumps), 500 `stack` leak | subagent `opencode/deepseek-v4.1-flash-free`, reviewed by `opencode/big-pickle` (APPROVE) | outer `fix/log-safety` | MERGED | `3c33f5f` → merge `987feeb` | develop verified all 4 suites pass; worktree+branch removed |
| W2-B4 | Backend fix: exchange-rate safety (once/day refresh, zero/NaN guards) + engine unknown-var/select/zero-price guards | subagent `opencode/deepseek-v4.1-flash-free`, reviewed by `opencode/big-pickle` (APPROVE) | outer `fix/engine-input-safety` | MERGED | `0160d2b` → merge `b87589e` | develop verified 52/52 backend tests; worktree+branch removed |
| W2-B4 | Backend fix: exchange-rate silent defaults + per-calculate external call/write; engine unknown-var injection; select `""→0` | TBD worker | outer `fix/engine-input-safety` | TODO | — | business-rule-safe changes only |
| W2-B5 | Backend fix: broken `AppError` arg order (403/429 → 500 today) in authenticate/checkSubscription/checkUsage/rateLimit/authRateLimit | subagent `opencode/nemotron-3.5-lightning-free`, reviewed by `opencode/iceman-free` (APPROVE after rework) | outer `fix/apperror-args` | MERGED | `494036b` → merge `b0b103d` | live smoke local DB: 403 NO_SUBSCRIPTION + AR message confirmed; worktree+branch removed |
| W2-B6 | Backend fix: JWT_SECRET hard-coded fallback (switch token) fail-closed; dead duplicate `controllers/auth/subscription.service.js` removal (cleanup commit) | subagent `opencode/deepseek-v4.1-flash-free`, reviewed by `opencode/big-pickle` (APPROVE) | outer `fix/switch-secret` | MERGED | `55cc437` → merge `a070312` | develop verified 58/58; fallback literal remains ONLY in dead duplicate (Wave-3 cleanup deletes it) |
| W3-C1 | Integration + upgrade path (old cached URL/session) | orchestrator (direct) | APP `develop` | MERGED | — | migration unit-tested (25 network tests); bundle contains env URL only + legacy-host detector; old-token → 401 → clear-session code-verified; device upgrade check in manual list |
| W3-C2 | Cleanup: remove `APP/server/`, dead scripts/deps, debug logs (own commits) | subagent `opencode/deepseek-v4.1-flash-free`, reviewed by same-model session (APPROVE) | APP `feature/remove-old-server` | MERGED | `7a83c58` → merge `a35a289` | develop verified 44/44 + tsc + doctor 18/18 + export; tag `before-server-removal` kept; Railway deployment untouched (installed old builds still call it) |
| W4-QA | Full QA: unit (engine hand-calc), API local-DB, contract, expo-doctor, expo export, E2E scenarios | orchestrator (direct) | both `develop` | MERGED | — | `docs/qa-report.md`: backend 58/58, mobile 44/44, doctor 18/18, export PASS, integrated scenario PASS; device/external items NOT RUN with reasons |
| W4-REL | `release/integration` in both repos, remove worktrees, `docs/final-report.md` (Arabic) | orchestrator | outer `release/integration`, APP `release/integration` | DONE | — | release branches created from develop; worktrees removed; user merges to main |

| W3-BCLEAN | Backend cleanup: dead duplicate subscription.service, dead getExportData, disabled cronJobs + node-cron dep | orchestrator (direct, verified) | outer `chore/backend-cleanup` | MERGED | `62c0c4c` → merge `5f8e336` | 58/58 backend tests after deletion; `your-secret-key` now only in tests |

## Blocked

- PFE production URL for `eas.json` production profile: UNKNOWN (frontend `.env` has only `VITE_API_URL` name; value not read). Dev/test use local/LAN URL. Release build needs user-supplied value — does not block local QA.
- System PostgreSQL: no usable role (`ays` absent, sudo interactive). Workaround in use: self-contained initdb cluster in `/tmp/opencode` on port 55432 — local, throwaway.
- Email/SMTP, Cloudinary, Groq: names known, no values; those paths are NOT RUN locally (mocked at transport in tests or marked NOT RUN).

## Model constraint (user, 2026-12-25)

Only free models: OpenCode free (`opencode/*-free`, `$0` verified via model list) or OpenRouter free (`openrouter/*:free`). Current session + running audits: `opencode/muse-ember-1.1-free`. Future workers/reviewers pinned to a $0 model; reviewer ≠ author model where possible.
