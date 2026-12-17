import { test, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { loginCredentials } from '../data/loginCredentials';

test.describe('Dashboard Navigation', () => {
    let loginPage;
    let dashboardPage;

    test.beforeEach(async ({ page }) => {
        loginPage = new LoginPage(page);
        dashboardPage = new DashboardPage(page);
        await loginPage.navigate();
        await loginPage.acceptCookies();
        await loginPage.login(loginCredentials.User1);
        await page.waitForURL('**/dashboard');
    });

    test('TC 6 | should navigate to Groups & Category from dashboard', async ({ page }) => {
        await dashboardPage.goToGroups();
        await expect(page).toHaveURL(/.*groups/);
    });
});
