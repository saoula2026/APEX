// babel-preset-expo inlines `process.env.EXPO_PUBLIC_*` at TRANSFORM time
// (it does this under Jest too, since NODE_ENV=test counts as "not dev").
// The value must therefore be set before any test module is transformed:
// Jest loads this config in the main process, and workers inherit its env
// (jest-worker forks with `env: {...process.env}`).
// Keep in sync with ENV_URL in src/__tests__/network.test.ts.
process.env.EXPO_PUBLIC_API_URL = 'http://10.0.2.2:5000/api';

/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  testMatch: ['**/__tests__/**/*.test.ts', '**/*.test.ts'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
  moduleNameMapper: {
    '^~/(.*)$': '<rootDir>/src/$1',
  },
};
