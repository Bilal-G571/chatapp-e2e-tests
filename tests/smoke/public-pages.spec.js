// Public (logged-out) pages: login form options, cookie consent, register and legal links.
import { test, expect } from '@playwright/test';

test.describe('Public pages', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/login');
    });

    test('PUB-01 | cookie consent offers Reject All and Accept All and closes on accept', async ({ page }) => {
        await expect(page.getByRole('button', { name: 'Reject All' })).toBeVisible();
        const accept = page.getByRole('button', { name: 'Accept All' });
        await expect(accept).toBeVisible();
        await accept.click();
        await expect(accept).toBeHidden();
    });

    test('PUB-02 | login form shows remember, invisible and automatic login options', async ({ page }) => {
        await expect(page.getByText('Remember Nickname')).toBeVisible();
        await expect(page.getByText('Login Invisible')).toBeVisible();
        await expect(page.getByText('Login Automatically')).toBeVisible();
    });

    test('PUB-03 | Log In with empty fields does not reach the dashboard', async ({ page }) => {
        await page.getByRole('button', { name: 'Accept All' }).click().catch(() => {});
        await page.getByRole('button', { name: 'Log In' }).click();
        await page.waitForTimeout(1500);
        await expect(page).not.toHaveURL(/dashboard/);
    });

    test('PUB-04 | Register, Terms and Privacy links are present', async ({ page }) => {
        await expect(page.getByRole('link', { name: 'Register' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Terms and Conditions' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Privacy Policy' })).toBeVisible();
    });

    test('PUB-05 | Register opens the registration form', async ({ page }) => {
        await page.getByRole('button', { name: 'Accept All' }).click().catch(() => {});
        await page.getByRole('link', { name: 'Register' }).click();
        await expect(page).toHaveURL(/regist/i);
        await expect(page.getByRole('textbox').first()).toBeVisible();
    });
});
