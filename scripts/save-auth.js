// Save a logged-in session for one test user, so regression specs can run without typing passwords.
// Usage:  npm run auth -- User1          (ENV from .env, default dev)
//         ENV=prod npm run auth -- User2
// A real browser opens on the login page. Log in yourself; the session is saved as soon as the
// dashboard loads, to .auth/<env>/<User>.json (gitignored).
import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { env, ENV_NAME, authFile } from '../config/env.js';

const userKey = process.argv[2] || 'User1';
const out = authFile(userKey);
fs.mkdirSync(path.dirname(out), { recursive: true });

const browser = await chromium.launch({ headless: false });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
await page.goto(env.baseURL + '/login');
console.log(`[${ENV_NAME}] Log in as ${userKey} in the opened window. Waiting up to 15 minutes...`);
await page.waitForURL('**/dashboard**', { timeout: 15 * 60 * 1000 });
await page.waitForTimeout(3000);
await context.storageState({ path: out });
console.log(`Saved session to ${out}`);
await browser.close();
