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

## NOT RUN (honest)

| Item | Reason |
|---|---|
| Real-device flows (share sheet, RTL layout, airplane mode, image picker upload) | no device/emulator in this environment → manual checklist in final report |
| Project image upload end-to-end | requires Cloudinary credentials (names only known); JSON create path verified, multipart-without-file verified by backend tests' payloads |
| Email flows (reset/switch/export mail) | no SMTP credentials; mock-mode paths exercised only |
| AI expert (Groq) | no `GROQ_API_KEY`; route/auth/usage wiring verified statically + by contract |
| Production PFE URL | UNKNOWN (not invented); release build must inject `EXPO_PUBLIC_API_URL` |
| Upgrade with real old session | migration logic unit-tested (25 network tests); old-token rejection path = backend 401 → mobile clear-session (code-verified, not device-run) |
