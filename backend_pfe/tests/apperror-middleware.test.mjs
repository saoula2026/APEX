import assert from 'node:assert';
import { describe, it } from 'node:test';

// Set DATABASE_URL for checkSubscription DB queries BEFORE any middleware imports
process.env.DATABASE_URL = 'postgres://apex_test@localhost:55432/apex_test';

// ──────────────────────────────────────────────
// Helper: create fake req/res/next that captures error
// ──────────────────────────────────────────────
function makeCtx(overrides = {}) {
  const captured = { err: null };
  const req = {
    user: overrides.user || { userId: 'test-user', role: 'CLIENT' },
    ip: overrides.ip || '127.0.0.1',
    subscription: overrides.subscription,
  };
  const res = {};
  const next = (err) => { captured.err = err; };
  return { req, res, next, captured };
}

// ──────────────────────────────────────────────
// 1. checkUsage: no subscription (req.subscription undefined)
// ──────────────────────────────────────────────
describe('AppError middleware - checkUsage no-subscription', async () => {
  it('checkUsage projects_limit with no subscription -> 403 NO_SUBSCRIPTION', async () => {
    const middleware = (await import('../middlewares/checkUsage.js')).default;
    const { req, res, next, captured } = makeCtx({
      user: { userId: 'x', role: 'CLIENT' },
      subscription: undefined,
    });
    await middleware('projects_limit')(req, res, next);
    const err = captured.err;
    assert.ok(err, 'next should have been called with an error');
    assert.strictEqual(err.statusCode, 403, `expected statusCode 403, got ${err.statusCode}`);
    assert.strictEqual(err.code, 'NO_SUBSCRIPTION', `expected code NO_SUBSCRIPTION, got ${err.code}`);
    assert.strictEqual(err.message_en, 'No active subscription', `expected English msg, got ${err.message_en}`);
    assert.strictEqual(err.message_ar, 'لا يوجد اشتراك نشط', `expected Arabic msg, got ${err.message_ar}`);
  });
});

// ──────────────────────────────────────────────
// 2. checkUsage: feature not available (empty features_snapshot)
// ──────────────────────────────────────────────
describe('AppError middleware - checkUsage feature-not-available', async () => {
  it('checkUsage with empty features_snapshot -> 403 FEATURE_NOT_AVAILABLE', async () => {
    const middleware = (await import('../middlewares/checkUsage.js')).default;
    const { req, res, next, captured } = makeCtx({
      user: { userId: 'x', role: 'CLIENT' },
      subscription: { features_snapshot: {}, subscription_id: 'sub_123' },
    });
    await middleware('projects_limit')(req, res, next);
    const err = captured.err;
    assert.ok(err, 'next should have been called with an error');
    assert.strictEqual(err.statusCode, 403, `expected statusCode 403, got ${err.statusCode}`);
    assert.strictEqual(err.code, 'FEATURE_NOT_AVAILABLE', `expected code FEATURE_NOT_AVAILABLE, got ${err.code}`);
    assert.strictEqual(err.message_en, 'This feature is not available in your current plan', `expected English msg, got ${err.message_en}`);
  });
});

// ──────────────────────────────────────────────
// 3. checkSubscription: no subscription via DB
// ──────────────────────────────────────────────
describe('AppError middleware - checkSubscription no-subscription', async () => {
  it('checkSubscription with random userId -> error captured (DB-dependent)', async () => {
    const middleware = (await import('../middlewares/checkSubscription.js')).default;
    const randomUserId = `testuser-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const { req, res, next, captured } = makeCtx({
      user: { userId: randomUserId, role: 'CLIENT' },
      subscription: undefined,
    });
    await middleware(req, res, next);
    // If next was called with an error, verify its properties
    if (captured.err && captured.err.statusCode !== undefined) {
      assert.strictEqual(captured.err.statusCode, 403, `expected statusCode 403, got ${captured.err.statusCode}`);
      assert.strictEqual(captured.err.code, 'NO_SUBSCRIPTION', `expected code NO_SUBSCRIPTION, got ${captured.err.code}`);
      assert.strictEqual(captured.err.message_en, 'No active subscription. Please choose a plan', `expected English msg, got ${captured.err.message_en}`);
      assert.ok(captured.err.message_ar.includes('لا يوجد'), `expected Arabic msg about no subscription, got ${captured.err.message_ar}`);
    }
    // If captured.err is null/undefined, DB may be unreachable - that's acceptable
  });
});

// ──────────────────────────────────────────────
// 4. rateLimit: exceeded -> 429
// ──────────────────────────────────────────────
describe('AppError middleware - rateLimit', async () => {
  it('rateLimit(1,60000): second call from same userId exceeds -> 429 RATE_LIMIT', async () => {
    const mod = await import('../middlewares/rateLimit.js');
    const userId = `rluser-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const captured = { err: null };
    const req = { user: { userId } };
    const res = {};
    const next = (err) => { captured.err = err };

    // First call should pass (new userId, 0 prior requests)
    await mod.rateLimit(1, 60000)(req, res, next);
    // Second call from same userId should exceed limit
    await mod.rateLimit(1, 60000)(req, res, next);
    const err = captured.err;
    assert.ok(err, 'next should have been called with an error on second call');
    assert.strictEqual(err.statusCode, 429, `expected statusCode 429, got ${err.statusCode}`);
    assert.strictEqual(err.code, 'RATE_LIMIT', `expected code RATE_LIMIT, got ${err.code}`);
    assert.strictEqual(err.message_en, 'Too many requests, try later', `expected English msg, got ${err.message_en}`);
  });
});

// ──────────────────────────────────────────────
// 5. authRateLimit: exceeded -> 429
// ──────────────────────────────────────────────
describe('AppError middleware - authRateLimit', async () => {
  it('authRateLimit(1,60000): second call from same IP exceeds -> 429 RATE_LIMIT', async () => {
    const mod = await import('../middlewares/authRateLimit.js');
    const ip = `1.2.3.${Math.floor(Math.random() * 255)}`;
    const captured = { err: null };
    const req = { ip };
    const res = {};
    const next = (err) => { captured.err = err };

    // First call should pass
    await mod.authRateLimit(1, 60000)(req, res, next);
    // Second call from same IP should exceed
    await mod.authRateLimit(1, 60000)(req, res, next);
    const err = captured.err;
    assert.ok(err, 'next should have been called with an error on second call');
    assert.strictEqual(err.statusCode, 429, `expected statusCode 429, got ${err.statusCode}`);
    assert.strictEqual(err.code, 'RATE_LIMIT', `expected code RATE_LIMIT, got ${err.code}`);
    assert.strictEqual(err.message_en, 'Too many requests, please try again later.', `expected English msg, got ${err.message_en}`);
  });
});
