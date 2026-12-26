# QA Report — APEX mobile ↔ backend_pfe (2026-12-26)

Environment: local only. Backend run against a throwaway local PostgreSQL
(initdb cluster `/tmp/opencode/apex-pgtest-data`, `localhost:55432`, db `apex_test`,
schema transformed from `backend_pfe/migration/db.sql` + `migrate_services.sql`).
No remote/shared/production DB was touched; no migrations/seeds run anywhere else.
Mobile tests: jest (jest-expo) in APP worktree. Expo export with
`EXPO_PUBLIC_API_URL=http://10.0.2.2:5000/api`.

## Automated results

| Check | Result | Evidence |
|---|---|---|
| Backend unit+integration suites (node:test, 7 files) | **PASS 58/58** | `node --test backend_pfe/tests/*.test.mjs` on develop: 58 pass, 0 fail (~20s) |
| — apperror-middleware (real middleware calls) | PASS 5/5 | 403/429 codes restored (was 500) |
| — estimation-ownership (HTTP, 2 users) | PASS 9/9 | cross-user 404s read/save/delete/export; owner PDF `%PDF` |
| — estimation-recalc | PASS 3/3 | recalc with `service_lines: []` → empty + materials-only total |
| — http-log-safety | PASS 6/6 | no `stack` in 500 body; plain-error statusCode/code honored |
| — engine-input-safety (fake repo) | PASS 28/28 | golden hand-calc LOW/MEDIUM/HIGH; unknown-var injection rejected; SELECT `""` rejected; zero price/waste skipped; rate/factor 0 throws |
| — exchange-daily (HTTP) | PASS 1/1 | today's seeded rate reused, no new log row, subtotal 22,000 exact |
| — switch-token-secret | PASS 6/6 | roundtrip; missing JWT_SECRET fails closed; fallback-forged token rejected |
| Mobile jest suites | **PASS 44/44** | mappers (25→44 across tasks), network migration, http-client helpers |
| Mobile typecheck | **PASS** | `npx tsc --noEmit` exit 0 on develop |
| `npx expo-doctor` | **PASS 18/18** | after removing invalid `android.usesCleartextTraffic` (baseline was 17/18) |
| `npx expo export` (android) | **PASS** | bundle builds; env URL inlined; legacy host only as migration-detector constant |
| Backend lint | **NOT RUN** | repo has eslint devDep but no eslint config file (`npm run lint` cannot run); workers ran `eslint --no-config-lookup` on touched files clean |
| Mobile lint | **NOT RUN** | no lint script/config exists in APP (pre-existing) |

## Integrated scenario (mobile-shaped HTTP payloads, local backend) — PASS

Register → refresh token → create project ×2 (201) → 3rd create **403 LIMIT_REACHED**
(trials enforced per subscription snapshot; fixture limit=2, production plan defines 5) →
calculate LOW/MEDIUM/HIGH totals **35,100 / 39,500 / 43,900 DZD** exactly hand-calculated
(area 20 m², waste 10% → 22, prices 4/5/6 USD, rate 100, factor 2, services 10×1,750) →
save-leaf 201 total 39,500 → export returns `%PDF` → delete leaf → total 0.

## Contract sweep

All mobile call paths in `src/api/api.ts` + `authApi.ts` map to real PFE routes
(`/login /register /refresh /forgot-password /reset-password /verify-reset-token /me
/plans /subscriptions* /categories* /projects* /calculate /estimation/save-leaf
/estimation/leaf /ai/questions|expert|faq/:id`); profile update uses `PATCH /me`;
no mobile call targets `/api/settings` (admin-only) or admin/blog/materials/services routes.

## Extended scenario run (2026-12-26, second pass — all scenarios executed)

Backend `tests/full-scenarios.test.mjs` (21 tests, real HTTP vs local DB) — **PASS 21/21**,
full backend total now **79/79**. New bugs found & fixed during this pass:
- **bcrypt 72-byte truncation** made every refresh token of a user interchangeable
  (rotation never revoked old tokens) — fixed with SHA-256 pre-hash in `auth.service.js`
  (register/login/refresh/logout). Existing users must log in once after deploy.
- `GET /verify-reset-token` without token returned 500 — now 401 `AuthError`.
- Remaining recipient-address logs in `emailService.js` removed.
Covered: auth lifecycle (weak password 400, duplicate 409, wrong password 401, rotation,
expired access/refresh 401, inactive 403, logout invalidation, forgot-password generic 200,
reset-token checks), plans/subscriptions (create 201/duplicate 409, usage shape, two-step
switch request→confirm 200, re-confirm 409, wrong-user token 400), projects (JSON 201,
multipart-no-file 201, multipart-with-PNG controlled 500 `INTERNAL_ERROR` no-stack with
server log proving failure is only `Must supply api_key` at Cloudinary), categories
(tree/root/children/leaf, invalid UUID 400), calculate (401 unauth, 400 empty values,
unknown formula controlled 500, broken-formula material in `skipped_materials`),
export-with-no-leaves 404, public materials/services/units/blog lists, AI questions+FAQ
200 with seeded question, AI expert controlled 500 without Groq key (no stack).

Mobile web drive-through (Expo web build + system Chrome headless, backend on localhost):
- **Upgrade simulation PASS**: legacy `@apex_resolved_api_url` + `customServerUrl` seeded
  pre-boot → both deleted, migration flag set, **0 requests to the old Railway host**,
  10 requests to the env backend, dashboard rendered with seeded session.
- **Arabic/RTL PASS**: full Arabic UI, mirrored RTL layout (screenshot-verified).
- **Create project via UI PASS**: form validation blocks missing TYPE (localized error),
  selecting type + submit creates the project (visible in list + DB).
- **Export via UI**: dialog opens; confirm on web fails gracefully with
  "Device document directory is unavailable" (expo-file-system has no documentDirectory
  on web — native-only; backend PDF path itself proven by HTTP tests). Native share-sheet
  remains a manual device check.
- **Offline PASS**: backend stopped → "Something went wrong / Could not reach the server"
  error screen + global "Connection Issue / Retry" feedback; no crash, no mock data.

## Still NOT RUN (honest)

| Item | Reason |
|---|---|
| Native share sheet / opening the downloaded PDF on a phone | no physical device/emulator; web build cannot exercise `documentDirectory` |
| Project image upload success | requires Cloudinary credentials; failure mode verified (`Must supply api_key` at upload step, controlled 500 to client) |
| Email delivery (reset/switch/export mail) | no SMTP credentials; mock-mode and token flows verified |
| AI expert success response | no `GROQ_API_KEY`; controlled failure verified, questions/FAQ verified |
| Production PFE URL | UNKNOWN (not invented); release build must inject `EXPO_PUBLIC_API_URL` |
| Upgrade on a real installed old build | simulated faithfully in browser (pre-boot legacy keys) + unit tests; physical install remains a manual check |
