# APEX — test matrix (2026-12-28, fresh DB + fresh `npm ci`)

Environment: local PostgreSQL `127.0.0.1:55432` (schema from
`backend_pfe/migration/db.sql`, seeded by `run-local.sh --fresh`), backend
`:5000`, Vite frontend `:5173`, Expo **web** `:8081` driven by Obscura 0.2.9 +
Playwright-core. No emulator/device was started (user instruction: low RAM/CPU);
native results are **never** inferred from web results.

Automated suites after clean install + fresh DB:

| Suite | Result |
|---|---|
| Backend `node --test --test-concurrency=1 tests/*.test.mjs` | **PASS 82/82** |
| APP Jest | **PASS 45/45** (4 suites) |
| APP `npx tsc --noEmit` | **PASS** |
| Frontend Vitest | **PASS 1/1** |
| Frontend `npm run build` | **PASS** |

Raw evidence: `/tmp/opencode/obscura-matrix-results.json`,
`/tmp/opencode/obscura-matrix.log`, `/tmp/opencode/*-tests.log`,
screenshots `/tmp/opencode/shot-*.png` (session-local), `docs/errors.md`.

## APP screens (Expo web via Obscura unless noted)

| Screen / route | Steps | Expected | Actual | Console errors | Status |
|---|---|---|---|---|---|
| Onboarding `/onboarding` | open app fresh | slides + Skip | slides rendered; Skip → `/login` | ScrollView stack-overflow ×4 (see errors.md §2) | PASS (with recorded errors) |
| Login landing | Skip → landing → “Log in” | form opens | form opened (after the Link-asChild fix) | none new | PASS |
| Login form — wrong password | fill wrong password, submit | rejection feedback, stay on form | `401 Invalid credentials` toast/log, stayed on form | expected 401 logs only | PASS |
| Login form — correct credentials | fresh form, `qa.user@apex.local` | dashboard | `Hello, APEX`, dashboard cards | none | PASS |
| Dashboard `/` | reload page | session persisted | still authenticated after reload | none | PASS |
| Bottom tab: Projects | tap Projects | projects list | list rendered (also `/` home shows projects) | none new | PASS |
| Bottom tab: History | tap History | estimation history | `TOTAL ESTIMATED COST DZD 0…` rendered | none new | PASS |
| Bottom tab: AI Assistant | tap AI Assistant | chat screen | greeting rendered; `POST /api/ai/questions` 404 recorded | HTTP 404 (errors.md §4) | PASS (screen) / FAIL (questions endpoint) |
| Bottom tab: Settings | tap Settings | profile + rows | `qa.user@apex.local`, language row | none new | PASS |
| Settings → Arabic | open language modal, pick العربية | Arabic UI | Arabic labels rendered (الإعدادات…) | none new | PASS |
| Settings → English | open modal, pick English | English UI restored | English restored; create screen in English | none new | PASS |
| Create project — validation | submit empty name/type | localized required error | “Missing Field” style validation appeared | none new | PASS |
| Create project — type select | open Type dropdown, pick Residential | type selected | `Type Residential` shown | text-node errors ×6 (errors.md §3) | PASS (with recorded errors) |
| Create project — submit | name + Residential + Create | project in list | `Matrix Project` in list, DB row created | none new | PASS |
| Project details `/projects/:id` | tap project card | details + shortcuts | `Project Details`, Budget Overview, Start Calculation shortcuts | none new | PASS |
| Category shortcuts → Tiling leaf | tap Construction → Tiling | leaf form | `/category/…055?title=Tiling`, INPUT DIMENSIONS | none new | PASS |
| Leaf — Calculate | enter dimensions, CALCULATE ESTIMATION | results computed | `RESULTS Ready`, AREA + MATERIALS BREAKDOWN rendered | none new | PASS (script entered values yielding AREA 2000 m²) |
| Leaf — Save | SAVE TO PROJECT HISTORY | leaf persisted | DB: 1 material + 1 service row; total_budget recomputed server-side | none new | PASS |
| Forgot password screen | open via login link | form renders | reached via fixed Link; submit path not exercised end-to-end (no SMTP) | none observed | PARTIAL |
| Register screen | visit route | form renders | route exists; full registration via UI not driven this run (API register covered by tests) | — | NOT RUN (UI) |
| Verify OTP / Reset password screens | visit routes | forms render | not driven (needs emailed token) | — | NOT RUN |
| Chat send | AI tab loaded | send message | not sent (Groq key absent; `/ai/questions` 404 recorded) | HTTP 404 | NOT RUN |
| Settings: Personal info / Password / Plans / Subscription / Help / Terms / Privacy | visit each screen | screens render | routes inventoried (28 screen files); only Settings index driven in browser | — | NOT RUN (except index) |
| All calculations / Estimation history detail / Calculation details | visit routes | lists render | History tab rendered empty state; detail screens not driven | — | NOT RUN |
| Not-found screen | visit unknown route | fallback UI | not driven | — | NOT RUN |
| Backend down (UI) | kill backend, reload app | error state, no crash | onboarding (static bundle) rendered, 0 console errors; authenticated error screen not reached in probe | none | PARTIAL |
| Offline mode (browser) | `setOffline(true)` | offline handling | Obscura CDP lacks `Network.emulateNetworkConditions` | protocol error | NOT RUN |
| Expired access token (API) | expired JWT → `GET /me` | 401 | `401 AUTH_ERROR "Invalid or expired token"` | — | PASS |
| App restart while logged in | reload web page | session restored | restored (web reload) | none | PASS (web only) |

## Calculation & saving integrity (API + DB)

| Check | Expected | Actual | Status |
|---|---|---|---|
| Hand-calc LOW/MEDIUM/HIGH (area 20, waste 10%, rate 100, factor 2, services 17500) | 35,100 / 39,500 / 43,900 DZD | matches (engine golden tests) | PASS |
| Forged `sub_total` on save-leaf | server recomputes | persisted honest total | PASS (3/3 regression tests) |
| Forged `unit_price_snapshot` | ignored/recomputed | honest total persisted | PASS |
| Wrong-tier catalog price (HIGH price on MEDIUM project) | recomputed to MEDIUM | honest total persisted | PASS |
| Forged quantities | recomputed from field values | honest quantities persisted | PASS |
| Recalc with empty `service_lines` | stale services cleared | materials-only total (existing suite) | PASS |

## Web frontend (`frontend_pfe`, Vite)

| Check | Status |
|---|---|
| Dev server loads (`:5173`) | PASS |
| Vitest | PASS 1/1 (only example test exists) |
| Production build | PASS |

## Native (Android)

| Check | Status | Reason |
|---|---|---|
| Expo Go / dev build on emulator or device | NOT RUN | User instruction: no emulator at this stage (low RAM/CPU); no `adb` device connected |
| `adb logcat` capture | NOT RUN | No device; `adb` not on PATH in this environment |
| Native share sheet / PDF open / image picker | NOT RUN | Requires native device |
| Project image upload success | NOT RUN | Requires Cloudinary credentials (controlled failure verified in tests) |
| Email delivery (reset/switch) | NOT RUN | No SMTP credentials locally |
| AI expert success | NOT RUN | No `GROQ_API_KEY` (controlled failure verified in tests) |

## Summary

- Automated: backend 82/82, APP 45/45 + tsc, frontend 1/1 + build — all PASS on fresh DB + fresh installs.
- Browser (Obscura/Expo web): login, dashboard tabs, Arabic toggle, create project, open project, leaf calculate + save — PASS with recorded console errors (ScrollView stack overflow, stray text node, AI 404, external image 404s).
- NOT RUN: all native checks, most secondary screens' buttons, offline emulation, external-service success paths.
- `main` must not be tagged/merged until native + full-matrix verification is complete.
