// Full-scenario HTTP tests against a verified LOCAL test DB (localhost:55432).
// Env must be set BEFORE importing app/sql modules.
process.env.DATABASE_URL = 'postgres://apex_test@localhost:55432/apex_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
process.env.JWT_SECRET = 'test-switch-secret';
delete process.env.EMAIL_USER;
delete process.env.EMAIL_PASSWORD;
delete process.env.GROQ_API_KEY;
delete process.env.CLOUDINARY_CLOUD_NAME;

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

const PLAN = '00000000-0000-0000-0000-0000000000ee';
const PLAN2 = '00000000-0000-0000-0000-0000000000ef';
const CAT_ROOT = '00000000-0000-0000-0000-000000000044';
const CAT_LEAF = '00000000-0000-0000-0000-000000000055';
const FORMULA_AREA = '00000000-0000-0000-0000-000000000066';
const FIELD_L = '00000000-0000-0000-0000-000000000099';
const FIELD_W = '00000000-0000-0000-0000-0000000000aa';

let server, base, sql;
const suffix = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
const email = `scen${suffix}@test.local`;
let tokens = {}, userId;

async function req(method, path, { token, body, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (raw !== undefined) payload = raw;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + path, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* raw */ }
  return { status: res.status, json, text, headers: res.headers };
}
const noStack = (r) => assert.ok(!r.text.includes('"stack"'), `stack leaked in body: ${r.text.slice(0, 200)}`);

before(async () => {
  sql = (await import('../config/database.js')).default;
  const app = (await import('../app.js')).default;
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  // Ensure second plan + feature rows exist (idempotent)
  await sql`INSERT INTO plans (plan_id, plan_type_id, name_en, name_ar, price, duration)
    SELECT ${PLAN2}, plan_type_id, 'Pro', 'Pro', 100, 30 FROM plans WHERE plan_id = ${PLAN}
    ON CONFLICT (plan_id) DO NOTHING`;
  await sql`INSERT INTO features (feature_id, plan_id, feature_key, feature_value_en, feature_value_ar)
    VALUES (gen_random_uuid(), ${PLAN}, 'projects_limit', '2', '2'),
           (gen_random_uuid(), ${PLAN}, 'leaf_calculations_limit', 'unlimited', 'unlimited'),
           (gen_random_uuid(), ${PLAN}, 'ai_usage_limit', 'unlimited', 'unlimited'),
           (gen_random_uuid(), ${PLAN2}, 'projects_limit', 'unlimited', 'unlimited'),
           (gen_random_uuid(), ${PLAN2}, 'leaf_calculations_limit', 'unlimited', 'unlimited'),
           (gen_random_uuid(), ${PLAN2}, 'ai_usage_limit', 'unlimited', 'unlimited')
    ON CONFLICT DO NOTHING`;
  const q = await sql`SELECT id FROM predefined_questions WHERE display_location='home' LIMIT 1`;
  if (!q.length) {
    await sql`INSERT INTO predefined_questions (question_text_en, question_text_ar, answer_text_en, answer_text_ar, display_location)
      VALUES ('How to export?', 'كيف أصدر؟', 'Use Export button', 'استخدم زر التصدير', 'home')`;
  }
});
after(async () => { server?.close(); await sql?.end?.(); });

describe('health + routing', () => {
  it('GET /health 200', async () => {
    const r = await req('GET', '/health');
    assert.equal(r.status, 200); assert.equal(r.json.data.status, 'ok');
  });
  it('unknown route 404 envelope, no stack', async () => {
    const r = await req('GET', '/definitely-not-a-route');
    assert.equal(r.status, 404); assert.equal(r.json.success, false); noStack(r);
  });
});

describe('auth lifecycle', () => {
  it('register weak password -> 400 VALIDATION_ERROR', async () => {
    const r = await req('POST', '/register', { body: { name: 'QA User', email, password: '123' } });
    assert.equal(r.status, 400); assert.equal(r.json.error.code, 'VALIDATION_ERROR');
  });
  it('register ok 201 + duplicate 409', async () => {
    const r = await req('POST', '/register', { body: { name: 'QA User', email, password: 'secret123' } });
    assert.equal(r.status, 201);
    tokens = r.json.data; userId = r.json.data.user.id;
    const dup = await req('POST', '/register', { body: { name: 'QA User', email, password: 'secret123' } });
    assert.equal(dup.status, 409);
  });
  it('forgot-password generic 200 for unknown and known emails', async () => {
    const unk = await req('POST', '/forgot-password', { body: { email: `nobody${suffix}@test.local` } });
    assert.equal(unk.status, 200);
    const known = await req('POST', '/forgot-password', { body: { email } });
    assert.equal(known.status, 200);
  });
  it('verify-reset-token: missing token -> 401 (not 500), bad token -> 401', async () => {
    const missing = await req('GET', '/verify-reset-token');
    assert.equal(missing.status, 401); noStack(missing);
    const bad = await req('GET', '/verify-reset-token?token=deadbeef');
    assert.equal(bad.status, 401);
  });
  it('login wrong password 401; ok 200 and rotates refresh (old refresh rejected)', async () => {
    const bad = await req('POST', '/login', { body: { email, password: 'wrong-pass' } });
    assert.equal(bad.status, 401);
    const ok1 = await req('POST', '/login', { body: { email, password: 'secret123' } });
    assert.equal(ok1.status, 200);
    const t1 = ok1.json.data;
    // JWTs minted in the same second for the same payload are identical strings;
    // wait so the second login's token actually differs (rotation assertion below).
    await new Promise((r) => setTimeout(r, 1100));
    const ok2 = await req('POST', '/login', { body: { email, password: 'secret123' } });
    tokens = ok2.json.data;
    const oldRefresh = await req('PUT', '/refresh', { body: { refreshToken: t1.refreshToken } });
    assert.equal(oldRefresh.status, 401);
  });
  it('refresh happy + garbage 401 + expired 401', async () => {
    const good = await req('PUT', '/refresh', { body: { refreshToken: tokens.refreshToken } });
    assert.equal(good.status, 200); assert.ok(good.json.data.accessToken);
    tokens.accessToken = good.json.data.accessToken;
    const garbage = await req('PUT', '/refresh', { body: { refreshToken: 'garbage' } });
    assert.equal(garbage.status, 401);
    const expired = jwt.sign({ userId }, process.env.JWT_REFRESH_SECRET, { expiresIn: '-10s' });
    const exp = await req('PUT', '/refresh', { body: { refreshToken: expired } });
    assert.equal(exp.status, 401);
  });
  it('expired ACCESS token rejected 401', async () => {
    const expiredAccess = jwt.sign({ userId, role: 'CLIENT' }, process.env.JWT_ACCESS_SECRET, { expiresIn: '-10s' });
    const r = await req('GET', '/me', { token: expiredAccess });
    assert.equal(r.status, 401);
  });
  it('inactive account -> 403 ACCOUNT_INACTIVE on /me', async () => {
    const reg = await req('POST', '/register', { body: { name: 'Ina User', email: `ina${suffix}@test.local`, password: 'secret123' } });
    const inactiveId = reg.json.data.user.id;
    await sql`UPDATE users SET status='INACTIVE' WHERE id=${inactiveId}`;
    const r = await req('GET', '/me', { token: reg.json.data.accessToken });
    assert.equal(r.status, 403); assert.equal(r.json.error.code, 'ACCOUNT_INACTIVE');
    await sql`UPDATE users SET status='ACTIVE' WHERE id=${inactiveId}`;
  });
  it('logout invalidates refresh token', async () => {
    const login = await req('POST', '/login', { body: { email, password: 'secret123' } });
    const t = login.json.data;
    const out = await req('POST', '/logout', { token: t.accessToken, body: { refreshToken: t.refreshToken } });
    assert.equal(out.status, 200);
    const after = await req('PUT', '/refresh', { body: { refreshToken: t.refreshToken } });
    assert.equal(after.status, 401);
    // Access token remains valid after logout (stateless JWT, 15m) — reuse it for
    // later suites instead of another login (auth rate limit is 10/min/IP).
    tokens = t;
  });
});

describe('plans + subscriptions', () => {
  it('public plans list contains seeded plan; unknown plan features 404', async () => {
    const r = await req('GET', '/plans');
    assert.equal(r.status, 200);
    assert.ok(r.json.data.some((p) => (p.id || p.plan_id) === PLAN));
    const nf = await req('GET', `/plans/${'00000000-0000-0000-0000-0000000000ff'}`);
    assert.equal(nf.status, 404);
  });
  it('create subscription 201; duplicate same plan 409; me/usage shapes', async () => {
    const r = await req('POST', '/subscriptions', { token: tokens.accessToken, body: { planId: PLAN } });
    assert.equal(r.status, 201);
    const dup = await req('POST', '/subscriptions', { token: tokens.accessToken, body: { planId: PLAN } });
    assert.equal(dup.status, 409);
    const me = await req('GET', '/subscriptions/me', { token: tokens.accessToken });
    assert.equal(me.status, 200);
    assert.equal(me.json.data.plan_id ?? me.json.data.plan?.name !== undefined, true);
    const usage = await req('GET', '/subscriptions/me/usage', { token: tokens.accessToken });
    assert.equal(usage.status, 200);
    assert.ok(usage.json.data.usage.projects);
  });
  it('two-step switch: request 200, confirm with minted token 200, re-confirm 409, wrong-user token 400', async () => {
    const step1 = await req('PATCH', '/subscriptions/switch', { token: tokens.accessToken, body: { newPlanId: PLAN2 } });
    assert.equal(step1.status, 200, step1.text);
    const minted = jwt.sign({ userId, newPlanId: PLAN2 }, process.env.JWT_SECRET, { expiresIn: '15m' });
    const confirm = await req('POST', '/subscriptions/switch/confirm', { token: tokens.accessToken, body: { confirmationToken: minted } });
    assert.equal(confirm.status, 200, confirm.text);
    assert.equal(confirm.json.data.subscription.plan_id, PLAN2);
    const again = await req('POST', '/subscriptions/switch/confirm', { token: tokens.accessToken, body: { confirmationToken: minted } });
    assert.equal(again.status, 409);
    const otherToken = jwt.sign({ userId: '00000000-0000-0000-0000-0000000000ab', newPlanId: PLAN }, process.env.JWT_SECRET, { expiresIn: '15m' });
    const wrongUser = await req('POST', '/subscriptions/switch/confirm', { token: tokens.accessToken, body: { confirmationToken: otherToken } });
    assert.equal(wrongUser.status, 400);
  });
});

describe('projects + categories + calculate', () => {
  let projectId;
  it('categories tree/root/children/leaf + invalid uuid 400', async () => {
    const tree = await req('GET', '/categories/tree');
    assert.equal(tree.status, 200); assert.ok(Array.isArray(tree.json.data));
    const roots = await req('GET', '/categories');
    assert.ok(roots.json.data.some((c) => c.category_id === CAT_ROOT));
    const children = await req('GET', `/categories/${CAT_ROOT}/children`);
    assert.ok(children.json.data.some((c) => c.category_id === CAT_LEAF));
    const leaf = await req('GET', `/categories/${CAT_LEAF}/leaf`);
    assert.equal(leaf.status, 200); assert.ok(leaf.json.data.formulas.length >= 1);
    assert.ok(leaf.json.data.formulas[0].fields.some((f) => f.variable_name === 'L'));
    const bad = await req('GET', '/categories/not-a-uuid/leaf');
    assert.equal(bad.status, 400);
  });
  it('create project JSON 201; multipart without file 201; multipart with png fails controlled (no stack, Cloudinary absent)', async () => {
    const j = await req('POST', '/projects', { token: tokens.accessToken, body: { name: 'Scen JSON', budget_type: 'LOW' } });
    assert.equal(j.status, 201, j.text);
    projectId = j.json.data.project_id;
    const fd = new FormData();
    fd.append('name', 'Scen Multipart'); fd.append('budget_type', 'MEDIUM');
    const m = await req('POST', '/projects', { token: tokens.accessToken, raw: fd });
    assert.equal(m.status, 201, m.text);
    const png = new FormData();
    png.append('name', 'Scen Image'); png.append('budget_type', 'LOW');
    png.append('image', new Blob([Buffer.from('89504e470d0a1a0a', 'hex')], { type: 'image/png' }), 'x.png');
    const withImg = await req('POST', '/projects', { token: tokens.accessToken, raw: png });
    assert.ok(withImg.status >= 400, `expected failure without Cloudinary creds, got ${withImg.status}`);
    noStack(withImg);
  });
  it('calculate: 401 unauth, 400 empty field_values, unknown formula 500-no-stack, skipped bad-formula material listed', async () => {
    const noauth = await req('POST', '/calculate', { body: {} });
    assert.equal(noauth.status, 401);
    const empty = await req('POST', '/calculate', { token: tokens.accessToken, body: { category_id: CAT_LEAF, selected_formula_id: FORMULA_AREA, field_values: {} } });
    assert.equal(empty.status, 400);
    const badFormula = await req('POST', '/calculate', { token: tokens.accessToken, body: { category_id: CAT_LEAF, selected_formula_id: '00000000-0000-0000-0000-0000000000ff', field_values: { [FIELD_L]: 1 } } });
    assert.ok(badFormula.status >= 500); noStack(badFormula);
    // skipped material: formula row exists but has an invalid expression,
    // which is schema-valid and still follows the engine's skip path.
    const badMatId = '00000000-0000-0000-0000-0000000000d9';
    const badFormulaId = '00000000-0000-0000-0000-0000000000fa';
    await sql`INSERT INTO formulas (formula_id, category_id, formula_type, expression, output_unit, name_en, version)
      VALUES (${badFormulaId}, ${CAT_LEAF}, 'MATERIAL', 'unknown_symbol + 1', '00000000-0000-0000-0000-000000000011', 'Broken material formula', 1)
      ON CONFLICT (formula_id) DO NOTHING`;
    await sql`INSERT INTO resource_catalog (material_id, category_id, unit_id, material_name_en, material_name_ar, min_price_usd, unit_price_usd, max_price_usd, default_waste_factor, formula_id, material_type)
      VALUES (${badMatId}, ${CAT_LEAF}, '00000000-0000-0000-0000-000000000011', 'BrokenMat', 'BrokenMat', 1, 1, 1, 0.1, ${badFormulaId}, 'PRIMARY')
      ON CONFLICT (material_id) DO NOTHING`;
    const calc = await req('POST', '/calculate', { token: tokens.accessToken, body: { category_id: CAT_LEAF, selected_formula_id: FORMULA_AREA, selected_config_id: null, budget_type: 'MEDIUM', field_values: { [FIELD_L]: 4, [FIELD_W]: 5 } } });
    assert.equal(calc.status, 200, calc.text);
    assert.ok(calc.json.data.skipped_materials.some((s) => s.material_id === badMatId), 'bad-formula material must be in skipped_materials');
    await sql`DELETE FROM resource_catalog WHERE material_id=${badMatId}`;
  });
  it('export with no leaves -> 404', async () => {
    const r = await req('GET', `/projects/${projectId}/export`, { token: tokens.accessToken });
    assert.equal(r.status, 404); noStack(r);
  });
});

describe('public catalog + blog + AI', () => {
  it('materials/services/units public lists shape', async () => {
    const m = await req('GET', '/materials');
    assert.equal(m.status, 200); assert.ok(Array.isArray(m.json.data.data));
    const s = await req('GET', '/services');
    assert.equal(s.status, 200); assert.ok(Array.isArray(s.json.data.data));
    const u = await req('GET', '/units');
    assert.equal(u.status, 200); assert.ok(Array.isArray(u.json.data));
  });
  it('blog articles/tags public 200', async () => {
    const a = await req('GET', '/blog/articles');
    assert.equal(a.status, 200);
    const t = await req('GET', '/blog/tags');
    assert.equal(t.status, 200); assert.ok(Array.isArray(t.json.data));
  });
  it('AI questions+faq with seeded question; expert without Groq key fails controlled (no stack)', async () => {
    const q = await req('POST', '/ai/questions', { token: tokens.accessToken, body: { display_location: 'home' } });
    assert.equal(q.status, 200, q.text);
    assert.ok(q.json.data.questions.length >= 1);
    const qid = q.json.data.questions[0].id;
    const faq = await req('POST', `/ai/faq/${qid}`, { token: tokens.accessToken, body: { language: 'en' } });
    assert.equal(faq.status, 200, faq.text);
    const expert = await req('POST', '/ai/expert', { token: tokens.accessToken, body: { user_message: 'hello' } });
    assert.ok(expert.status >= 500, `expected controlled failure without GROQ_API_KEY, got ${expert.status}`);
    noStack(expert);
  });
});
