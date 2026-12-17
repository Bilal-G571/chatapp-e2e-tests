// Dashboard, Groups and room Games menu regression (single user, saved session).
import { test, expect } from '@playwright/test';
import { hasAuth, loggedInPage } from '../../utils/auth';
import { loginCredentials } from '../../data/loginCredentials';
import { roomData } from '../../data/roomData';
import { GroupsPage } from '../../pages/GroupsPage';

test.describe('Dashboard and games', () => {
    test.skip(!hasAuth('User1'), 'Run `npm run auth -- User1` first');

    let ctx, page;
    test.beforeEach(async ({ browser }) => {
        ({ context: ctx, page } = await loggedInPage(browser, 'User1'));
    });
    test.afterEach(async () => ctx?.close());

    test('DASH-01 | dashboard greets the user and shows the four live cards', async () => {
        await page.goto('/dashboard');
        await expect(page.getByText(`Welcome back, ${loginCredentials.User1.nickname}`)).toBeVisible({ timeout: 20000 });
        for (const card of [/LIVE NOW/i, /TRENDING/i, /GAMING & CHALLENGES/i, /ACTIVE USERS/i]) {
            await expect(page.getByText(card).first()).toBeVisible();
        }
    });

    test('DASH-02 | Groups and Categories lists System and General categories', async () => {
        await page.goto('/groups');
        await expect(page.getByRole('heading', { name: 'General' })).toBeVisible({ timeout: 20000 });
        await expect(page.getByRole('link', { name: 'Public' })).toBeVisible();
    });

    test('GAME-01 | room Games menu offers In-App Games and Live Games; Live Games opens', async () => {
        await page.goto('/groups');
        await page.getByRole('button', { name: 'Accept All' }).click({ timeout: 3000 }).catch(() => {});
        await new GroupsPage(page).joinRoom(roomData.defaultRoom.category, roomData.defaultRoom.name);
        await page.getByRole('button', { name: 'Games Menu' }).click();
        await expect(page.getByRole('button', { name: 'In-App Games' })).toBeVisible();
        await page.getByRole('button', { name: 'Live Games' }).click();
        await expect(page.getByText('ACTIVE BATTLES')).toBeVisible({ timeout: 15000 });
        await expect(page.getByText(/No active games at the moment|BROADCASTER|WATCH/i).first()).toBeVisible();
    });
});
