/**
 * W1-T2: single-source base URL (EXPO_PUBLIC_API_URL) + one-time migration
 * of legacy AsyncStorage keys pointing at the retired Railway host.
 *
 * NOTE on env handling: babel-preset-expo inlines `process.env.EXPO_PUBLIC_*`
 * at transform time even under Jest, so jest.config.js forces
 * EXPO_PUBLIC_API_URL (ENV_URL below) before these modules are transformed.
 * That is why the env-related assertions use fixed literals instead of
 * runtime `process.env` manipulation.
 */
const ENV_URL = 'http://10.0.2.2:5000/api'; // keep in sync with jest.config.js
const LEGACY_RAILWAY_URL = 'https://pfe1-production.up.railway.app/api';

type Store = Map<string, string>;

// In-memory replacement for AsyncStorage so migrations are observable.
jest.mock('~/utils/storage', () => {
  const store = new Map<string, string>();
  return {
    __store: store,
    storage: {
      getItem: jest.fn((key: string) =>
        Promise.resolve(store.has(key) ? store.get(key)! : null),
      ),
      setItem: jest.fn((key: string, value: string) => {
        store.set(key, value);
        return Promise.resolve();
      }),
      deleteItem: jest.fn((key: string) => {
        store.delete(key);
        return Promise.resolve();
      }),
      clear: jest.fn(() => {
        store.clear();
        return Promise.resolve();
      }),
    },
  };
});

import { STORAGE_KEYS } from '~/constants/config';
import {
  LEGACY_RAILWAY_HOST,
  createBaseUrlEnv,
  normalizeTrailingSlashes,
  resolveApiBaseUrl,
} from '~/utils/baseUrl';
import type * as NetworkModule from '~/utils/network';

let network: typeof NetworkModule;
let store: Store;

beforeEach(() => {
  // Fresh module registry per test: the migration is memoised per session,
  // so each test needs its own "app boot".
  jest.resetModules();
  network = require('~/utils/network');
  store = (jest.requireMock('~/utils/storage') as { __store: Store }).__store;
});

// ─── Pure helpers (src/utils/baseUrl.ts) ──────────────────────────────────────

describe('resolveApiBaseUrl / normalizeTrailingSlashes', () => {
  it('normalises trailing slashes', () => {
    expect(normalizeTrailingSlashes('http://10.0.2.2:5000/api///')).toBe(
      'http://10.0.2.2:5000/api',
    );
  });

  it('throws the clear config error when the env value is missing or empty', () => {
    const message =
      'EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env and set the backend URL (including /api).';
    expect(() => resolveApiBaseUrl(undefined)).toThrow(message);
    expect(() => resolveApiBaseUrl(null)).toThrow(message);
    expect(() => resolveApiBaseUrl('')).toThrow(message);
    expect(() => resolveApiBaseUrl('   ')).toThrow(message);
  });

  it('trims whitespace and normalises a present value', () => {
    expect(resolveApiBaseUrl(' http://10.0.2.2:5000/api/ ')).toBe(
      'http://10.0.2.2:5000/api',
    );
  });

  it('createBaseUrlEnv captures the raw value: getBaseUrl normalises, or throws when absent', () => {
    expect(createBaseUrlEnv('http://10.0.2.2:5000/api///').getBaseUrl()).toBe(
      'http://10.0.2.2:5000/api',
    );
    expect(() => createBaseUrlEnv(undefined).getBaseUrl()).toThrow(
      /EXPO_PUBLIC_API_URL is not set/,
    );
  });

  it('clearLegacyKeys deletes all given keys and swallows storage errors (warns in dev)', async () => {
    const deleted: string[] = [];
    await createBaseUrlEnv(ENV_URL).clearLegacyKeys(
      { deleteItem: (key) => { deleted.push(key); return Promise.resolve(); } },
      ['key-a', 'key-b'],
    );
    expect(deleted).toEqual(['key-a', 'key-b']);

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(
      createBaseUrlEnv(ENV_URL).clearLegacyKeys(
        { deleteItem: () => Promise.reject(new Error('disk full')) },
        ['key-a'],
      ),
    ).resolves.toBeUndefined(); // no rethrow
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

// ─── Wiring + one-time migration (src/utils/network.ts) ──────────────────────

describe('legacy base-URL migration', () => {
  it('deletes keys containing the old Railway host, sets the flag, and detectBaseUrl returns the env URL', async () => {
    // Keys point at baseUrl's own LEGACY_RAILWAY_HOST (single definition).
    store.set(STORAGE_KEYS.CUSTOM_SERVER_URL, `https://${LEGACY_RAILWAY_HOST}/api`);
    store.set(STORAGE_KEYS.RESOLVED_API_URL, `https://${LEGACY_RAILWAY_HOST}/api`);

    await expect(network.detectBaseUrl()).resolves.toBe(ENV_URL);

    expect(store.has(STORAGE_KEYS.CUSTOM_SERVER_URL)).toBe(false);
    expect(store.has(STORAGE_KEYS.RESOLVED_API_URL)).toBe(false);
    expect(store.get(network.API_URL_MIGRATION_KEY)).toBe('1');
    expect(network.getCachedBaseUrl()).toBe(ENV_URL);
  });

  it('mixed case: legacy custom deleted while a clean RESOLVED_API_URL is preserved', async () => {
    const cleanResolved = 'http://192.168.1.50:5000/api';
    store.set(STORAGE_KEYS.CUSTOM_SERVER_URL, LEGACY_RAILWAY_URL);
    store.set(STORAGE_KEYS.RESOLVED_API_URL, cleanResolved);

    await expect(network.detectBaseUrl()).resolves.toBe(ENV_URL);

    expect(store.has(STORAGE_KEYS.CUSTOM_SERVER_URL)).toBe(false);
    expect(store.get(STORAGE_KEYS.RESOLVED_API_URL)).toBe(cleanResolved); // preserved
    expect(store.get(network.API_URL_MIGRATION_KEY)).toBe('1');
  });

  it('mixed case (reverse): legacy RESOLVED_API_URL deleted while a clean CUSTOM_SERVER_URL is preserved', async () => {
    const cleanCustom = 'http://192.168.1.50:5000/api';
    store.set(STORAGE_KEYS.CUSTOM_SERVER_URL, cleanCustom);
    store.set(STORAGE_KEYS.RESOLVED_API_URL, LEGACY_RAILWAY_URL);

    await expect(network.detectBaseUrl()).resolves.toBe(ENV_URL);

    expect(store.get(STORAGE_KEYS.CUSTOM_SERVER_URL)).toBe(cleanCustom); // preserved
    expect(store.has(STORAGE_KEYS.RESOLVED_API_URL)).toBe(false);
    expect(store.get(network.API_URL_MIGRATION_KEY)).toBe('1');
  });

  it('leaves non-Railway values untouched, but the env URL still wins in detectBaseUrl', async () => {
    const custom = 'http://my-custom.example:5000/api';
    store.set(STORAGE_KEYS.CUSTOM_SERVER_URL, custom);
    store.set(STORAGE_KEYS.RESOLVED_API_URL, 'http://10.0.0.4:5000/api');

    await expect(network.detectBaseUrl()).resolves.toBe(ENV_URL);

    // Not our legacy host → migration must not touch it (env wins regardless).
    expect(store.get(STORAGE_KEYS.CUSTOM_SERVER_URL)).toBe(custom);
    expect(store.get(STORAGE_KEYS.RESOLVED_API_URL)).toBe('http://10.0.0.4:5000/api');
    expect(store.get(network.API_URL_MIGRATION_KEY)).toBe('1');
  });

  it('runs only once: a legacy value written after the first call is not re-deleted', async () => {
    store.set(STORAGE_KEYS.RESOLVED_API_URL, LEGACY_RAILWAY_URL);
    await network.detectBaseUrl();
    expect(store.get(network.API_URL_MIGRATION_KEY)).toBe('1');

    // A stale writer re-inserts the retired host after migration ran.
    store.set(STORAGE_KEYS.CUSTOM_SERVER_URL, LEGACY_RAILWAY_URL);
    await network.detectBaseUrl();

    expect(store.get(STORAGE_KEYS.CUSTOM_SERVER_URL)).toBe(LEGACY_RAILWAY_URL);
  });

  it('skips migration entirely when the flag is already set (first run of a fresh session)', async () => {
    store.set(network.API_URL_MIGRATION_KEY, '1');
    store.set(STORAGE_KEYS.CUSTOM_SERVER_URL, LEGACY_RAILWAY_URL);

    await expect(network.detectBaseUrl()).resolves.toBe(ENV_URL);

    expect(store.get(STORAGE_KEYS.CUSTOM_SERVER_URL)).toBe(LEGACY_RAILWAY_URL);
  });

  it('primeBaseUrlFromCache runs the same one-time migration', async () => {
    store.set(STORAGE_KEYS.RESOLVED_API_URL, LEGACY_RAILWAY_URL);

    await network.primeBaseUrlFromCache();

    expect(store.has(STORAGE_KEYS.RESOLVED_API_URL)).toBe(false);
    expect(store.get(network.API_URL_MIGRATION_KEY)).toBe('1');
  });

  it('warns and leaves the flag unset when storage reads fail, so the next boot retries', async () => {
    const { storage } = jest.requireMock('~/utils/storage') as {
      storage: { getItem: jest.Mock };
    };
    storage.getItem.mockRejectedValueOnce(new Error('disk read failed'));
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    // Migration failure is non-fatal: detectBaseUrl still resolves via env.
    await expect(network.detectBaseUrl()).resolves.toBe(ENV_URL);

    expect(store.has(network.API_URL_MIGRATION_KEY)).toBe(false);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('does not set the migration flag when storage.setItem fails, and detectBaseUrl still resolves', async () => {
    const { storage } = jest.requireMock('~/utils/storage') as {
      storage: { setItem: jest.Mock };
    };
    storage.setItem.mockRejectedValueOnce(new Error('disk full'));
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    // setItem is only used for the flag here; its failure must not break
    // base-URL resolution, only defer the migration to the next boot.
    await expect(network.detectBaseUrl()).resolves.toBe(ENV_URL);

    expect(store.has(network.API_URL_MIGRATION_KEY)).toBe(false);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe('legacy setters', () => {
  it('resetCachedBaseUrl clears both legacy keys', async () => {
    store.set(STORAGE_KEYS.CUSTOM_SERVER_URL, LEGACY_RAILWAY_URL);
    store.set(STORAGE_KEYS.RESOLVED_API_URL, LEGACY_RAILWAY_URL);

    await network.resetCachedBaseUrl();

    expect(store.has(STORAGE_KEYS.CUSTOM_SERVER_URL)).toBe(false);
    expect(store.has(STORAGE_KEYS.RESOLVED_API_URL)).toBe(false);
  });

  it('setCachedBaseUrl ignores the given URL (single-source env wins) and only removes legacy keys', async () => {
    store.set(STORAGE_KEYS.CUSTOM_SERVER_URL, LEGACY_RAILWAY_URL);
    store.set(STORAGE_KEYS.RESOLVED_API_URL, LEGACY_RAILWAY_URL);

    await network.setCachedBaseUrl('http://someone-else.example/api');

    expect(store.has(STORAGE_KEYS.CUSTOM_SERVER_URL)).toBe(false);
    expect(store.has(STORAGE_KEYS.RESOLVED_API_URL)).toBe(false);
    expect(network.getCachedBaseUrl()).toBe(ENV_URL);
  });
});
