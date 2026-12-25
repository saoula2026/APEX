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
let tokenA;
let tokenB;
let emailA;
let projectId;
let leafId;
let saveLeafPayload;
let calculatePayload;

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

async function ensureSeedFixtures(db) {
  const [{ count: fsCount }] = await db`SELECT COUNT(*)::int AS count FROM financial_settings`;
  const [{ count: rateCount }] = await db`SELECT COUNT(*)::int AS count FROM exchange_rate_log`;
  const [{ count: unitCount }] = await db`SELECT COUNT(*)::int AS count FROM units`;
  const [{ count: ftCount }] = await db`SELECT COUNT(*)::int AS count FROM field_types`;
  const [{ count: catCount }] = await db`SELECT COUNT(*)::int AS count FROM categories`;
  const [{ count: formulaCount }] = await db`SELECT COUNT(*)::int AS count FROM formulas`;
  const [{ count: fieldCount }] = await db`SELECT COUNT(*)::int AS count FROM field_definitions`;
  const [{ count: matCount }] = await db`SELECT COUNT(*)::int AS count FROM resource_catalog`;
  const [{ count: svcCount }] = await db`SELECT COUNT(*)::int AS count FROM service_config`;
  const [{ count: planCount }] = await db`SELECT COUNT(*)::int AS count FROM plans WHERE plan_id = ${IDS.plan}`;

  const anyMissing =
    fsCount === 0 || rateCount === 0 || unitCount === 0 || ftCount === 0 ||
    catCount === 0 || formulaCount === 0 || fieldCount === 0 ||
    matCount === 0 || svcCount === 0 || planCount === 0;

  if (!anyMissing) return;

  // Insert equivalents of the orchestrator smoke fixtures (all idempotent).
  await db`INSERT INTO financial_settings (config_id, market_factor) VALUES (${IDS.fs}, 2) ON CONFLICT DO NOTHING`;
  await db`INSERT INTO exchange_rate_log (rate_id, official_rate, final_applied_rate, api_status, last_sync_at)
           VALUES (${IDS.rate}, 140, 280, true, CURRENT_DATE) ON CONFLICT DO NOTHING`;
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

async function registerUser(db, label) {
  const suffix = `${Date.now()}-${randomUUID().slice(0, 8)}`;
  const email = `ownership-${label}-${suffix}@example.com`;
  const { res, json, text } = await apiJson('POST', '/api/register', '', {
    name: `Ownership ${label} ${suffix}`,
    email,
    password: 'secret123',
  });
  assert.strictEqual(res.status, 201, `register ${label} failed: ${res.status} ${text}`);
  const userId = json.data.user.id;
  const accessToken = json.data.accessToken;
  assert.ok(userId && accessToken, `register ${label} missing id/token: ${text}`);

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

describe('estimation ownership', () => {
  before(async () => {
    sql = (await import('../config/database.js')).default;
    await ensureSeedFixtures(sql);

    const app = (await import('../app.js')).default;
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const a = await registerUser(sql, 'a');
    const b = await registerUser(sql, 'b');
    tokenA = a.accessToken;
    tokenB = b.accessToken;
    emailA = a.email;

    // A creates a project (JSON).
    const created = await apiJson('POST', '/api/projects', tokenA, {
      name: 'Ownership Test Project',
      description: 'owned by A',
      budget_type: 'MEDIUM',
    });
    assert.strictEqual(created.res.status, 201, `create project failed: ${created.res.status} ${created.text}`);
    projectId = created.json.data.project_id;
    assert.ok(projectId, `create project missing project_id: ${created.text}`);

    // A runs a stateless calculate to obtain valid material/service lines.
    calculatePayload = {
      category_id: IDS.cat_leaf,
      selected_formula_id: IDS.f_area,
      selected_config_id: null,
      budget_type: 'MEDIUM',
      field_values: { [IDS.fld_L]: 4, [IDS.fld_W]: 5 },
    };
    const calc = await apiJson('POST', '/api/calculate', tokenA, calculatePayload);
    assert.strictEqual(calc.res.status, 200, `calculate (setup) failed: ${calc.res.status} ${calc.text}`);
    const calcData = calc.json.data;
    assert.ok(calcData.material_lines?.length > 0, `calculate (setup) returned no material_lines: ${calc.text}`);

    const results = {};
    for (const r of calcData.intermediate_results || []) {
      results[r.output_key] = r.value;
    }

    saveLeafPayload = {
      project_id: projectId,
      category_id: IDS.cat_leaf,
      selected_formula_id: IDS.f_area,
      selected_config_id: null,
      project_details_id: null,
      field_values: { [IDS.fld_L]: 4, [IDS.fld_W]: 5 },
      formula_version_snapshot: calcData.formula_version_snapshot || 1,
      results,
      material_lines: calcData.material_lines.map((m) => ({
        material_id: m.material_id,
        material_name: m.material_name || m.material_name_en,
        material_type: m.material_type,
        quantity: m.quantity,
        applied_waste: m.applied_waste,
        quantity_with_waste: m.quantity_with_waste,
        unit_price_snapshot: m.unit_price_snapshot,
        waste_factor_snapshot: m.waste_factor_snapshot,
        sub_total: m.sub_total,
      })),
      service_lines: (calcData.service_lines || []).map((s) => ({
        service_id: s.service_id,
        service_name: s.service_name_en || s.service_name,
        quantity: s.quantity,
        unit_price_snapshot: s.unit_price_snapshot,
        sub_total: s.sub_total,
        unit_id: IDS.unit_m2,
      })),
      leaf_total: calcData.total_cost,
    };

    // A saves a leaf into their own project.
    const saved = await apiJson('POST', '/api/estimation/save-leaf', tokenA, saveLeafPayload);
    assert.strictEqual(saved.res.status, 201, `save-leaf (setup) failed: ${saved.res.status} ${saved.text}`);
    leafId = saved.json.data.project_details_id;
    assert.ok(leafId, `save-leaf (setup) missing project_details_id: ${saved.text}`);
  });

  after(async () => {
    if (server) {
      server.close();
      server.closeAllConnections?.();
    }
    if (sql) await sql.end({ timeout: 5 });
  });

  it('B GET A estimation -> 404', async () => {
    const { res, text } = await apiJson('GET', `/api/projects/${projectId}/estimation`, tokenB);
    assert.strictEqual(res.status, 404, `expected 404, got ${res.status}: ${text}`);
  });

  it('B POST save-leaf into A project -> 404', async () => {
    const { res, text } = await apiJson('POST', '/api/estimation/save-leaf', tokenB, saveLeafPayload);
    assert.strictEqual(res.status, 404, `expected 404, got ${res.status}: ${text}`);
  });

  it('B GET A export -> 404 and NOT pdf', async () => {
    const res = await api('GET', `/api/projects/${projectId}/export`, tokenB);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.strictEqual(res.status, 404, `expected 404, got ${res.status}`);
    assert.ok(!buf.subarray(0, 4).equals(Buffer.from('%PDF')), 'B export must not be a PDF');
    assert.ok(!(res.headers.get('content-type') || '').includes('application/pdf'), 'B export content-type must not be pdf');
  });

  it('A GET estimation -> 200', async () => {
    const { res, json, text } = await apiJson('GET', `/api/projects/${projectId}/estimation`, tokenA);
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}: ${text}`);
    assert.ok(
      (json.data.leaf_calculations || []).some((l) => l.project_details_id === leafId),
      `expected A estimation to contain leaf ${leafId}: ${text}`,
    );
  });

  it('A export -> 200 application/pdf', async () => {
    const res = await api('GET', `/api/projects/${projectId}/export`, tokenA);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}`);
    assert.ok(
      (res.headers.get('content-type') || '').includes('application/pdf'),
      `expected pdf content-type, got ${res.headers.get('content-type')}`,
    );
    assert.ok(buf.subarray(0, 4).equals(Buffer.from('%PDF')), 'A export body must start with %PDF');
  });

  it('export ?email= override is ignored (destination is account owner only)', async () => {
    const res = await api('GET', `/api/projects/${projectId}/export?email=attacker@example.com`, tokenA);
    await res.arrayBuffer();
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}`);
    assert.notStrictEqual(res.headers.get('x-email-to'), 'attacker@example.com');
    if (res.headers.get('x-email-to')) {
      assert.strictEqual(res.headers.get('x-email-to'), emailA);
    }
  });

  it('A calculate still works', async () => {
    const { res, json, text } = await apiJson('POST', '/api/calculate', tokenA, calculatePayload);
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}: ${text}`);
    assert.ok((json.data.material_lines || []).length > 0, `expected material_lines: ${text}`);
  });

  it('B DELETE A leaf -> 404', async () => {
    const { res, text } = await apiJson('DELETE', '/api/estimation/leaf', tokenB, { project_details_id: leafId });
    assert.strictEqual(res.status, 404, `expected 404, got ${res.status}: ${text}`);
  });

  it('A estimation still contains leaf after B delete attempt', async () => {
    const { res, json, text } = await apiJson('GET', `/api/projects/${projectId}/estimation`, tokenA);
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}: ${text}`);
    assert.ok(
      (json.data.leaf_calculations || []).some((l) => l.project_details_id === leafId),
      `expected leaf ${leafId} to survive B delete attempt: ${text}`,
    );
  });
});
