/**
 * Base-URL resolution for the Apex app (W1-T2 wiring layer).
 *
 * Single source of truth
 * ──────────────────────
 * The backend base URL comes from `EXPO_PUBLIC_API_URL` only — read once
 * (inlined at build time by Metro/babel-preset-expo) and handed to the pure
 * helpers in `~/utils/baseUrl`. There is no probing, no candidate-host list,
 * and no runtime override of the URL itself.
 *
 * This module keeps three jobs:
 *   1. A one-time boot migration that deletes legacy AsyncStorage keys still
 *      pointing at the retired Railway host (guarded by API_URL_MIGRATION_KEY).
 *   2. Thin wrappers (`detectBaseUrl`, `getCachedBaseUrl`,
 *      `primeBaseUrlFromCache`) kept for call-site compatibility
 *      (api.ts, authApi.ts, imageResolver.ts, app/_layout.tsx).
 *   3. Legacy-key cleanup helpers (`resetCachedBaseUrl`, `setCachedBaseUrl`).
 *
 * Public API
 * ──────────
 *   detectBaseUrl()         → Promise<string> // migrate once, then env value
 *   getCachedBaseUrl()      → string          // sync env value (throws if unset)
 *   primeBaseUrlFromCache() → Promise<void>   // run migration once at app boot
 *   setCachedBaseUrl(url)   → Promise<void>   // no-op (see comment)
 *   resetCachedBaseUrl()    → Promise<void>   // clear legacy keys
 */
import { storage } from '~/utils/storage';
import { STORAGE_KEYS } from '~/constants/config';
import { createBaseUrlEnv, LEGACY_RAILWAY_HOST } from '~/utils/baseUrl';

/**
 * One-time migration flag: legacy base-URL keys pointing at the retired
 * Railway host have been cleaned up. Lives here (not in STORAGE_KEYS) to
 * keep config.ts focused on shared app constants; STORAGE_KEYS only holds
 * keys that multiple modules read.
 */
export const API_URL_MIGRATION_KEY = '@apex_api_url_migration_v1';

// Build-time-inlined EXPO_PUBLIC_API_URL (see ~/utils/baseUrl).
const envBaseUrl = createBaseUrlEnv(process.env.EXPO_PUBLIC_API_URL);

// ─── One-time legacy migration ────────────────────────────────────────────────

// Memoised per session: `detectBaseUrl()` may be called by every request.
let migrationPromise: Promise<void> | null = null;

/**
 * Delete each legacy key only if its own value references the retired
 * Railway host, then set the one-time flag. If storage fails, the flag is
 * intentionally NOT set (and only logged in dev), so the migration retries
 * on the next boot.
 */
const runLegacyMigrationOnce = (): Promise<void> => {
  if (!migrationPromise) {
    migrationPromise = (async () => {
      try {
        const done = await storage.getItem(API_URL_MIGRATION_KEY);
        if (done === '1') return; // migration already ran on a previous boot

        // Per-key semantics: a clean value in one key must survive even
        // when the other key still points at the retired host.
        const custom = await storage.getItem(STORAGE_KEYS.CUSTOM_SERVER_URL);
        const resolved = await storage.getItem(STORAGE_KEYS.RESOLVED_API_URL);
        if (custom && custom.includes(LEGACY_RAILWAY_HOST)) {
          await storage.deleteItem(STORAGE_KEYS.CUSTOM_SERVER_URL);
        }
        if (resolved && resolved.includes(LEGACY_RAILWAY_HOST)) {
          await storage.deleteItem(STORAGE_KEYS.RESOLVED_API_URL);
        }
        await storage.setItem(API_URL_MIGRATION_KEY, '1');
      } catch (err) {
        // Non-fatal: the env URL works regardless, so only warn and leave
        // the flag unset → the next boot retries the migration.
        if (__DEV__) {
          console.warn('[Network] legacy base-URL migration failed (will retry next launch):', err);
        }
      }
    })();
  }
  return migrationPromise;
};

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Resolve the base URL: run the one-time legacy migration, then return the
 * single-source env value. Throws the config error if EXPO_PUBLIC_API_URL
 * is not set (app must fail loudly, not call a wrong host).
 */
export const detectBaseUrl = async (): Promise<string> => {
  await runLegacyMigrationOnce();
  return envBaseUrl.getBaseUrl();
};

/**
 * Synchronous best-effort getter for call sites that cannot await
 * (e.g. imageResolver). Returns the env value; propagates the clear
 * config error when EXPO_PUBLIC_API_URL is missing.
 */
export const getCachedBaseUrl = (): string => envBaseUrl.getBaseUrl();

/**
 * No-op by design: EXPO_PUBLIC_API_URL is the single source of truth, so a
 * runtime URL override is ignored. Kept for API compatibility with older
 * call sites — it only removes the now-legacy keys (full settings-screen
 * cleanup lands in a later task).
 */
export const setCachedBaseUrl = async (_url: string): Promise<void> => {
  await envBaseUrl.clearLegacyKeys(storage, [
    STORAGE_KEYS.RESOLVED_API_URL,
    STORAGE_KEYS.CUSTOM_SERVER_URL,
  ]);
};

/**
 * Forget any cached/override base URL (both legacy keys). Next
 * `detectBaseUrl()` still returns the env value.
 */
export const resetCachedBaseUrl = async (): Promise<void> => {
  await envBaseUrl.clearLegacyKeys(storage, [
    STORAGE_KEYS.RESOLVED_API_URL,
    STORAGE_KEYS.CUSTOM_SERVER_URL,
  ]);
};

/**
 * Run the one-time legacy migration. Called once at app startup
 * (app/_layout.tsx) so stale Railway keys are gone before the first request.
 * Resolves after migration; the base URL itself comes from the env.
 */
export const primeBaseUrlFromCache = async (): Promise<void> => {
  await runLegacyMigrationOnce();
};
