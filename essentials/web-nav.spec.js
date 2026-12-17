// ES-01..ES-03 on the PRODUCTION web app with a saved session (no passwords typed).
// Run: npm run test:essentials:web      (session: ENV=prod npm run auth -- User1, once)
import { test, expect } from '@playwright/test';
import { authFile, hasAuth, env } from '../config/env.js';
import { ess } from './config.js';

test.describe.configure({ mode: 'serial', retries: 0 });
test.use({ storageState: hasAuth(ess.webUser) ? authFile(ess.webUser) : undefined, viewport: { width: 1440, height: 900 } });
test.beforeEach(() => test.skip(!hasAuth(ess.webUser), `No saved prod session: ENV=prod npm run auth -- ${ess.webUser}`));

const menu = (page) => page.locator('.react-contexify.header-click-menu');
const errorsOn = (page) => {
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('response', (r) => { if (r.status() >= 500 && /chatapp\.example\.com/.test(r.url())) errs.push(`${r.status()} ${r.url()}`); });
    return errs;
};

test('ES-01 Web: dashboard loads with user, contacts and rooms', async ({ page }) => {
    const errs = errorsOn(page);
    await page.goto(env.baseURL + '/dashboard');
    await expect(page).toHaveURL(/dashboard/);
    await expect(page.locator('#page-header-user-dropdown')).toBeVisible({ timeout: 30000 });
    for (const t of ['Recent PMs', 'Favorites Contacts', 'Groups & Categories']) await expect(page.locator('#sidebar-menu, .vertical-menu').getByText(t).first()).toBeVisible();
    await expect(page.locator('#sidebar-menu, .vertical-menu').getByText(/^Online \(\d+\)/).first()).toBeVisible();
    await expect(page.getByText(/users online/i).first()).toBeVisible();
    await page.screenshot({ path: 'test-results/essentials-web/ES01_dashboard.png' });
    expect(errs, 'no page errors or 5xx').toEqual([]);
});

test('ES-02 Web: side menu pages and top menus open', async ({ page }) => {
    const errs = errorsOn(page);
    const pages = [
        ['Find nearby users', /nearby-users/],
        ['Groups & Categories', /groups/],
        ['Voicemails', /manage-voice-mail/],
        ['Video Messages', /manage-video-message/],
        ['Notebook', /notebook/],
    ];
    const results = [];
    for (const [label, url] of pages) {
        await page.goto(env.baseURL + '/dashboard');
        await page.locator('#sidebar-menu a, .vertical-menu a', { hasText: label }).first().click();
        await expect(page, label).toHaveURL(url, { timeout: 20000 });
        await page.waitForLoadState('networkidle').catch(() => {});
        const body = (await page.locator('.page-content, main, #layout-wrapper').first().innerText()).trim();
        expect(body.length, `${label} has content`).toBeGreaterThan(20);
        await page.screenshot({ path: `test-results/essentials-web/ES02_${label.replace(/\W+/g, '_')}.png` });
        await page.goBack();
        results.push(`${label}: opened, back OK`);
    }
    // collapsible sections
    await page.goto(env.baseURL + '/dashboard');
    for (const s of ['Recent PMs', 'Favorites Contacts', 'Online', 'Offline']) {
        await page.locator('#sidebar-menu a', { hasText: new RegExp('^\\s*' + s) }).first().click();
        results.push(`${s}: expanded`);
    }
    // top menus (context menus); content depends on the page
    for (const m of ['File', 'Actions', 'Help']) {
        await page.locator('a', { hasText: new RegExp(`^${m}$`) }).first().click();
        await expect(menu(page), `${m} menu`).toBeVisible({ timeout: 5000 });
        const items = await menu(page).locator('.react-contexify__item').allInnerTexts();
        expect(items.length, `${m} menu items`).toBeGreaterThan(0);
        results.push(`${m} menu: ${items.map((t) => t.split('\n')[0]).join(', ')}`);
        await page.keyboard.press('Escape');
        await page.mouse.click(700, 600);
    }
    test.info().attach('web-menu.txt', { body: results.join('\n'), contentType: 'text/plain' });
    expect(errs).toEqual([]);
});

test('ES-03 Web: Active Rooms, My Chats, notifications, profile load', async ({ page }) => {
    const errs = errorsOn(page);
    await page.goto(env.baseURL + '/dashboard');
    await page.getByText('Active Rooms', { exact: true }).first().click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'test-results/essentials-web/ES03_active_rooms.png' });
    await page.keyboard.press('Escape');
    await page.getByText('My Chats', { exact: true }).first().click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'test-results/essentials-web/ES03_my_chats.png' });
    await page.keyboard.press('Escape');
    await page.locator('button.noti-icon').click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'test-results/essentials-web/ES03_notifications.png' });
    await page.keyboard.press('Escape');
    await page.locator('#page-header-user-dropdown').click();
    await expect(page.locator('.dropdown-menu.show')).toBeVisible();
    await page.screenshot({ path: 'test-results/essentials-web/ES03_profile_menu.png' });
    expect(errs).toEqual([]);
});
