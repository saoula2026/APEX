/**
 * W1-T3: pure HTTP contract helpers shared by api.ts / authApi.ts.
 *
 * The PFE backend (server/utils/http.js) always speaks:
 *   success: { success: true, data }
 *   error:   { success: false, error: { code, message, details? } }
 * and interprets language from the `x-lang` header.
 */
import {
  createApiError,
  deriveLanguageHeader,
  extractErrorPayload,
  isSubscriptionErrorFor,
  redactQueryFromPath,
  unwrapResponseEnvelope,
} from '../api/httpHelpers';

describe('unwrapResponseEnvelope', () => {
  it('unwraps only the { success: true, data } envelope', () => {
    expect(unwrapResponseEnvelope({ success: true, data: { id: 1 } })).toEqual({ id: 1 });
    expect(unwrapResponseEnvelope({ success: true, data: null })).toBeNull();
    expect(unwrapResponseEnvelope({ success: true, data: [1, 2] })).toEqual([1, 2]);
  });

  it('passes non-envelope payloads through unchanged', () => {
    const raw = { project_id: 'p1', name: 'Villa' };
    expect(unwrapResponseEnvelope(raw)).toBe(raw);

    const legacy = { status: 'ok', data: { id: 1 } };
    expect(unwrapResponseEnvelope(legacy)).toBe(legacy);

    const failure = { success: false, error: { code: 'X', message: 'nope' } };
    expect(unwrapResponseEnvelope(failure)).toBe(failure);

    expect(unwrapResponseEnvelope('plain')).toBe('plain');
    expect(unwrapResponseEnvelope(42)).toBe(42);
    expect(unwrapResponseEnvelope(null)).toBeNull();
    expect(unwrapResponseEnvelope(undefined)).toBeUndefined();
  });

  it('does not unwrap a success flag without a data property', () => {
    const body = { success: true };
    expect(unwrapResponseEnvelope(body)).toBe(body);
  });
});

describe('isSubscriptionErrorFor', () => {
  it.each(['NO_SUBSCRIPTION', 'LIMIT_REACHED', 'FEATURE_NOT_AVAILABLE'])(
    'classifies 403 + %s as a subscription error',
    (code) => {
      expect(isSubscriptionErrorFor(403, code)).toBe(true);
    },
  );

  it('does not classify other 403 codes as subscription errors', () => {
    expect(isSubscriptionErrorFor(403, 'FORBIDDEN')).toBe(false);
    expect(isSubscriptionErrorFor(403, 'ADMIN_ONLY')).toBe(false);
    expect(isSubscriptionErrorFor(403, undefined)).toBe(false);
  });

  it('does not classify 500/429/network failures as subscription errors', () => {
    expect(isSubscriptionErrorFor(500, 'NO_SUBSCRIPTION')).toBe(false);
    expect(isSubscriptionErrorFor(500, '403')).toBe(false);
    expect(isSubscriptionErrorFor(429, 'RATE_LIMIT')).toBe(false);
    expect(isSubscriptionErrorFor('Network Error', 'NO_SUBSCRIPTION')).toBe(false);
  });
});

describe('createApiError', () => {
  it('shapes the full ApiError contract for a subscription 403', () => {
    const data = { success: false, error: { code: 'NO_SUBSCRIPTION', message: 'Subscribe' } };
    const err = createApiError({
      status: 403,
      message: 'Subscribe',
      code: 'NO_SUBSCRIPTION',
      data,
    });

    expect(err).toEqual({
      status: 403,
      message: 'Subscribe',
      code: 'NO_SUBSCRIPTION',
      data,
      isServerError: false,
      isSubscriptionError: true,
    });
  });

  it('marks 500 responses as server errors but not subscription errors', () => {
    const err = createApiError({ status: 500, message: 'Boom', code: 'INTERNAL_ERROR' });
    expect(err.isServerError).toBe(true);
    expect(err.isSubscriptionError).toBe(false);
  });

  it('marks network failures (no response) as server errors without subscription classification', () => {
    const err = createApiError({
      status: 'Network Error',
      message: 'Could not reach the server.',
      hasResponse: false,
    });
    expect(err.isServerError).toBe(true);
    expect(err.isSubscriptionError).toBe(false);
  });
});

describe('deriveLanguageHeader', () => {
  it('maps stored language to ar or en, defaulting to en', () => {
    expect(deriveLanguageHeader('ar')).toBe('ar');
    expect(deriveLanguageHeader('en')).toBe('en');
    expect(deriveLanguageHeader(null)).toBe('en');
    expect(deriveLanguageHeader(undefined)).toBe('en');
    expect(deriveLanguageHeader('')).toBe('en');
    expect(deriveLanguageHeader('fr')).toBe('en');
  });
});

describe('extractErrorPayload', () => {
  it('reads code/message/details from the PFE error envelope', () => {
    expect(
      extractErrorPayload({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request data', details: [{ field: 'name' }] },
      }),
    ).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request data',
      details: [{ field: 'name' }],
    });
  });

  it('falls back gracefully for non-envelope payloads', () => {
    expect(extractErrorPayload(null)).toEqual({});
    expect(extractErrorPayload('oops')).toEqual({});
    expect(extractErrorPayload({ message: 'flat message' })).toEqual({ message: 'flat message' });
  });
});

describe('redactQueryFromPath', () => {
  it('strips query strings and fragments so tokens are never logged', () => {
    expect(redactQueryFromPath('/verify-reset-token?token=secret123')).toBe(
      '/verify-reset-token',
    );
    expect(redactQueryFromPath('/projects/1/export?x=1#frag')).toBe('/projects/1/export');
    expect(redactQueryFromPath('/me')).toBe('/me');
    expect(redactQueryFromPath(undefined)).toBe('');
  });
});
