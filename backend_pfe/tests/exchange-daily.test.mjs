import assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';

// Env MUST be set before dynamically importing the app / database config.
process.env.DATABASE_URL = 'postgres://apex_test@localhost:55432/apex_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
process.env.JWT_SECRET = 'test-access-secret';
// Force the mock-email branch in email.service.js (no real SMTP in tests).
process.env.EMAIL_USER = '';
process.env.EMAIL_PASSWORD = '';

const IDS = {
  fs: '00000000-0000-0000-0000-000000000001',
  rate: '00000000-0000-0000-0000-000000000002',
  unit_m2: '00000000-0000-0000-0000-000000000011',
  unit_pcs: '00000000-0000-0000-0000-000000000022',
  ft_num: '00000000-0000-0000-0000-000000000033',
  cat_root: '00000000-0000-0000-0000-000000000044',
  cat_leaf: '00000000-0000-0000-0000-000000000055',
  f_area: '00000000-0000-0000-0000-000000000066',
  f_tile: '00000000-0000-0000-0000-000000000077',
  f_svc: '00000000-0000-0000-0000-000000000088',
  fld_L: '00000000-0000-0000-0000-000000000099',
  fld_W: '00000000-0000-0000-0000-0000000000aa',
  mat: '00000000-0000-0000-0000-0000000000bb',
  svc: '00000000-0000-0000-0000-0000000000cc',
  ptype: '00000000-0000-0000-0000-0000000000dd',
  plan: '00000000-0000-0000-0000-0000000000ee',
};

let server;
let sql;
let baseUrl;
let exchangeRateCountBefore;

async function api(method, path, token, body) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function apiJson(method, path, token, body) {
  const res = await api(method, path, token, body);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { res, json, text };
}

// Idempotent copy of the orchestrator smoke fixtures (seed ids from
// /tmp/opencode/apex-seed-ids.txt), matching estimation-ownership.test.mjs.
async function ensureSeedFixtures(db) {
  await db`INSERT INTO financial_settings (config_id, market_factor) VALUES (${IDS.fs}, 2) ON CONFLICT DO NOTHING`;
  await db`UPDATE financial_settings SET market_factor = 2 WHERE market_factor IS DISTINCT FROM 2`;
  await db`INSERT INTO exchange_rate_log (rate_id, official_rate, final_applied_rate, api_status, last_sync_at)
           VALUES (${IDS.rate}, 100, 200, true, CURRENT_DATE) ON CONFLICT DO NOTHING`;
  await db`INSERT INTO units (unit_id, name_en, name_ar, symbol) VALUES (${IDS.unit_m2}, 'Square meter', 'm2ar', 'm2') ON CONFLICT DO NOTHING`;
  await db`INSERT INTO units (unit_id, name_en, name_ar, symbol) VALUES (${IDS.unit_pcs}, 'Piece', 'pcsar', 'pcs') ON CONFLICT DO NOTHING`;
  await db`INSERT INTO field_types (field_type_id, name_en, name_ar) VALUES (${IDS.ft_num}, 'number', 'num') ON CONFLICT DO NOTHING`;
  await db`INSERT INTO plan_types (plan_type_id, name_en, name_ar) VALUES (${IDS.ptype}, 'Trial', 'Trial') ON CONFLICT DO NOTHING`;
  await db`INSERT INTO plans (plan_id, plan_type_id, name_en, name_ar, price, duration)
           VALUES (${IDS.plan}, ${IDS.ptype}, 'Trial', 'Trial', 0, 30) ON CONFLICT DO NOTHING`;
  await db`INSERT INTO categories (category_id, slug, name_en, name_ar, parent_id, category_level, sort_order)
           VALUES (${IDS.cat_root}, 'root', 'Root', 'Root', NULL, 'ROOT', 1) ON CONFLICT DO NOTHING`;
  await db`INSERT INTO categories (category_id, slug, name_en, name_ar, parent_id, category_level, sort_order)
           VALUES (${IDS.cat_leaf}, 'tile', 'Tiling', 'Tiling', ${IDS.cat_root}, 'LEAF', 1) ON CONFLICT DO NOTHING`;
  await db`INSERT INTO formulas (formula_id, category_id, name_en, name_ar, expression, output_unit, formula_type, version)
           VALUES (${IDS.f_area}, ${IDS.cat_leaf}, 'Area', 'Area', 'L * W', ${IDS.unit_m2}, 'NON_MATERIAL', 1) ON CONFLICT DO NOTHING`;
  await db`INSERT INTO formulas (formula_id, category_id, name_en, name_ar, expression, output_unit, formula_type, version)
           VALUES (${IDS.f_tile}, ${IDS.cat_leaf}, 'Tile qty', 'Tile qty', 'area * 1', ${IDS.unit_m2}, 'MATERIAL', 1) ON CONFLICT DO NOTHING`;
  await db`INSERT INTO formulas (formula_id, category_id, name_en, name_ar, expression, output_unit, formula_type, version)
           VALUES (${IDS.f_svc}, ${IDS.cat_leaf}, 'Install qty', 'Install qty', 'area * 0.5', ${IDS.unit_m2}, 'SERVICE', 1) ON CONFLICT DO NOTHING`;
  await db`INSERT INTO field_definitions (field_id, formula_id, field_type_id, unit_id, label_en, label_ar, required, default_value, sort_order, variable_name)
           VALUES (${IDS.fld_L}, ${IDS.f_area}, ${IDS.ft_num}, ${IDS.unit_m2}, 'Length', 'Length', true, '0', 1, 'L') ON CONFLICT DO NOTHING`;
  await db`INSERT INTO field_definitions (field_id, formula_id, field_type_id, unit_id, label_en, label_ar, required, default_value, sort_order, variable_name)
           VALUES (${IDS.fld_W}, ${IDS.f_area}, ${IDS.ft_num}, ${IDS.unit_m2}, 'Width', 'Width', true, '0', 2, 'W') ON CONFLICT DO NOTHING`;
  await db`INSERT INTO resource_catalog (material_id, category_id, unit_id, material_name_en, material_name_ar, min_price_usd, max_price_usd, unit_price_usd, default_waste_factor, formula_id, material_type)
           VALUES (${IDS.mat}, ${IDS.cat_leaf}, ${IDS.unit_m2}, 'Tile', 'Tile', 4, 6, 5, 0.1, ${IDS.f_tile}, 'PRIMARY') ON CONFLICT DO NOTHING`;
  await db`INSERT INTO service_config (service_id, category_id, unit_en, unit_ar, service_name_en, service_name_ar, equipment_cost, manpower_cost, install_labor_price, formula_id, unit_id)
           VALUES (${IDS.svc}, ${IDS.cat_leaf}, 'm2', '', 'Tile installation', 'Tile installation', 1000, 500, 250, ${IDS.f_svc}, ${IDS.unit_m2}) ON CONFLICT DO NOTHING`;
}

// Guarantee the latest exchange_rate_log row is TODAY-dated with official_rate=100.
async function ensureLatestRateIsToday100(db) {
  const rows = await db`
    SELECT rate_id, official_rate, last_sync_at, (last_sync_at = CURRENT_DATE) AS is_today
    FROM exchange_rate_log
    ORDER BY created_at DESC
    LIMIT 1
  `;
  const latest = rows[0];
  if (latest && latest.is_today && Number(latest.official_rate) === 100) return;

  await db`
    INSERT INTO exchange_rate_log (official_rate, final_applied_rate, api_status, last_sync_at)
    VALUES (100, 200, true, CURRENT_DATE)
  `;
}

async function registerSubscribedUser(db) {
  const suffix = `${Date.now()}-${randomUUID().slice(0, 8)}`;
  const email = `exchange-daily-${suffix}@example.com`;
  const { res, json, text } = await apiJson('POST', '/api/register', '', {
    name: `Exchange Daily ${suffix}`,
    email,
    password: 'secret123',
  });
  assert.strictEqual(res.status, 201, `register failed: ${res.status} ${text}`);
  const userId = json.data.user.id;
  const accessToken = json.data.accessToken;
  assert.ok(userId && accessToken, `register missing id/token: ${text}`);

  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + 30);
  await db`
    INSERT INTO subscriptions (user_id, plan_id, start_date, end_date, status, features_snapshot)
    VALUES (
      ${userId},
      ${IDS.plan},
      ${start},
      ${end},
      'ACTIVE',
      ${db.json({ projects_limit: 5, leaf_calculations_limit: 'unlimited', ai_usage_limit: 'unlimited' })}
    )
  `;
  return { userId, email, accessToken };
}

describe('calculate reuses today exchange rate (no live poll/insert per call)', () => {
  let token;

  before(async () => {
    sql = (await import('../config/database.js')).default;
    await ensureSeedFixtures(sql);
    await ensureLatestRateIsToday100(sql);

    // Verify seeded fixtures exist (ids from /tmp/opencode/apex-seed-ids.txt).
    const [{ count: catCount }] = await sql`SELECT COUNT(*)::int AS count FROM categories WHERE category_id = ${IDS.cat_leaf}`;
    const [{ count: formulaCount }] = await sql`SELECT COUNT(*)::int AS count FROM formulas WHERE formula_id = ${IDS.f_area}`;
    const [{ count: matCount }] = await sql`SELECT COUNT(*)::int AS count FROM resource_catalog WHERE material_id = ${IDS.mat}`;
    const [{ count: svcCount }] = await sql`SELECT COUNT(*)::int AS count FROM service_config WHERE service_id = ${IDS.svc}`;
    assert.strictEqual(catCount, 1, 'leaf category fixture missing');
    assert.strictEqual(formulaCount, 1, 'area formula fixture missing');
    assert.strictEqual(matCount, 1, 'material fixture missing');
    assert.strictEqual(svcCount, 1, 'service fixture missing');

    const app = (await import('../app.js')).default;
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const user = await registerSubscribedUser(sql);
    token = user.accessToken;

    const [{ count }] = await sql`SELECT COUNT(*)::int AS count FROM exchange_rate_log`;
    exchangeRateCountBefore = count;
  });

  after(async () => {
    if (server) {
      server.close();
      server.closeAllConnections?.();
    }
    if (sql) await sql.end({ timeout: 5 });
  });

  it('POST /calculate MEDIUM uses today rate 100 -> material sub_total 22000 and does not insert a rate log row', async () => {
    const { res, json, text } = await apiJson('POST', '/api/calculate', token, {
      category_id: IDS.cat_leaf,
      selected_formula_id: IDS.f_area,
      selected_config_id: null,
      budget_type: 'MEDIUM',
      field_values: { [IDS.fld_L]: 4, [IDS.fld_W]: 5 },
    });

    assert.strictEqual(res.status, 200, `calculate failed: ${res.status} ${text}`);

    const data = json.data;
    const matLine = (data.material_lines || []).find((m) => m.material_id === IDS.mat);
    assert.ok(matLine, `expected material line for ${IDS.mat}: ${text}`);
    assert.strictEqual(
      matLine.sub_total,
      22000,
      `expected 22 * 5 * 100 * 2 = 22000, got ${matLine.sub_total} (rate polling regression?)`,
    );
    assert.strictEqual(data.subtotal_primary, 22000);
    assert.strictEqual(data.total_cost, 39500);

    const [{ count: afterCount }] = await sql`SELECT COUNT(*)::int AS count FROM exchange_rate_log`;
    assert.strictEqual(
      afterCount,
      exchangeRateCountBefore,
      `expected exchange_rate_log count unchanged (${exchangeRateCountBefore}), got ${afterCount}`,
    );
  });
});
