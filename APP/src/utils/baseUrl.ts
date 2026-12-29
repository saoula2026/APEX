/**
 * Pure base-URL helpers for the Apex app (W1-T2).
 *
 * Deliberately free of imports: no storage, no fetch, no `process.env` reads.
 * The env value is passed in by the caller (inlined at build time by
 * Metro/babel-preset-expo from EXPO_PUBLIC_API_URL), which keeps this module
 * trivially unit-testable.
 */

/** Retired host whose cached/override keys must not survive migration. */
export const LEGACY_RAILWAY_HOST = 'pfe1-production.up.railway.app';

/** Strip trailing slashes so `…/api///` and `…/api` behave identically. */
export const normalizeTrailingSlashes = (url: string): string =>
  url.replace(/\/+$/, '');

/**
 * Resolve the single-source backend base URL (including the /api suffix).
 *
 * @param raw value of EXPO_PUBLIC_API_URL (may be undefined at build time)
 * @throws the clear config error when missing/empty — failing loudly beats
 *         silently calling the wrong host.
 */
export function resolveApiBaseUrl(raw: string | undefined | null): string {
  const value = (raw ?? '').trim();
  if (!value) {
    throw new Error(
      'EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env and set the backend URL (including /api).',
    );
  }
  return normalizeTrailingSlashes(value);
}

/** Minimal structural type so this module needs no storage import. */
export interface LegacyKeyStorage {
  deleteItem(key: string): Promise<void>;
}

export interface BaseUrlEnv {
  /** Normalised base URL; throws the config error when the env var is absent. */
  getBaseUrl(): string;
  /**
   * Best-effort cleanup of legacy override keys. Failures are logged in
   * __DEV__ and NOT rethrown: nothing reads these keys anymore, so a
   * storage error must not break the app.
   */
  clearLegacyKeys(storage: LegacyKeyStorage, keys: readonly string[]): Promise<void>;
}

/**
 * Build the base-URL facade over a pre-read EXPO_PUBLIC_API_URL value.
 * The value is captured here (inlined at build time), so `getBaseUrl()`
 * is a pure lookup afterwards.
 */
export function createBaseUrlEnv(raw: string | undefined): BaseUrlEnv {
  return {
    getBaseUrl: () => resolveApiBaseUrl(raw),
    clearLegacyKeys: async (storage, keys) => {
      try {
        for (const key of keys) {
          await storage.deleteItem(key);
        }
      } catch (err) {
        // Non-fatal: legacy keys are ignored by the single-source env lookup.
        if (__DEV__) {
          console.warn('[Network] failed to clear legacy base-URL keys:', err);
        }
      }
    },
  };
}
