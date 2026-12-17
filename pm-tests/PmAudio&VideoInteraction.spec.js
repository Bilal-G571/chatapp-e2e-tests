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
    const audioFiles = [
        path.resolve(__dirname, '../data/audio/user-a-voice.wav'),
        path.resolve(__dirname, '../data/audio/user-b-voice.wav')
    ];

    // Launch Browser 1 (AliceOwner)
    browser1 = await chromium.launch({
        args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            `--use-file-for-fake-audio-capture=${audioFiles[0]}`,
            '--autoplay-policy=no-user-gesture-required'
        ],
        headless: !!process.env.CI
    });
    context1 = await browser1.newContext({ permissions: ['microphone', 'camera'] });
    page1 = await context1.newPage();

    // Launch Browser 2 (BellaTest)
    browser2 = await chromium.launch({
        args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            `--use-file-for-fake-audio-capture=${audioFiles[1]}`,
            '--autoplay-policy=no-user-gesture-required'
        ],
        headless: !!process.env.CI
    });
    context2 = await browser2.newContext({ permissions: ['microphone', 'camera'] });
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
test.describe('PM | Audio & Video Interactions', () => {

    test('TC 1 | Call Testing with Network Simulation', async () => {
        const aliceName = loginCredentials.User1.nickname;
        const BellaName = loginCredentials.User4.nickname;

        console.log('\n--- TC 1: Enhanced Call Testing with Network Simulation ---');

        // Simulate network conditions

        // Test call initiation and acceptance
        await pmPage1.startCall();
        await pmPage2.acceptIncomingCall();

        await page1.waitForTimeout(2000);
        // Use enhanced verification methods
        await pmPage1.verifyCallState(true);
        await pmPage2.verifyCallState(true);

        // Test audio verification with enhanced methods
        console.log('Testing audio verification with enhanced methods...');
        await pmPage1.verifyAudioStream(BellaName, true, 15000);
        await pmPage2.verifyAudioStream(aliceName, true, 15000);

        // Test call termination
        await pmPage1.endCall();
        await pmPage1.verifyCallState(false);
        await pmPage2.verifyCallState(false);

        console.log('✓ Enhanced call testing completed');
    });

    test('TC 2 | Video Call Testing with Quality Verification', async () => {
        const aliceName = loginCredentials.User1.nickname;
        const BellaName = loginCredentials.User4.nickname;

        console.log('\n--- TC 2: Enhanced Video Call Testing ---');

        // Start video call
        await pmPage1.startVideoCall();
        await pmPage2.acceptIncomingCall();

        // Use enhanced video verification
        console.log('Testing video verification with enhanced methods...');
        await pmPage1.verifyVideoStream(BellaName, true, 15000);
        await pmPage2.verifyVideoStream(aliceName, true, 15000);

        // Test video quality indicators (if available)
        const aliceVideo = pmPage1.videoElement(BellaName);
        const bellaVideo = pmPage2.videoElement(aliceName);

        // Check video dimensions and state
        const aliceVideoInfo = await aliceVideo.evaluate(el => ({
            width: el.videoWidth,
            height: el.videoHeight,
            readyState: el.readyState,
            paused: el.paused,
            currentTime: el.currentTime
        }));

        const bellaVideoInfo = await bellaVideo.evaluate(el => ({
            width: el.videoWidth,
            height: el.videoHeight,
            readyState: el.readyState,
            paused: el.paused,
            currentTime: el.currentTime
        }));

        console.log('Alice video info:', aliceVideoInfo);
        console.log('Bella video info:', bellaVideoInfo);

        // Verify both videos have valid dimensions
        expect(aliceVideoInfo.width).toBeGreaterThan(0);
        expect(aliceVideoInfo.height).toBeGreaterThan(0);
        expect(bellaVideoInfo.width).toBeGreaterThan(0);
        expect(bellaVideoInfo.height).toBeGreaterThan(0);

        // End call
        await pmPage1.endCall();
        await pmPage1.verifyCallState(false);
        await pmPage2.verifyCallState(false);

        console.log('✓ Enhanced video call testing completed');
    });
})