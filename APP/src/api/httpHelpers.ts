/**
 * Pure HTTP contract helpers for the PFE backend (W1-T3).
 *
 * Backend envelope (backend_pfe/utils/http.js):
 *   success: { success: true, data }
 *   error:   { success: false, error: { code, message, details? } }
 *
 * Keeping these helpers dependency-free makes the contract unit-testable
 * without React Native or axios.
 */

/** Normalized error shape rejected by the API client. */
export interface ApiError {
  status: number | 'Network Error';
  message: string;
  code?: string;
  data?: unknown;
  isServerError: boolean;
  isSubscriptionError: boolean;
}

export interface ApiErrorInput {
  status: number | 'Network Error';
  message: string;
  code?: string;
  data?: unknown;
  /**
   * Set to false when the request never received an HTTP response.
   * Omitted/false distinction: undefined means a response existed.
   */
  hasResponse?: boolean;
}

export interface ErrorPayload {
  code?: string;
  message?: string;
  details?: unknown;
}

const SUBSCRIPTION_ERROR_CODES: readonly string[] = [
  'NO_SUBSCRIPTION',
  'LIMIT_REACHED',
  'FEATURE_NOT_AVAILABLE',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * True only for the subscription/quota errors PFE returns with HTTP 403.
 * Other 403 codes and all 500s are ordinary failures (the old 500/403
 * workaround belonged to the fixed AppError argument-order bug).
 */
export function isSubscriptionErrorFor(
  status: number | 'Network Error',
  code?: string,
): boolean {
  return status === 403 && typeof code === 'string' && SUBSCRIPTION_ERROR_CODES.includes(code);
}

/**
 * Unwrap ONLY `{ success: true, data }`. Any other shape (raw row, array,
 * legacy `{ status: 'ok' }`, error envelope) passes through untouched.
 */
export function unwrapResponseEnvelope(payload: unknown): unknown {
  if (isRecord(payload) && payload.success === true && 'data' in payload) {
    return payload.data;
  }
  return payload;
}

/** Build the single ApiError shape used by every API rejection. */
export function createApiError(input: ApiErrorInput): ApiError {
  const error: ApiError = {
    status: input.status,
    message: input.message,
    isServerError:
      input.status === 'Network Error' ||
      input.hasResponse === false ||
      (typeof input.status === 'number' && input.status >= 500),
    isSubscriptionError: isSubscriptionErrorFor(input.status, input.code),
  };
  if (input.code !== undefined) error.code = input.code;
  if (input.data !== undefined) error.data = input.data;
  return error;
}

/** Derive the `x-lang` header value from the stored language preference. */
export function deriveLanguageHeader(storedLanguage: string | null | undefined): 'ar' | 'en' {
  return storedLanguage === 'ar' ? 'ar' : 'en';
}

/** Extract `{ code, message, details }` from PFE error envelopes (or flat bodies). */
export function extractErrorPayload(payload: unknown): ErrorPayload {
  if (!isRecord(payload)) return {};

  const nested = isRecord(payload.error) ? payload.error : null;
  const code =
    typeof nested?.code === 'string'
      ? nested.code
      : typeof payload.code === 'string'
        ? payload.code
        : undefined;
  const message =
    typeof nested?.message === 'string'
      ? nested.message
      : typeof payload.message === 'string'
        ? payload.message
        : undefined;
  const details = nested && 'details' in nested ? nested.details : undefined;

  const result: ErrorPayload = {};
  if (code !== undefined) result.code = code;
  if (message !== undefined) result.message = message;
  if (details !== undefined) result.details = details;
  return result;
}

/**
 * Strip query strings/fragments before logging a request path — tokens can
 * appear in query params (e.g. /verify-reset-token?token=...).
 */
export function redactQueryFromPath(url: string | undefined): string {
  return (url ?? '').split(/[?#]/)[0];
}
