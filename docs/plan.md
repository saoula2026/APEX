# APEX Mobile ↔ backend_pfe Integration Plan

> Orchestrator plan. Companion: `docs/PROGRESS.md` (live state), `docs/decisions.md`.
> Envelope (PFE, all JSON): success `{success:true,data}` (`backend_pfe/utils/http.js:30-32`);
> error `{success:false,error:{code,message,details?}}` (`http.js:42-47,92-99`).
> Language: header `x-lang: ar|en` (`backend_pfe/middlewares/lang.middleware.js:12-15`).
> Mobile base = single `EXPO_PUBLIC_API_URL` including `/api` (mirrors web `VITE_API_URL`, `frontend_pfe/src/api/api.js:6`).

## 1. Mobile call → PFE route map (evidence-verified core; audits append the rest)

| # | Mobile call (file:line) | PFE route (file:line) | Auth | Request diff | Response diff | Action |
|---|---|---|---|---|---|---|
| 1 | `authApi.login` POST `/login` (`APP/src/api/authApi.ts:67`) | POST `/api/login` (`routes/auth/auth.route.js:38`) | rate-limit 10/min | OK | `{accessToken,refreshToken,user{id,email,role,name},subscription}` (`services/auth/auth.service.js:151-161`) — mobile reads `.data.data` OK | OK (W1-T3: typed, no `any`) |
| 2 | `authApi.register` POST `/register` + `role:'client'` (`authApi.ts:76-78`) | POST `/api/register` (`auth.route.js:29`) | rate-limit | schema (`schemas/auth.schema.js:10-50`) has no `role`; Zod strips unknown keys by default | 201 same shape, `subscription:null` (`auth.service.js:90-100`) | ADAPT_MOBILE: drop `role` payload |
| 3 | `authApi.refreshToken` PUT `/refresh` (`authApi.ts:87-88`) | PUT `/api/refresh` (`auth.route.js:41`) | refresh token in body | OK | `{accessToken}` only, no rotation (`auth.service.js:196`) | OK |
| 4 | forgot/verify-reset/reset (`authApi.ts:90-97`) | POST `/api/forgot-password`, GET `/api/verify-reset-token?token=`, POST `/api/reset-password` (`auth.route.js:56-70`) | rate-limit | OK | `{message}` localized | OK |
| 5 | `usersApi.getProfile` GET `/me` (`APP/src/api/api.ts:432-435`) | GET `/api/me` (`auth.route.js:46`, `verifyToken`) | Bearer | OK | row `id,name,email,role,status,created_at` (`auth.service.js:371-381`) | OK |
| 6 | `settingsApi.updateProfile` PATCH `/settings` (`api.ts:521-523`) | ⚠️ PFE `/api/settings` is ADMIN-only GET/PUT (`routes/auth/settings.js:9-10`); user profile update is PATCH `/api/me` `{name,currentPassword?,newPassword?}` (`auth.route.js:48`, `auth.service.js:384-420`) | Bearer | **MISMATCH: path + payload** | — | ADAPT_MOBILE: use PATCH `/me`; language pref is stored? `users.language` col exists — include only if service accepts (it destructures name/passwords only → language not persisted; keep local-only, note in report) |
| 7 | `estimationApi.getCategories` GET `/categories` (`api.ts:450`) | GET `/api/categories` public (`routes/calculation/routes.js:26`) | none | OK | root rows only | OK after removing MOCK fallback |
| 8 | `getCategoryChildren` GET `/categories/:id/children` (`api.ts:454`) | GET `/api/categories/:id/children` (`routes.js:27`) | none | OK | OK | OK |
| 9 | `getCategoryLeaf` GET `/categories/:id/leaf` (`api.ts:458`) | GET `/api/categories/:id/leaf` (`routes.js:28`) | none | OK | `{...category,formulas[{formula_id,name,name_en,name_ar,expression,version,output_unit_symbol,fields[...]}],configs}` (`estimation.service.js:134-188`) | ADAPT types: mobile RawFieldDefinition missing `variable_name`/`field_type_name`/`field_type_id` used by engine semantics — add |
| 10 | `listProjects` GET `/projects` (`api.ts:464`) | GET `/api/projects` auth+subscription (`routes.js:40-45`) | Bearer+sub | OK | `total_cost` alias, `leaf_count` (`estimation.service.js:16-36`) | OK after removing MOCK fallback |
| 11 | `getProject` GET `/projects/:id` (`api.ts:472`) | GET `/api/projects/:id` auth (`routes.js:64-69`) | Bearer | OK | ownership-scoped in service (`estimation.service.js:38-57`) | OK |
| 12 | `createProject` POST `/projects` JSON or FormData image (`api.ts:476-486`) | POST `/api/projects` auth+sub+`checkUsage('projects_limit')`+rateLimit 20/min+`multer.single('image')` (`routes.js:47-62`) | Bearer | body schema `{name,description?,budget_type,total_budget?}` (`schemas.js:22-27`); FormData strings need coercion — verify `validate` behavior (W0-BE) | 201 project+estimation_id | TEST trial limit (403 `LIMIT_REACHED` / `NO_SUBSCRIPTION` / `FEATURE_NOT_AVAILABLE` from `checkUsage.js:73-104`) |
| 13 | `calculatePreview` POST `/calculate` (`api.ts:500`) | POST `/api/calculate` auth+sub+validate (`routes.js:31-37`) | Bearer+sub | **mobile `CalculateRequest` lacks `budget_type`** (`APP/src/api/types.ts:99-108`); schema defaults MEDIUM (`schemas.js:12`) → mobile always MEDIUM today. Extra keys (`project_name` etc.) stripped by Zod | engine result: `material_lines,service_lines,skipped_materials,skipped_services,subtotal_*,total_cost,budget_type,...` (`engine.js:289-316`) | ADAPT_MOBILE: add `budget_type` to payload+types+UI selector; surface skipped_* |
| 14 | `saveLeaf` POST `/estimation/save-leaf` (`api.ts:505`, payload `categoryId.tsx:660-696`) | POST `/api/estimation/save-leaf` auth+sub+usage+validate (`routes.js:79-86`) | Bearer+sub | schema requires `results,material_lines[{...}],service_lines?,leaf_total` (`schemas.js:31-60`); mobile sends extra keys in lines (stripped) but **server persists client-sent prices/sub_totals** (`estimation.service.js:366-406`) → B-fix analysis in §3 | `{estimation_id,project_details_id,total_budget}` recomputed from stored sub_totals (`:408-433`) | ADAPT_MOBILE typed payload; backend W2-B1/B2 |
| 15 | `deleteLeaf` DELETE `/estimation/leaf` body (`api.ts:506`) | DELETE `/api/estimation/leaf` auth+validate body (`routes.js:89-94`) | Bearer | OK | `{estimation_id,total_budget}` | OK after W2-B1 ownership |
| 16 | `getProjectEstimation` GET `/projects/:id/estimation` (`api.ts:489-496`, swallows all errors→`null`) | GET `/api/projects/:id/estimation` auth (`routes.js:71-76`) | Bearer | OK | estimation + `leaf_calculations[]` with service_lines (`estimation.service.js:192-298`) | ADAPT_MOBILE: stop swallowing errors; backend W2-B1 ownership (currently none in controller `:170-177` / service `:192`) |
| 17 | `exportProject` GET `/projects/:id/export` expecting JSON (`api.ts:509-511`, screen `index.tsx:115`) | GET `/api/projects/:id/export` auth+sub (`routes.js:97-103`) returns **PDF binary** `application/pdf` (`estimation.controller.js:376-379`) + optional email side-effect | Bearer+sub | query `?email=` optional unsupported by mobile | mismatch: mobile can't save binary via axios JSON path | ADAPT_MOBILE (W2-P3): fetch blob/arraybuffer → expo-file-system → share/save; backend W2-B1 ownership (export leaks other user's PDF today, `:213-215`) |
| 18 | plans GET `/plans`, `/plans/:id` (`api.ts:558-563`) | GET `/api/plans`, `/api/plans/:id` public (`plans.routes.js:14-15`) | none | OK | per W0 |
| 19 | subscriptions GET `/subscriptions/me`, `/me/usage`, POST, PATCH switch, POST confirm (`api.ts:529-552`) | `subscription.route.js:16-46` | Bearer (+sub on usage) | verify payload names vs schemas (W0-BE) | verify shapes vs `mappers.ts:393-473` guessing | ADAPT per audit |
| 20 | chat POST `/ai/questions|expert|faq/:id` (`api.ts:439-445`) | `/api/ai/*` (`routes/Ai/chat.route.js:26-42`) mounted `app.js:58` | per route file | verify (W0-BE) | verify | per audit |
| 21 | profile image URLs via `imageResolver.ts:35` strip `/api` | Cloudinary absolute `image_url` stored (`estimation.controller.js:152-157`) | — | relative-path assumption may break with absolute URLs | resolver must pass absolute http(s) through | ADAPT_MOBILE (W1-T3) |

Unused-by-mobile PFE surface (no mobile action unless screens exist — W0-MOB decides): blog (`/api/blog/*`), materials/services admin CRUD, units, admin modules/dashboard, settings admin. Mobile must not call admin routes.

## 2. Waves & tasks

Wave 0 (done/doing): audits W0-BE/W0-FE/W0-MOB (parallel, disjoint write scopes), this plan, local test DB.
Wave 1 (serial, APP): T1 test setup (`package.json` owner) → T2 base-url+upgrade (`config.ts,network.ts,eas.json,.env.example`) → T3 http/auth (`api.ts,authApi.ts,authService.ts,imageResolver.ts`) → T4 types/mappers (`types.ts,mappers.ts,mockData.ts` deletion).
Wave 2 (parallel APP, disjoint files): projects/categories screens · estimation screen · export/files · profile/subscription screens. Parallel backend (outer, disjoint files): B1 ownership (`estimation.controller.js,estimation.service.js` read paths) · B2 recalc service lines (same service file as B1 → **sequential if both touch saveLeafResult**; B2 owns save path, B1 owns read/export paths — split by function, still sequential merges) · B3 log/stack safety (`http.js`, auth.controller, estimation.controller logging — overlaps B1 controller → sequence B3 after B1 or assign logging-only hunks to B1) · B4 engine input safety (`engine.js,evaluator.js,repository.js,exchange.service.js`).
Wave 3 (serial): integration/upgrade QA on `develop`, cleanup task (`feature/remove-old-server`: delete `APP/server/`, fix `package.json` scripts, prove unused by grep+`expo export`), tag `before-server-removal` in APP.
Wave 4: full QA matrix → `docs/qa-report.md`; `release/integration` both repos; remove worktrees; Arabic `docs/final-report.md`.

Every task: branch `feature/*` or `fix/*` from `develop` in its repo, own worktree, TDD (failing test → fix → green), orchestrator merges `--no-ff` after checks (`tsc`, tests, layer-appropriate lint), rollback = revert merge commit.

## 3. Backend correctness/security suspects (confirm → failing test → smallest fix)

| ID | Suspect | Evidence | Fix direction (web-compatible) |
|---|---|---|---|
| S1 | No ownership on GET estimation | `estimation.controller.js:170-177` → `estimation.service.js:192-198` (no user filter) | scope by `req.user.userId` (join projects), 404 when not owned |
| S2 | No ownership on save-leaf | controller `:183-188`, service `:302-311` estimates lookup by project only | verify project owner == token user before write |
| S3 | No ownership on remove-leaf | controller `:194-199`, service `:439-446` | scope delete via estimation→project owner |
| S4 | Export IDOR + auto-email | controller `:213-228` (project check discarded; estimation fetched unscoped), `:348-372` emails owner by default, logs email | 404 if project not owned; keep email side-effect only if web depends on it (W0-FE decides) else document; remove email/data logs |
| S5 | Recalc leaves stale service lines when new set empty | service `:385-406` deletes only inside `if (service_lines.length>0)`; materials always deleted `:333-336` | always delete service lines on update path |
| S6 | Client-trusted prices/totals on save | `schemas.js:39-59`, service `:366-406` persists client `unit_price_snapshot/sub_total`; total recomputed from those | minimal safe step: ownership (S2) + recompute `sub_total=round(qty*price,2)` server-side and reject negative mismatch? Full reprice from catalog = behavior change → if catalog lookup changes web totals, report as business question instead of guessing |
| S7 | Silent exchange fallbacks + write-per-calculate | `exchange.service.js:20` default factor 1.7, `:61` fallback 134.0, external API + INSERT log on **every** calculate (called `estimation.controller.js:76`); engine reads `exchange_rate_log` latest (`repository.js:175-183`, `|| 134.0`, no staleness/zero guard) | remove controller call side-effect (engine already reads DB); guard zero/NaN rate → error instead of 0-priced totals; keep DB rate source. Changing default-rate policy = business question if it alters totals |
| S8 | Unknown field keys injected into formula vars; select `""→0` | `engine.js:389-433` (`vars[k]` for unknown k; `Number(v)` for select) | ignore/reject unknown keys; select must be finite number or numeric string non-empty |
| S9 | Tokens/PII in logs; 500 stack leak; whole-req log | `estimation.controller.js:69` `console.log(req)`, `:220,337,356`; `auth.controller.js:60` logs refresh token; `http.js:108` returns `stack`; engine per-material logs `engine.js:16-19,94-147,245-248` | delete/guard logs; drop `stack` from response body (web reads code/message/details only — `frontend_pfe/src/api/api.js:104-112`) |
| S10 | JWT fallback secret for switch-confirm | `services/auth/subscription.service.js:482,492` `process.env.JWT_SECRET \|\| 'your-secret-key'` (also duplicate file under controllers/) | fail closed when unset — check web always has it set in prod env (cannot verify value; behavior when set = unchanged) |
| S11 | `x-user-id` trusted fallback | `estimation.controller.js:126,134,148,210` | after auth middleware it's shadowed; remove fallback to prevent future bypass (web sends Bearer, verify W0-FE) |
| S12 | Skipped materials/services look complete | engine returns `skipped_*` (`engine.js:301,307`); mobile ignores them (grep: no `skipped` in APP) | mobile surfaces warning with names; totals unchanged (no silent repricing) |
| S13 | Zero budget prices | `engine.js:118-123` `min_price_usd ?? unit_price_usd` — 0 passes through → free materials | treat `<=0`/NaN price as configuration error for that line → skipped with reason (visible) rather than 0 total; confirm with test |
| S14 | Logout scans all refresh tokens | `auth.service.js:209-215` | verify JWT → scope query by userId (same result, less exposure/perf) |
| S15 | Duplicate subscription.service files | `controllers/auth/subscription.service.js` vs `services/auth/subscription.service.js` | W0-BE identifies live import; cleanup only if provably dead |

Business questions (do not guess): rounding policy; whether market factor should also apply to services; service pricing ignoring budget_type/exchange (`engine.js:238-243`); email-on-export default; stale-rate max age.

## 4. Test/QA plan

- Mobile: add minimal jest setup (W1-T1) — unit tests for mappers/network migration/auth refresh shape; `tsc --noEmit`; `expo-doctor`; `expo export` (needs `EXPO_PUBLIC_API_URL` set locally).
- Backend: node:test (built-in, no new dep) unit tests for engine/evaluator with hand-calculated fixtures (fake repo), API tests against local `apex_test` DB only (auth, ownership S1–S4, recalc S5, trial limit, budget LOW/MED/HIGH hand-verified, Arabic error via `x-lang`).
- Contract: script/checklist mapping §1 rows to live responses (local server) — signup→login→refresh→create project→limit→calculate×3 budgets→save→recalc→delete→export PDF magic bytes→upload image (Cloudinary path NOT RUN without creds; project create without image must pass).
- Device-only → manual checklist in final report (RTL rendering, airplane mode, share sheet).

## 5. Baseline (pre-existing, not regressions)

- APP `main@c6adb4e`: `npx tsc --noEmit` exit 0; `npx expo-doctor` 17/18 — FAIL `android.usesCleartextTraffic` not allowed in `app.json` schema.
- No lint/test scripts in APP `package.json`; `npm audit` 53 findings at install (not auto-fixed).
- Pre-existing unstaged deletion `APP/api-contract.html` — preserved, never staged.
