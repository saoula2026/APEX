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

Raw evidence: `/tmp/opencode/obscura-matrix-results.json` (+ `-matrix2-`/`-matrix3-` variants),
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
| Forgot password screen | open via login link, submit known email | generic success feedback | `POST /api/forgot-password` 200; “OTP Sent” feedback (no SMTP in local env) | none new | PASS |
| Register screen (logged out) | visit + empty submit | form renders + validation | 4 inputs rendered; validation path exercised | expo-router nav warning on authed deep-link (see errors.md §11) | PASS |
| Verify OTP screen (logged out) | visit route | form renders | rendered; copy shows “sent to undefined” defect (errors.md §11) | — | PASS (render) / FAIL (copy defect) |
| Reset password screen (logged out) | visit route | form renders | rendered with new/confirm fields | — | PASS (render) |
| Settings: Personal info | visit + read fields | current name shown | `APEX Local User` shown, email read-only | none new | PASS |
| Settings: Password / Plans / Subscription | visit each | screens render with data | password (email-verified copy), plans list, ACTIVE Trial + usage rendered | none new | PASS |
| Chat send | type + send message | no crash; controlled error without Groq key | message echoed, screen stable; no AI reply (no GROQ_API_KEY) | HTTP 404 `/ai/questions` (errors.md §4) | PASS (no-crash) |
| Not-found screen | visit unknown route | fallback UI | not driven | — | NOT RUN |
| Backend down (UI) | kill backend, reload authenticated dashboard | error state, no crash | “Something went wrong / Could not reach the server… Try Again”; backend restarted OK afterwards | connection errors expected | PASS |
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

| Settings: Help / Terms / Privacy | visit each; accordion interaction | content renders | help rendered + accordion tapped; terms/privacy content rendered | none new | PASS |
| Estimation history (with data) | visit after save | saved leaf listed | `TOTAL ESTIMATED COST DZD 3,950,000 Across 1 calculation(s)` | none new | PASS |
| All calculations | visit route | list renders | saved TILING leaf listed | none new | PASS |
| Calculation details by leaf id | open `/calculation-details/<project_details_id>` | details render | “Calculation Not Found — This calculation may have been removed” (errors.md §12) | — | FAIL |
| Project export button (web) | tap Export PDF Report | web export attempt recorded | button found + clicked; native file/share NOT RUN | none new | PASS (web button) |
| Backend down (authenticated dashboard) | kill backend, reload `/` | error state, no crash | “Something went wrong / Could not reach the server… Try Again” | connection errors expected | PASS |
| Logout | Settings → Log Out | back to login/landing | landing shown | none new | PASS |
| Auth-guard redirects | visit auth routes while logged in | redirect to dashboard | `/forgot-password`, `/verify-otp`, `/reset-password` deep-links redirect to dashboard while authenticated | expo-router nav warning on register deep-link | PASS (guard behaviour) |

## Summary

- Automated: backend 82/82, APP 45/45 + tsc, frontend 1/1 + build — all PASS on fresh DB + fresh installs.
- Browser (Obscura/Expo web): login, dashboard tabs, Arabic toggle, create project, open project, leaf calculate + save, settings sub-screens, history/all-calculations, chat no-crash, export button, backend-down error state, logout — PASS with recorded console errors (ScrollView stack overflow, stray text node, AI 404, external image 404s). Calculation-details by leaf id FAILS (“Calculation Not Found”).
- NOT RUN: all native checks, personal-info save persistence, plan switch confirm UI, password-change completion, delete-leaf UI, offline emulation (Obscura CDP lacks it), external-service success paths (SMTP/Cloudinary/Groq).
- `main` must not be tagged/merged until native + full-matrix verification is complete.
