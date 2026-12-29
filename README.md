# APEX

**Construction cost estimation that starts from the dimensions you actually measure — and prices every material and service line for you.**

![Expo](https://img.shields.io/badge/Expo%20SDK-52-000000?logo=expo&logoColor=white)
![React%20Native](https://img.shields.io/badge/React%20Native-0.76-61dafb?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-Express%205-339933?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%2B-4169e1?logo=postgresql&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)

[![Try APEX](https://img.shields.io/badge/Try_APEX_live-2563eb?style=for-the-badge)](https://apex-ochre-gamma.vercel.app)

> **Try it now:** [apex-ochre-gamma.vercel.app](https://apex-ochre-gamma.vercel.app) — **5 free trial projects**.
> The trial is **web only**. The mobile app is shown separately below; it runs against the same API.

## The problem

Quantity take-offs and pricing in construction are still done with spreadsheets and
copy-pasted rates. Every estimate is a hand-built sheet: dimensions typed in one
place, waste factors forgotten in another, material prices from last month, totals
that silently diverge between the person who calculated and the person who approved.

## The solution

APEX turns an estimation into a structured flow:

1. Create a project and choose a budget level (Low / Medium / High).
2. Walk the category tree (foundations, tiling, finishing, doors, …) down to a leaf work item.
3. Enter the dimensions for that item.
4. The engine prices every material and service line — quantities from formulas,
   waste from the catalog, prices from the selected budget tier, converted at
   today's exchange rate with the market factor applied.
5. Save the leaf, build the project total, export a PDF report.

New work categories are **data, not code**: categories, formulas, fields, coefficients,
materials and services live in PostgreSQL, so a new estimation type ships without a redeploy.

## Screenshots

Web product:

![APEX web landing](docs/assets/web-landing.jpg)

Mobile app — shown here as its Expo web build at phone size (same screens and API as the native app; native verification is on the roadmap):

![APEX mobile dashboard (Expo web build)](docs/assets/mobile-dashboard.jpg)
*Dashboard: projects, completion state, category count.*

![APEX mobile calculation (Expo web build)](docs/assets/mobile-calculation.jpg)
*Leaf estimation: enter dimensions, pick a budget type, get a priced breakdown.*

## Architecture

```mermaid
flowchart LR
    subgraph clients [Clients]
        WEB[Web app<br/>React 19 + Vite]
        MOB[Mobile app<br/>Expo / React Native]
    end
    subgraph api [backend_pfe — Express 5 API]
        AUTH[Auth<br/>JWT access + rotating refresh]
        SUB[Subscriptions<br/>plan limits snapshot]
        ENG[Calculation engine<br/>metadata-driven]
        EST[Estimations<br/>save / recalc / export]
        AI[AI assistant<br/>FAQ + Groq expert]
        BLOG[Blog + admin modules]
    end
    DB[(PostgreSQL<br/>catalog, formulas, users, estimations)]
    EXT[External services<br/>Cloudinary · SMTP · Groq · exchange-rate source]
    WEB -->|HTTPS /api| api
    MOB -->|HTTPS /api| api
    AUTH --> DB
    SUB --> DB
    ENG --> DB
    EST --> DB
    AI --> DB
    BLOG --> DB
    EST -->|PDF + email to owner| EXT
    ENG -->|daily rate reuse| EXT
```

### One estimation, from input to PDF

```mermaid
sequenceDiagram
    actor U as User
    participant C as Client (web / mobile)
    participant API as backend_pfe
    participant DB as PostgreSQL

    U->>C: enter dimensions (e.g. length, width)
    C->>API: POST /calculate {category, formula, budget_type, field_values}
    API->>DB: formulas, fields, coefficients, materials, services, today's rate
    DB-->>API: catalog data
    API-->>C: intermediate results, priced material/service lines, total
    U->>C: confirm save
    C->>API: POST /estimation/save-leaf {field_values, selected lines}
    API->>API: re-run engine (stored budget_type) — client totals ignored
    API->>DB: persist leaf + lines, recompute estimation total
    U->>C: export
    C->>API: GET /projects/:id/export
    API-->>C: PDF report (owner-only)
```

### Calculation engine flow

```mermaid
flowchart TD
    A[Category tree<br/>ROOT → … → LEAF] --> B[Formulas<br/>NON_MATERIAL measure]
    B --> C[Field definitions<br/>user dimensions + chained fields]
    C --> D[Coefficients<br/>per category / config]
    D --> E[Material formulas<br/>quantity × waste]
    D --> F[Service formulas<br/>equipment + manpower + install labour]
    E --> G[Price by budget tier<br/>LOW min · MEDIUM unit · HIGH max]
    F --> G
    G --> H[Convert<br/>× exchange rate × market factor]
    H --> I[Totals<br/>primary + accessory + services]
    I --> J[Skipped lines reported<br/>invalid formula / price / waste]
```

### Data model (main domains)

```mermaid
erDiagram
    USER ||--o{ SUBSCRIPTION : holds
    PLAN ||--o{ SUBSCRIPTION : defines
    PLAN ||--o{ FEATURE : "limits snapshot source"
    USER ||--o{ PROJECT : owns
    PROJECT ||--o{ ESTIMATION : has
    ESTIMATION ||--o{ PROJECT_DETAILS : "leaf calculations"
    CATEGORY ||--o{ FORMULA : defines
    FORMULA ||--o{ FIELD_DEFINITION : inputs
    CATEGORY ||--o{ RESOURCE_CATALOG : materials
    CATEGORY ||--o{ SERVICE_CONFIG : services
    PROJECT_DETAILS ||--o{ ESTIMATION_DETAIL_MATERIAL : lines
    PROJECT_DETAILS ||--o{ ESTIMATION_DETAIL_SERVICE : lines
    USER ||--o{ REFRESH_TOKEN : sessions
```

## Engineering decisions (and their trade-offs)

- **Metadata-driven engine.** Categories, formulas, fields, coefficients, materials
  and services are rows in PostgreSQL, evaluated by one engine. *Trade-off:* adding a
  category is a data change, but formula correctness depends on catalog data quality —
  the engine therefore skips and reports lines with invalid formulas, prices or waste
  instead of silently pricing them at zero.
- **Server-authoritative saves.** `POST /estimation/save-leaf` re-runs the engine from
  the stored project budget type and the submitted dimensions; client-sent prices,
  quantities, subtotals and result objects are ignored (services keep the existing
  “empty selection clears services” recalculation contract). *Trade-off:* one extra
  calculation per save, in exchange for totals nobody can forge from the client.
- **One API base URL per client.** Web reads `VITE_API_URL`, mobile reads
  `EXPO_PUBLIC_API_URL` (including `/api`); there is no probing or stored override.
  *Trade-off:* changing environments means rebuilding/restarting the client — but a
  stale cached URL can never silently point a production build at a dead host.
- **Subscription limits as snapshots.** Limits (`projects_limit`, usage counters) are
  copied into the subscription at purchase/switch time and enforced from that snapshot.
  *Trade-off:* plan changes apply cleanly at switch time; mid-cycle plan edits don't
  retroactively change existing subscriptions.
- **Daily exchange-rate reuse.** The engine reuses today's stored rate instead of calling
  the external source on every calculation. *Trade-off:* prices are stable within a day,
  at the cost of the rate being at most one day old.
- **Refresh-token rotation with SHA-256 pre-hash.** bcrypt truncates at 72 bytes, which
  made a user's refresh tokens interchangeable; tokens are now SHA-256 digested before
  bcrypt hashing, and login rotates (single session). *Trade-off:* users must log in
  once after deploy because pre-change hashes no longer match.

## Tech stack

| Layer | Technology |
|---|---|
| Web app | React 19, Vite 7, Tailwind CSS, React Router, TanStack Query |
| Mobile app | Expo SDK 52, React Native 0.76, Expo Router, TypeScript |
| API | Node.js, Express 5, Zod validation, JWT (15 min access / 7 day rotating refresh) |
| Database | PostgreSQL (`pg`/`postgres` drivers), schema in `backend_pfe/migration/` |
| Calculation | In-house metadata-driven engine (formulas, fields, coefficients, catalog pricing) |
| Reports | PDFKit server-side export, emailed to the account owner only |
| AI | Groq expert answers (usage-limited) + static FAQ/questions |
| Media/mail | Cloudinary uploads, Nodemailer (SMTP) |

## Repository structure

```
backend_pfe/     Express API: auth, subscriptions, calculation engine, export, AI, blog/admin
frontend_pfe/    Web client (the live trial runs this against the deployed API)
APP/             Expo mobile app — a separate nested git repository (see below)
docs/assets/     README screenshots
run-local.sh     One-command local stack: throwaway PostgreSQL + seed + backend + web + Expo web
RUN.md           Local run notes (kept on disk, not tracked)
```

> **About `APP/`:** the mobile app is its own git repository nested inside this
> folder; the outer repo does not track it (it is git-ignored here). Options:
> keep two repos (current), convert `APP/` to a git submodule, or merge histories
> into one monorepo. Until that decision is made, clone and branch `APP/` separately.

## Quick start (local, no remote services)

```bash
./run-local.sh --fresh   # local PostgreSQL (127.0.0.1:55432) + schema + seed + servers
```

Then open:

- Web app: <http://127.0.0.1:5173>
- Mobile app (Expo web preview): <http://127.0.0.1:8081>
- API health: <http://127.0.0.1:5000/api/health>

Local test accounts (disposable local DB only): `qa.user@apex.local` /
`qa.admin@apex.local`, password `ApexLocal123!`.

Manual equivalent:

```bash
cd backend_pfe && npm ci
DATABASE_URL=postgres://apex_test@localhost:55432/apex_test \
JWT_ACCESS_SECRET=... JWT_REFRESH_SECRET=... JWT_SECRET=... \
PORT=5000 npm start

cd frontend_pfe && npm ci && npm run dev        # VITE_API_URL=http://127.0.0.1:5000/api

cd APP && npm ci && cp .env.example .env        # set EXPO_PUBLIC_API_URL incl. /api
npx expo start                                   # web, Android emulator, or device
```

Tests:

```bash
cd backend_pfe && node --test --test-concurrency=1 tests/*.test.mjs
cd frontend_pfe && npm run test:run && npm run build
cd APP && npm test && npx tsc --noEmit
```

## Team

APEX is a university team project built by **35 developers across squads**
(product, web, mobile, backend, design, QA).

I'm **Youcef** — Lead System Architect and Core Product Lead. I led the
3-engineer mobile team: the Expo app, its contract with the PFE backend
(single API base URL, envelope `{success, data}`, `x-lang` headers), and the
server-authoritative calculation/save flow the clients depend on. The engine,
web platform, design system and QA discipline are team work — this README
shows the system we built together.

## Roadmap (honest)

- [ ] Production API URL for release mobile builds (currently injected per build via `EXPO_PUBLIC_API_URL`)
- [ ] Native verification pass on a physical Android device (Expo web is verified; native is not yet)
- [ ] Fix calculation-details deep links (leaf ids currently resolve to “Calculation Not Found”)
- [ ] Fix verify-OTP copy (“sent to undefined”) and the AI questions endpoint (404 on web)
- [ ] Clean up React Native Web warnings (ScrollView stack overflow, stray text node, deprecated shadow/pointerEvents props)
- [ ] Provision Cloudinary/SMTP/Groq in production so image upload, mail flows and AI expert answers run end-to-end

## Work with me

I build products like this end to end — architecture, API contracts, mobile and web clients, and the tests that prove they agree.

- Website: <https://saoula.tech>
- GitHub: <https://github.com/saoula2026>
- LinkedIn: <https://www.linkedin.com/in/a-y-saoula-12968827b>

## Security notes

No credentials belong in this repository: `.env` files are git-ignored locally and
only `.env.example` templates are tracked. A history scan (2026-12-29) found only
localhost API URLs in past `.env` commits — no production secrets. See the cleanup
report from the maintainer before making any fork public.
