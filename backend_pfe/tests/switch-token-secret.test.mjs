import assert from 'node:assert';
import { describe, it } from 'node:test';

// Env MUST be set before dynamically importing the service / database config.
process.env.DATABASE_URL = 'postgres://apex_test@localhost:55432/apex_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
process.env.JWT_SECRET = 'switch-token-test-secret';

const TEST_SECRET = 'switch-token-test-secret';
const OLD_PUBLIC_FALLBACK = 'your-secret-key';

let generateSwitchToken;
let validateSwitchToken;
let AuthError;
let jwt;

async function loadModules() {
  if (!generateSwitchToken) {
    const service = await import('../services/auth/subscription.service.js');
    generateSwitchToken = service.generateSwitchToken;
    validateSwitchToken = service.validateSwitchToken;
    ({ AuthError } = await import('../utils/AppError.js'));
    jwt = (await import('jsonwebtoken')).default;
  }
}

describe('switch token secret', () => {
  it('roundtrip with JWT_SECRET returns userId/newPlanId', async () => {
    await loadModules();
    process.env.JWT_SECRET = TEST_SECRET;
    const token = generateSwitchToken('user-1', 'plan-2');
    assert.strictEqual(typeof token, 'string');
    const decoded = validateSwitchToken(token);
    assert.deepStrictEqual(decoded, { userId: 'user-1', newPlanId: 'plan-2' });
  });

  it('tampered token throws AuthError 401', async () => {
    await loadModules();
    process.env.JWT_SECRET = TEST_SECRET;
    const token = generateSwitchToken('user-1', 'plan-2');
    const tampered = `${token.slice(0, -2)}${token.endsWith('aa') ? 'bb' : 'aa'}`;
    assert.throws(
      () => validateSwitchToken(tampered),
      (err) => err instanceof AuthError && err.statusCode === 401 && err.code === 'AUTH_ERROR',
    );
  });

  it('missing JWT_SECRET: generate fails closed and does not sign with fallback', async () => {
    await loadModules();
    const previous = process.env.JWT_SECRET;
    try {
      delete process.env.JWT_SECRET;
      assert.throws(
        () => generateSwitchToken('user-1', 'plan-2'),
        (err) =>
          err instanceof AuthError &&
          err.statusCode === 401 &&
          /JWT_SECRET/.test(err.message) &&
          !/Invalid confirmation token/.test(err.message),
      );
    } finally {
      if (previous === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = previous;
    }
  });

  it('empty JWT_SECRET: generate fails closed', async () => {
    await loadModules();
    const previous = process.env.JWT_SECRET;
    try {
      process.env.JWT_SECRET = '';
      assert.throws(
        () => generateSwitchToken('user-1', 'plan-2'),
        (err) =>
          err instanceof AuthError &&
          err.statusCode === 401 &&
          /JWT_SECRET/.test(err.message),
      );
    } finally {
      if (previous === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = previous;
    }
  });

  it('missing JWT_SECRET: token forged with old public fallback is rejected as misconfiguration', async () => {
    await loadModules();
    const forged = jwt.sign(
      { userId: 'attacker', newPlanId: 'plan-2' },
      OLD_PUBLIC_FALLBACK,
      { expiresIn: '15m' },
    );
    const previous = process.env.JWT_SECRET;
    try {
      delete process.env.JWT_SECRET;
      assert.throws(
        () => validateSwitchToken(forged),
        (err) =>
          err instanceof AuthError &&
          err.statusCode === 401 &&
          /JWT_SECRET/.test(err.message) &&
          !/Invalid confirmation token/.test(err.message),
      );
    } finally {
      if (previous === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = previous;
    }
  });

  it('configured JWT_SECRET: token signed with old public fallback is rejected as invalid token', async () => {
    await loadModules();
    const forged = jwt.sign(
      { userId: 'attacker', newPlanId: 'plan-2' },
      OLD_PUBLIC_FALLBACK,
      { expiresIn: '15m' },
    );
    process.env.JWT_SECRET = TEST_SECRET;
    assert.throws(
      () => validateSwitchToken(forged),
      (err) =>
        err instanceof AuthError &&
        err.statusCode === 401 &&
        err.message === 'Invalid confirmation token',
    );
  });
});
