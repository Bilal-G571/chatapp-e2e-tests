// Helpers to use saved sessions (.auth/<env>/<User>.json) in specs and for API calls.
import fs from 'fs';
import { request } from '@playwright/test';
import { env, authFile, hasAuth } from '../config/env';

export { hasAuth };

/** New browser context + page logged in as userKey (from saved storage state). */
export async function loggedInPage(browser, userKey) {
    const context = await browser.newContext({ storageState: authFile(userKey), viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    return { context, page };
}

/** Bearer token the web app keeps in localStorage ("app_session"), read from the saved session. */
export function tokenFor(userKey) {
    const state = JSON.parse(fs.readFileSync(authFile(userKey), 'utf8'));
    for (const origin of state.origins || []) {
        const item = (origin.localStorage || []).find((x) => x.name === 'app_session');
        if (item) return item.value;
    }
    throw new Error(`No app_session token in saved session for ${userKey}`);
}

/** API request context for the backend. Pass userKey for an authenticated client, or nothing for anonymous. */
export async function api(userKey) {
    const headers = { Accept: 'application/json' };
    if (userKey) headers.Authorization = `Bearer ${tokenFor(userKey)}`;
    return request.newContext({ baseURL: env.apiURL, extraHTTPHeaders: headers });
}
