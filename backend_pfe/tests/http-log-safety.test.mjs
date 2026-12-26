import assert from 'node:assert';
import { describe, it } from 'node:test';

import { handleError } from '../utils/http.js';
import { AppError, ConflictError } from '../utils/AppError.js';

// ──────────────────────────────────────────────
// Fake Express response capturing status + JSON body
// ──────────────────────────────────────────────
function makeRes(lang = 'en') {
  const captured = { status: null, body: null };
  const res = {
    locals: { lang },
    status(code) {
      captured.status = code;
      return this;
    },
    json(body) {
      captured.body = body;
      return this;
    },
  };
  return { res, captured };
}

// Recursively assert no `stack` key appears anywhere in a response body.
function hasKeyDeep(value, key) {
  if (Array.isArray(value)) return value.some((v) => hasKeyDeep(v, key));
  if (value && typeof value === 'object') {
    if (Object.prototype.hasOwnProperty.call(value, key)) return true;
    return Object.values(value).some((v) => hasKeyDeep(v, key));
  }
  return false;
}

describe('http.handleError - log safety', () => {
  it('plain Error -> 500 INTERNAL_ERROR with NO stack field in response body', () => {
    const { res, captured } = makeRes();
    const err = new Error('boom');
    assert.ok(typeof err.stack === 'string' && err.stack.length > 0, 'plain Error should carry a stack');

    handleError(res, err);

    assert.strictEqual(captured.status, 500);
    assert.strictEqual(captured.body.success, false);
    assert.strictEqual(captured.body.error.code, 'INTERNAL_ERROR');
    assert.strictEqual(hasKeyDeep(captured.body, 'stack'), false, 'response must not contain stack');
    assert.strictEqual(JSON.stringify(captured.body).includes('boom'), false, 'server internals must not leak');
  });

  it('AppError -> preserves its status, code and message', () => {
    const { res, captured } = makeRes();
    const err = new AppError('Custom failure', 'فشل مخصص', 'CUSTOM_CODE', 418);

    handleError(res, err);

    assert.strictEqual(captured.status, 418);
    assert.strictEqual(captured.body.success, false);
    assert.strictEqual(captured.body.error.code, 'CUSTOM_CODE');
    assert.strictEqual(captured.body.error.message, 'Custom failure');
    assert.strictEqual(hasKeyDeep(captured.body, 'stack'), false);
  });

  it('ConflictError -> 409 CONFLICT preserved', () => {
    const { res, captured } = makeRes();
    const err = new ConflictError('Already exists', 'موجود بالفعل');

    handleError(res, err);

    assert.strictEqual(captured.status, 409);
    assert.strictEqual(captured.body.error.code, 'CONFLICT');
    assert.strictEqual(captured.body.error.message, 'Already exists');
  });

  it('plain Error with statusCode 409 and string code -> 409 with that code/message', () => {
    const { res, captured } = makeRes();
    const err = new Error('Tag already exists');
    err.statusCode = 409;
    err.code = 'CONFLICT';

    handleError(res, err);

    assert.strictEqual(captured.status, 409);
    assert.strictEqual(captured.body.success, false);
    assert.strictEqual(captured.body.error.code, 'CONFLICT');
    assert.strictEqual(captured.body.error.message, 'Tag already exists');
    assert.strictEqual(hasKeyDeep(captured.body, 'stack'), false);
  });

  it('plain Error with statusCode but no string code -> falls back to 500 without stack', () => {
    const { res, captured } = makeRes();
    const err = new Error('Malformed status only');
    err.statusCode = 409;

    handleError(res, err);

    assert.strictEqual(captured.status, 500);
    assert.strictEqual(captured.body.error.code, 'INTERNAL_ERROR');
    assert.strictEqual(hasKeyDeep(captured.body, 'stack'), false);
  });

  it('plain Error with out-of-range statusCode and string code -> falls back to 500 without stack', () => {
    const { res, captured } = makeRes();
    const err = new Error('Odd status');
    err.statusCode = 200;
    err.code = 'NOT_AN_ERROR';

    handleError(res, err);

    assert.strictEqual(captured.status, 500);
    assert.strictEqual(captured.body.error.code, 'INTERNAL_ERROR');
    assert.strictEqual(hasKeyDeep(captured.body, 'stack'), false);
  });
});
