/**
 * Apex — Centralized Configuration Constants
 *
 * All magic strings, storage keys, enums, and app-level config live here.
 * Never write these inline in screens or services.
 */

// ─── Storage Keys ─────────────────────────────────────────────────────────────

export const STORAGE_KEYS = {
  USER_TOKEN: 'userToken',
  REFRESH_TOKEN: 'refreshToken',
  USER_DATA: 'userData',
  USER_LANGUAGE: 'userLanguage',
  CUSTOM_SERVER_URL: 'customServerUrl',
  ONBOARDING_COMPLETED: 'hasCompletedOnboarding_v6',
  CALCULATIONS: '@apex_calculations',
  TRANSLATIONS: 'app_translations',
  RESOLVED_API_URL: '@apex_resolved_api_url',
} as const;

// ─── App Config ───────────────────────────────────────────────────────────────

export const APP_CONFIG = {
  CURRENCY: 'DA',
  CURRENCY_LOCALE: 'fr-DZ',
  DEFAULT_LANGUAGE: 'en' as const,
  SUPPORTED_LANGUAGES: ['en', 'ar'] as const,
  API_TIMEOUT_MS: 15_000,
  NETWORK_RETRY_COUNT: 2,
  NETWORK_RETRY_DELAY_MS: 1_000,
} as const;

// ─── Project Enums ────────────────────────────────────────────────────────────

export const PROJECT_STATUS = {
  ACTIVE: 'ACTIVE',
  ARCHIVED: 'ARCHIVED',
  COMPLETED: 'completed', // some API responses use lowercase
} as const;

export type ProjectStatusType = typeof PROJECT_STATUS[keyof typeof PROJECT_STATUS];

// ─── Budget Options ───────────────────────────────────────────────────────────

export const BUDGET_TYPE = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
} as const;

export type BudgetType = typeof BUDGET_TYPE[keyof typeof BUDGET_TYPE];

export const BUDGET_OPTIONS = [
  { id: BUDGET_TYPE.LOW, label: 'Low Budget', subLabel: 'Cost-effective materials', value: 1 },
  { id: BUDGET_TYPE.MEDIUM, label: 'Medium Budget', subLabel: 'Balanced cost and quality', value: 2 },
  { id: BUDGET_TYPE.HIGH, label: 'High Budget', subLabel: 'Premium materials', value: 3 },
] as const;
