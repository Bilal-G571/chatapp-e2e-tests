// Deploy health: the selected environment serves a fresh, complete web build.
import { test, expect } from '@playwright/test';
import { env, ENV_NAME } from '../../config/env';

test.describe(`Deploy health [${ENV_NAME}]`, () => {
    test('SMK-01 | index.html loads and points to a main bundle that exists', async ({ request }) => {
        const res = await request.get(`${env.baseURL}/index.html?nocache=${Date.now()}`);
        expect(res.status()).toBe(200);
        const html = await res.text();
        const main = html.match(/static\/js\/main\.[a-f0-9]+\.chunk\.js/);
        expect(main, 'main chunk referenced in index.html').not.toBeNull();
        const chunk = await request.get(`${env.baseURL}/${main[0]}`);
        expect(chunk.status()).toBe(200);
        test.info().annotations.push({ type: 'build', description: `${main[0]} | last-modified ${res.headers()['last-modified']}` });
    });

    test('SMK-02 | asset manifest lists the room screen bundle and it loads', async ({ request }) => {
        const res = await request.get(`${env.baseURL}/asset-manifest.json?nocache=${Date.now()}`);
        expect(res.status()).toBe(200);
        const files = Object.values((await res.json()).files || {});
        const rooms = files.find((f) => /RoomsDetail\.[a-f0-9]+\.chunk\.js$/.test(f));
        expect(rooms, 'RoomsDetail chunk in manifest').toBeTruthy();
        expect((await request.get(`${env.baseURL}${rooms}`)).status()).toBe(200);
    });

    test('SMK-03 | root redirects a logged-out visitor to the login page', async ({ page }) => {
        await page.goto('/');
        await expect(page).toHaveURL(/\/login/);
        await expect(page.getByRole('textbox', { name: 'Nickname' })).toBeVisible();
        await expect(page.getByRole('textbox', { name: 'Password' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Log In' })).toBeVisible();
    });
});
