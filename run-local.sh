#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PG_BINDIR="${APEX_PG_BINDIR:-/usr/lib/postgresql/18/bin}"
export PATH="$PG_BINDIR:$PATH"
PGDATA="${APEX_PGDATA:-/tmp/opencode/apex-pgdata}"
PGSOCKET="/tmp/opencode"
PGPORT="${APEX_PGPORT:-55432}"
DB_NAME="apex_test"
DB_USER="apex_test"
BACKEND_PORT="${APEX_BACKEND_PORT:-5000}"
WEB_PORT="${APEX_WEB_PORT:-5173}"
EXPO_PORT="${APEX_EXPO_PORT:-8081}"
LOG_DIR="/tmp/opencode"

for tool in initdb pg_ctl pg_isready psql createdb dropdb; do
  [[ -x "$PG_BINDIR/$tool" ]] || {
    echo "Missing PostgreSQL tool: $PG_BINDIR/$tool" >&2
    exit 1
  }
done
command -v node >/dev/null
command -v npm >/dev/null
mkdir -p "$LOG_DIR"

if [[ ! -f "$PGDATA/PG_VERSION" ]]; then
  initdb -D "$PGDATA" -U "$DB_USER" --auth=trust --no-locale >"$LOG_DIR/apex-initdb.log" 2>&1
fi
if ! pg_isready -h 127.0.0.1 -p "$PGPORT" >/dev/null 2>&1; then
  pg_ctl -D "$PGDATA" -o "-h 127.0.0.1 -p $PGPORT -k $PGSOCKET" \
    -l "$LOG_DIR/apex-pg.log" start
fi

if [[ "${1:-}" == "--fresh" ]]; then
  if [[ -f "$LOG_DIR/backend.pid" ]]; then
    backend_pid="$(cat "$LOG_DIR/backend.pid")"
    if kill -0 "$backend_pid" 2>/dev/null; then
      kill "$backend_pid" 2>/dev/null || true
      for _ in {1..20}; do
        kill -0 "$backend_pid" 2>/dev/null || break
        sleep 0.1
      done
    fi
  fi
  pkill -f "[n]ode $ROOT/backend_pfe/server.js" 2>/dev/null || true
  sleep 0.3
  dropdb -h "$PGSOCKET" -p "$PGPORT" -U "$DB_USER" --if-exists "$DB_NAME"
fi
if ! psql -h "$PGSOCKET" -p "$PGPORT" -U "$DB_USER" -d postgres -Atqc \
  "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1; then
  createdb -h "$PGSOCKET" -p "$PGPORT" -U "$DB_USER" "$DB_NAME"
fi

TABLE_COUNT="$(psql -h "$PGSOCKET" -p "$PGPORT" -U "$DB_USER" -d "$DB_NAME" -Atqc \
  "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")"
if [[ "$TABLE_COUNT" == "0" ]]; then
  python3 - "$ROOT/backend_pfe/migration/db.sql" "$LOG_DIR/apex-local-schema.sql" <<'PY'
from pathlib import Path
import re
import sys

source = Path(sys.argv[1]).read_text()
source = re.sub(r"^--.*$", "", source, flags=re.M)
source = source.replace("USER-DEFINED", "text")
for enum_name in (
    "article_status", "category_level", "formula_type", "material_type",
    "project_status", "subscription_status", "user_role", "user_status",
):
    source = source.replace(f"::{enum_name}", "")
source = re.sub(r"::character varying", "", source, flags=re.I)
foreign_keys = []
table_pattern = re.compile(r"CREATE TABLE public\.(\w+)\s*\((.*?)\n\);", re.S | re.I)

def transform_table(match):
    table, body = match.groups()
    def defer_foreign_key(fk):
        name, columns, target, target_columns = fk.groups()
        foreign_keys.append(
            f"ALTER TABLE public.{table} ADD CONSTRAINT {name} "
            f"FOREIGN KEY ({columns}) REFERENCES {target}({target_columns});"
        )
        return ""
    body = re.sub(
        r"CONSTRAINT\s+(\w+)\s+FOREIGN KEY\s*\(([^)]+)\)\s+"
        r"REFERENCES\s+([\w.]+)\s*\(([^)]+)\)\s*,?",
        defer_foreign_key, body, flags=re.I,
    )
    body = re.sub(r",\s*,", ",", body)
    body = re.sub(r",\s*$", "", body)
    return f"CREATE TABLE public.{table} ({body}\n);"

source, count = table_pattern.subn(transform_table, source)
if count < 30:
    raise SystemExit(f"Refusing incomplete schema transform ({count} tables)")
Path(sys.argv[2]).write_text(
    "CREATE EXTENSION IF NOT EXISTS pgcrypto;\n" + source + "\n" +
    "\n".join(foreign_keys) + "\n"
)
PY
  psql -h "$PGSOCKET" -p "$PGPORT" -U "$DB_USER" -d "$DB_NAME" \
    -v ON_ERROR_STOP=1 -f "$LOG_DIR/apex-local-schema.sql" >"$LOG_DIR/apex-schema.log"
fi

DATABASE_URL="postgres://$DB_USER@127.0.0.1:$PGPORT/$DB_NAME" \
JWT_ACCESS_SECRET="local-apex-access-secret" \
JWT_REFRESH_SECRET="local-apex-refresh-secret" \
JWT_SECRET="local-apex-switch-secret" \
node --input-type=module - "$ROOT/backend_pfe" <<'JS'
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const backend = process.argv[2];
const postgresModule = await import(pathToFileURL(path.join(backend, 'node_modules/postgres/src/index.js')));
const bcryptModule = await import(pathToFileURL(path.join(backend, 'node_modules/bcrypt/bcrypt.js')));
const sql = postgresModule.default(process.env.DATABASE_URL);
const ids = {
  config: '00000000-0000-0000-0000-000000000001',
  rate: '00000000-0000-0000-0000-000000000002',
  m2: '00000000-0000-0000-0000-000000000011',
  pcs: '00000000-0000-0000-0000-000000000022',
  number: '00000000-0000-0000-0000-000000000033',
  root: '00000000-0000-0000-0000-000000000044',
  leaf: '00000000-0000-0000-0000-000000000055',
  area: '00000000-0000-0000-0000-000000000066',
  tile: '00000000-0000-0000-0000-000000000077',
  serviceFormula: '00000000-0000-0000-0000-000000000088',
  length: '00000000-0000-0000-0000-000000000099',
  width: '00000000-0000-0000-0000-0000000000aa',
  material: '00000000-0000-0000-0000-0000000000bb',
  service: '00000000-0000-0000-0000-0000000000cc',
  planType: '00000000-0000-0000-0000-0000000000dd',
  plan: '00000000-0000-0000-0000-0000000000ee',
};
await sql`INSERT INTO financial_settings(config_id,market_factor) VALUES (${ids.config},2) ON CONFLICT DO NOTHING`;
await sql`INSERT INTO exchange_rate_log(rate_id,config_id,official_rate,final_applied_rate,api_status,last_sync_at) VALUES (${ids.rate},${ids.config},140,280,true,CURRENT_DATE) ON CONFLICT DO NOTHING`;
await sql`INSERT INTO units(unit_id,name_en,name_ar,symbol) VALUES (${ids.m2},'Square meter','متر مربع','m²'),(${ids.pcs},'Piece','قطعة','pcs') ON CONFLICT DO NOTHING`;
await sql`INSERT INTO field_types(field_type_id,name_en,name_ar) VALUES (${ids.number},'number','رقم') ON CONFLICT DO NOTHING`;
await sql`INSERT INTO plan_types(plan_type_id,name_en,name_ar) VALUES (${ids.planType},'Trial','تجريبي') ON CONFLICT DO NOTHING`;
await sql`INSERT INTO plans(plan_id,plan_type_id,name_en,name_ar,price,duration) VALUES (${ids.plan},${ids.planType},'Trial','تجريبي',0,30) ON CONFLICT DO NOTHING`;
for (const [key, value] of [['projects_limit','10'],['leaf_calculations_limit','unlimited'],['ai_usage_limit','unlimited']]) {
  await sql`INSERT INTO features(feature_id,plan_id,feature_key,feature_value_en,feature_value_ar)
    SELECT gen_random_uuid(),${ids.plan},${key},${value},${value}
    WHERE NOT EXISTS (SELECT 1 FROM features WHERE plan_id=${ids.plan} AND feature_key=${key})`;
}
await sql`INSERT INTO categories(category_id,slug,name_en,name_ar,category_level,sort_order) VALUES (${ids.root},'construction','Construction','البناء','ROOT',1) ON CONFLICT DO NOTHING`;
await sql`INSERT INTO categories(category_id,slug,name_en,name_ar,parent_id,category_level,sort_order) VALUES (${ids.leaf},'tiling','Tiling','التبليط',${ids.root},'LEAF',1) ON CONFLICT DO NOTHING`;
await sql`INSERT INTO formulas(formula_id,category_id,name_en,name_ar,expression,output_unit,formula_type,version) VALUES
  (${ids.area},${ids.leaf},'Area','المساحة','L * W',${ids.m2},'NON_MATERIAL',1),
  (${ids.tile},${ids.leaf},'Tile quantity','كمية البلاط','area * 1',${ids.m2},'MATERIAL',1),
  (${ids.serviceFormula},${ids.leaf},'Install quantity','كمية التركيب','area * 0.5',${ids.m2},'SERVICE',1)
  ON CONFLICT DO NOTHING`;
await sql`INSERT INTO field_definitions(field_id,formula_id,field_type_id,unit_id,label_en,label_ar,required,default_value,sort_order,variable_name) VALUES
  (${ids.length},${ids.area},${ids.number},${ids.m2},'Length','الطول',true,'0',1,'L'),
  (${ids.width},${ids.area},${ids.number},${ids.m2},'Width','العرض',true,'0',2,'W') ON CONFLICT DO NOTHING`;
await sql`INSERT INTO resource_catalog(material_id,category_id,unit_id,material_name_en,material_name_ar,min_price_usd,unit_price_usd,max_price_usd,default_waste_factor,formula_id,material_type) VALUES (${ids.material},${ids.leaf},${ids.m2},'Tile','بلاط',4,5,6,0.1,${ids.tile},'PRIMARY') ON CONFLICT DO NOTHING`;
await sql`INSERT INTO service_config(service_id,category_id,unit_en,unit_ar,service_name_en,service_name_ar,equipment_cost,manpower_cost,install_labor_price,formula_id,unit_id) VALUES (${ids.service},${ids.leaf},'m²','م²','Tile installation','تركيب البلاط',1000,500,250,${ids.serviceFormula},${ids.m2}) ON CONFLICT DO NOTHING`;
const password = await bcryptModule.default.hash('ApexLocal123!', 10);
for (const user of [
  { id: '00000000-0000-0000-0000-0000000000a1', name: 'APEX Local User', email: 'qa.user@apex.local', role: 'CLIENT' },
  { id: '00000000-0000-0000-0000-0000000000a2', name: 'APEX Local Admin', email: 'qa.admin@apex.local', role: 'ADMIN' },
]) {
  await sql`INSERT INTO users(id,name,email,password,role,status,language) VALUES (${user.id},${user.name},${user.email},${password},${user.role},'ACTIVE','en') ON CONFLICT (email) DO UPDATE SET password=EXCLUDED.password,role=EXCLUDED.role,status='ACTIVE'`;
  await sql`INSERT INTO subscriptions(user_id,plan_id,start_date,end_date,status,features_snapshot)
    SELECT ${user.id},${ids.plan},CURRENT_DATE,CURRENT_DATE+30,'ACTIVE',${sql.json({projects_limit:10,leaf_calculations_limit:'unlimited',ai_usage_limit:'unlimited'})}
    WHERE NOT EXISTS (SELECT 1 FROM subscriptions WHERE user_id=${user.id} AND plan_id=${ids.plan} AND status='ACTIVE')`;
}
await sql.end();
JS

start_service() {
  local name="$1" port="$2" probe="$3" logfile="$4"; shift 4
  if curl -fsS --max-time 2 "http://127.0.0.1:$port$probe" >/dev/null 2>&1; then
    echo "$name already responds on localhost:$port"
    return
  fi
  nohup "$@" >"$LOG_DIR/$logfile" 2>&1 < /dev/null &
  echo "$!" >"$LOG_DIR/$name.pid"
}

start_service backend "$BACKEND_PORT" /api/health apex-backend.log env \
  DATABASE_URL="postgres://$DB_USER@127.0.0.1:$PGPORT/$DB_NAME" \
  PORT="$BACKEND_PORT" JWT_ACCESS_SECRET=local-apex-access-secret \
  JWT_REFRESH_SECRET=local-apex-refresh-secret JWT_SECRET=local-apex-switch-secret \
  NODE_ENV=development node "$ROOT/backend_pfe/server.js"
start_service frontend "$WEB_PORT" / apex-frontend.log env VITE_API_URL="http://127.0.0.1:$BACKEND_PORT/api" \
  npm --prefix "$ROOT/frontend_pfe" run dev -- --host 127.0.0.1 --port "$WEB_PORT"
start_service app "$EXPO_PORT" / app-apex.log env CI=1 EXPO_PUBLIC_API_URL="http://127.0.0.1:$BACKEND_PORT/api" \
  npm --prefix "$ROOT/APP" run web -- --port "$EXPO_PORT" --offline

echo "Local DB: localhost:$PGPORT/$DB_NAME (temporary local trust-auth cluster)"
echo "Backend: http://127.0.0.1:$BACKEND_PORT/api/health"
echo "Web frontend: http://127.0.0.1:$WEB_PORT"
echo "Expo web client: http://127.0.0.1:$EXPO_PORT (not native Android)"
echo "Logs: $LOG_DIR/apex-{pg,backend,frontend,app}.log"
