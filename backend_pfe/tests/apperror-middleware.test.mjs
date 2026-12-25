import assert from 'node:assert';
import { describe, it } from 'node:test';
import { AppError } from '../utils/AppError.js';

describe('AppError argument order bug', () => {
  // Simulate the buggy call pattern: new AppError(message, CODE, status)
  // AppError constructor: (message_en, message_ar, code, statusCode=500)

  it('checkUsage no-subscription: bug confirms statusCode=500, code=403', () => {
    const err = new AppError('No active subscription', 'NO_SUBSCRIPTION', 403);
    // BUG: statusCode is 500 (default) instead of 403
    // BUG: code is 403 (the status arg) instead of 'NO_SUBSCRIPTION'
    assert.strictEqual(err.statusCode, 500, 'BUG: statusCode should be 500 (default) when 3 args passed');
    assert.strictEqual(err.code, 403, 'BUG: code should be 403 (the status arg) when 3 args passed');
    assert.strictEqual(err.message_ar, 'NO_SUBSCRIPTION', 'BUG: message_ar should be the code string');
  });

  it('rateLimit exceeded: bug confirms statusCode=500, code=429', () => {
    const err = new AppError('Too many requests, try later', 'RATE_LIMIT', 429);
    assert.strictEqual(err.statusCode, 500, 'BUG: statusCode should be 500 (default) when 3 args passed');
    assert.strictEqual(err.code, 429, 'BUG: code should be 429 (the status arg) when 3 args passed');
    assert.strictEqual(err.message_ar, 'RATE_LIMIT', 'BUG: message_ar should be the code string');
  });

  it('authRateLimit exceeded: bug confirms statusCode=500, code=429', () => {
    const err = new AppError('Too many requests, please try again later.', 'RATE_LIMIT', 429);
    assert.strictEqual(err.statusCode, 500, 'BUG: statusCode should be 500 (default) when 3 args passed');
    assert.strictEqual(err.code, 429, 'BUG: code should be 429 (the status arg) when 3 args passed');
    assert.strictEqual(err.message_ar, 'RATE_LIMIT', 'BUG: message_ar should be the code string');
  });

  it('authenticate ACCOUNT_INACTIVE: bug confirms statusCode=500, code=403', () => {
    const err = new AppError('Your account is inactive.', 'ACCOUNT_INACTIVE', 403);
    assert.strictEqual(err.statusCode, 500, 'BUG: statusCode should be 500 (default) when 3 args passed');
    assert.strictEqual(err.code, 403, 'BUG: code should be 403 (the status arg) when 3 args passed');
    assert.strictEqual(err.message_ar, 'ACCOUNT_INACTIVE', 'BUG: message_ar should be the code string');
  });

  it('checkUsage feature-not-available: bug confirms statusCode=500, code=403', () => {
    const err = new AppError('This feature is not available in your current plan', 'FEATURE_NOT_AVAILABLE', 403);
    assert.strictEqual(err.statusCode, 500, 'BUG: statusCode should be 500 (default) when 3 args passed');
    assert.strictEqual(err.code, 403, 'BUG: code should be 403 (the status arg) when 3 args passed');
    assert.strictEqual(err.message_ar, 'FEATURE_NOT_AVAILABLE', 'BUG: message_ar should be the code string');
  });

  it('checkUsage LIMIT_REACHED: bug confirms statusCode=500, code=403', () => {
    const err = new AppError('You have reached your limit for projects', 'LIMIT_REACHED', 403);
    assert.strictEqual(err.statusCode, 500, 'BUG: statusCode should be 500 (default) when 3 args passed');
    assert.strictEqual(err.code, 403, 'BUG: code should be 403 (the status arg) when 3 args passed');
    assert.strictEqual(err.message_ar, 'LIMIT_REACHED', 'BUG: message_ar should be the code string');
  });

  it('checkUsage INTERNAL_ERROR: bug confirms statusCode=500, code=500', () => {
    const err = new AppError('No usage counter implemented for projects', 'INTERNAL_ERROR', 500);
    assert.strictEqual(err.statusCode, 500, 'BUG: statusCode is 500 (default or explicit)');
    assert.strictEqual(err.code, 500, 'BUG: code is 500 (the status arg) instead of INTERNAL_ERROR');
    assert.strictEqual(err.message_ar, 'INTERNAL_ERROR', 'BUG: message_ar is the code string');
  });
});
