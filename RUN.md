# Run APEX locally

From the repository root:

```bash
./run-local.sh
```

This starts an isolated local PostgreSQL cluster (`127.0.0.1:55432`, database
`apex_test`), seeds its schema and fixtures, and starts the backend (`:5000`),
the web frontend (`:5173`), and the Expo **web** client (`:8081`). This does not
start an Android emulator and is not native-device verification.

## Local accounts

| Role | Email | Password |
|---|---|---|
| Client | `qa.user@apex.local` | `ApexLocal123!` |
| Admin | `qa.admin@apex.local` | `ApexLocal123!` |

All credentials are for the disposable local database only.

## URLs and logs

- Backend health: `http://127.0.0.1:5000/api/health`
- Web frontend: `http://127.0.0.1:5173`
- Expo web client: `http://127.0.0.1:8081`
- Logs: `/tmp/opencode/apex-pg.log`, `apex-backend.log`, `apex-frontend.log`,
  and `app-apex.log`.

To rebuild the local database from the schema and reseed it:

```bash
./run-local.sh --fresh
```

The script writes only to `/tmp/opencode/apex-pgdata` and the local PostgreSQL
port above. It does not read or print the project `.env` values.
