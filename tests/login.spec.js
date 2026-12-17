import { test, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { loginCredentials } from '../data/loginCredentials';

test.describe('Login functionality', () => {
    let loginPage;

    test.beforeEach(async ({ page }) => {
        loginPage = new LoginPage(page);
        await loginPage.navigate();
    });

    test.afterEach(async ({ page }) => {
        // Logout if we are on the dashboard to clean up for the next test
        if (!page.isClosed() && page.url().includes('dashboard')) {
            await loginPage.navbar.logout();
        }
    });

    test('TC 1 | should login successfully with valid credentials', async ({ page }) => {
        await loginPage.acceptCookies();
        await loginPage.login(loginCredentials.User1);

        await page.waitForURL('**/dashboard');
        await expect(page).toHaveURL(/.*dashboard/);
    });

    test('TC 2 | should login, logout and use remembered nickname', async ({ page }) => {
        await loginPage.acceptCookies();

        // 1. Initial Login with "Remember Nickname"
        await loginPage.login(loginCredentials.User2, { remember: true });
        await page.waitForURL('**/dashboard');

        // 2. Logout via Navbar
        await loginPage.navbar.logout();

        // 3. Login using saved nickname dropdown
        await loginPage.selectSavedNickname(loginCredentials.User2.nickname);

        // 4. Verify successful login
        await page.waitForURL('**/dashboard');
        await expect(page).toHaveURL(/.*dashboard/);
    });

    test('TC 3 | should login as invisible', async ({ page }) => {
        await loginPage.acceptCookies();

        // Login using the standard login method with invisible option
        await loginPage.login(loginCredentials.User2, { invisible: true });

        // Assert navigation to dashboard
        await page.waitForURL('**/dashboard');
        await expect(page).toHaveURL(/.*dashboard/);

        // Verify status is invisible (checking the background color provided)
        await expect(loginPage.userStatus).toHaveCSS('background-color', LoginPage.STATUS_COLORS.invisible);
    });

    test('TC 4 | should login automatically on new tab', async ({ context, page }) => {
        await loginPage.acceptCookies();

        // 1. Login with 'Login Automatically' checked
        await loginPage.login(loginCredentials.User1, { autoLogin: true });
        await page.waitForURL('**/dashboard');
        await page.waitForTimeout(500);

        // 2. Close the current tab
        await page.close();

        // 3. Open a new tab in the same context to verify persistent session
        const newPage = await context.newPage();
        const loginPageNew = new LoginPage(newPage);

        // 4. Navigate to home
        await loginPageNew.navigate();
        await newPage.waitForTimeout(500);

        // 5. Verify automatically logged in by checking URL and sidebar name
        await newPage.waitForURL('**/dashboard');
        await expect(newPage).toHaveURL(/.*dashboard/);
        await expect(loginPageNew.sidebarHeading(loginCredentials.User1.nickname)).toBeVisible();
    });
});