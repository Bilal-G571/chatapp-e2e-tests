import { test, expect, chromium } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { PmPage } from '../pages/PmPage';
import { loginCredentials } from '../data/loginCredentials';
import path from 'path';

test.setTimeout(120000);

let browser1, browser2;
let context1, context2;
let page1, page2;
let loginPage1, loginPage2;
let dashboardPage1, dashboardPage2;
let pmPage1, pmPage2;

test.beforeAll(async () => {
    // Launch Browser 1 (AliceOwner)
    browser1 = await chromium.launch({
        headless: !!process.env.CI
    });
    context1 = await browser1.newContext();
    page1 = await context1.newPage();

    // Launch Browser 2 (BellaTest)
    browser2 = await chromium.launch({
        headless: !!process.env.CI
    });
    context2 = await browser2.newContext();
    page2 = await context2.newPage();

    loginPage1 = new LoginPage(page1);
    loginPage2 = new LoginPage(page2);
    dashboardPage1 = new DashboardPage(page1);
    dashboardPage2 = new DashboardPage(page2);
    pmPage1 = new PmPage(page1);
    pmPage2 = new PmPage(page2);

    // Login Both
    await Promise.all([
        (async () => {
            await loginPage1.navigate();
            await loginPage1.acceptCookies().catch(() => { });
            await loginPage1.login(loginCredentials.User1);
            await dashboardPage1.waitForDashboard();
        })(),
        (async () => {
            await loginPage2.navigate();
            await loginPage2.acceptCookies().catch(() => { });
            await loginPage2.login(loginCredentials.User4);
            await dashboardPage2.waitForDashboard();
        })()
    ]);
    console.log('✓ Both users logged in and on dashboard');

    // PM Initiation Section
    const aliceName = loginCredentials.User1.nickname;
    const BellaName = loginCredentials.User4.nickname;

    console.log(`\n[Setup] 1. Alice initiating PM with ${BellaName}...`);
    await pmPage1.expandOnlineSection();
    await pmPage1.initiatePmWithUser(BellaName);
    await page1.waitForTimeout(1000); // Reduced wait
    console.log('[Setup] 2. Alice sending setup message...');
    const setupMsg = `Enhanced test setup at ${new Date().toLocaleTimeString()}`;
    await pmPage1.sendPmMessage(setupMsg);
    await pmPage2.expandOnlineSection();
    await pmPage2.initiatePmWithUser(aliceName);
    await page2.waitForTimeout(1000); // Reduced wait
    console.log('[Setup] 4. Verifying both users are in the PM room...');
    await expect(pmPage1.pmHeading).toContainText(BellaName);
    await expect(pmPage2.pmHeading).toContainText(aliceName);
    await pmPage2.verifyMessageInChat(setupMsg);

    console.log('✓ Enhanced PM Setup Complete');
});

test.afterAll(async () => {
    console.log('\nCleaning up browsers...');

    const cleanup = async (page, pmPage, dashboardPage) => {
        try {
            // 1. Close PM if open
            if (await pmPage.pmCloseButton.isVisible({ timeout: 3000 })) {
                await pmPage.closePm();
            }
            // 2. Ensure back on dashboard
            await dashboardPage.waitForDashboard({ timeout: 10000 });
            console.log('✓ On dashboard');

            // 3. Logout
            await page.locator('button#page-header-user-dropdown').click({ timeout: 5000 });
            await page.getByRole('link', { name: 'Logout' }).click();
            await page.waitForURL('**/login', { timeout: 10000 });
            console.log('✓ Logged out');
        } catch (e) {
            console.log('Cleanup step failed, proceeding to close browser');
        }
    };

    await Promise.allSettled([
        cleanup(page1, pmPage1, dashboardPage1),
        cleanup(page2, pmPage2, dashboardPage2)
    ]);

    await browser1.close().catch(() => { });
    await browser2.close().catch(() => { });
});

test.describe.configure({ mode: 'serial', retries: 0 });
test.describe('Enhanced PM Interactions', () => {
    test('TC 1 | Verify Messages can be exchanged between users', async () => {
        const aliceName = loginCredentials.User1.nickname;
        const bellaName = loginCredentials.User3.nickname;

        console.log('\n--- TC 1: Enhanced Message Exchange & Error Handling ---');

        // Test multiple message types
        const testMessages = [
            'Regular text message',
            'Message with special chars: !@#$%^*()',
            'Long message for testing: ' + 'x'.repeat(100),
            'Message with emoji: 😊'
        ];

        for (const message of testMessages) {
            console.log(`Sending message: ${message.substring(0, 30)}${message.length > 30 ? '...' : ''}`);
            await pmPage1.sendPmMessage(message);
            await pmPage1.verifyMessageInChat(message);
            await pmPage2.verifyMessageInChat(message);
        }

        for (const message of testMessages) {
            console.log(`Sending message: ${message.substring(0, 30)}${message.length > 30 ? '...' : ''}`);
            await pmPage2.sendPmMessage(message);
            await pmPage1.verifyMessageInChat(message);
            await pmPage2.verifyMessageInChat(message);
        }

    });



})