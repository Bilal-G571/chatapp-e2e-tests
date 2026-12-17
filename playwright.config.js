// @ts-check
import { defineConfig, devices } from '@playwright/test';
import { env, ENV_NAME } from './config/env';

// ENV=dev (default) or ENV=prod. See config/env.js and .env.example.
const BASE_URL = env.baseURL;

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// import dotenv from 'dotenv';
// import path from 'path';
// dotenv.config({ path: path.resolve(__dirname, '.env') });

/**
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  timeout: 120000,
  testDir: './',
  /* Run tests in files in parallel */
  fullyParallel: false, // CRITICAL: Prevents beforeAll duplication for WebRTC stability
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests to prevent session conflicts between spec files. */
  workers: 1,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['allure-playwright', {
      resultsDir: 'allure-results',
      detail: true,
      environmentInfo: {
        baseURL: BASE_URL,
        environment: ENV_NAME,
        node: process.version,
        os: `${process.platform} ${process.arch}`,
        ci: process.env.CI ? 'GitHub Actions' : 'local',
        branch: process.env.GITHUB_REF_NAME || 'local',
        commit: process.env.GITHUB_SHA || 'local',
      },
    }]
  ],
  /* Shared settings for all the projects below. See https://playwright.dev/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('')`. */
    baseURL: BASE_URL,
    /* Maximum time each action such as `click()` can take. Defaults to 0 (no limit). */
    actionTimeout: 15000,
    /* Launch options to speed up execution on M1 */
    launchOptions: {
      args: ['--disable-dev-shm-usage', '--no-sandbox'],
      slowMo: Number(process.env.SLOWMO ?? 500),
    },

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    // Trace is VERY large - disable in CI, only screenshots + console logs
    trace: process.env.CI ? 'off' : 'on-first-retry',

    // Videos: OFF in CI (avoid large artifacts), keep on failure locally for debugging
    video: process.env.CI ? 'off' : 'retain-on-failure',

    // Screenshots are small and very useful - always keep on failure
    screenshot: 'only-on-failure',
  },

  /* Configure projects for major browsers */
  projects: [
    // Fast checks, no login needed: deploy health, translations, public pages, API guards.
    { name: 'smoke', testMatch: ['tests/smoke/**/*.spec.js', 'tests/api/**/*.spec.js'], use: { ...devices['Desktop Chrome'] } },
    // Regression for recent features, uses saved sessions (.auth/<env>/UserN.json from `npm run auth`).
    { name: 'regression', testMatch: ['tests/regression/**/*.spec.js'], use: { ...devices['Desktop Chrome'] } },
    // Original UI suite (logs in through the form, needs passwords in .env).
    { name: 'ui', testMatch: ['tests/*.spec.js'], use: { ...devices['Desktop Chrome'] } },
    // Original multi-user WebRTC suites.
    { name: 'e2e', testMatch: ['e2e/**/*.spec.js'], use: { ...devices['Desktop Chrome'] } },
    { name: 'pm', testMatch: ['pm-tests/**/*.spec.js'], use: { ...devices['Desktop Chrome'] } },
    // Daily PRODUCTION essentials: web (saved session) + Android (adb). See essentials/config.js.
    { name: 'essentials', testMatch: ['essentials/**/*.spec.js'], use: { ...devices['Desktop Chrome'] } },
  ],
});

