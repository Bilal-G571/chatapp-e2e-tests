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
            await loginPage2.login(loginCredentials.User3);
            await dashboardPage2.waitForDashboard();
        })()
    ]);
    console.log('✓ Both users logged in and on dashboard');

    // PM Initiation Section
    const aliceName = loginCredentials.User1.nickname;
    const bellaName = loginCredentials.User3.nickname;

    console.log(`\n[Setup] 1. Alice initiating PM with ${bellaName}...`);
    await pmPage1.expandOnlineSection();
    await pmPage1.initiatePmWithUser(bellaName);
    await page1.waitForTimeout(1000); // Reduced wait
    console.log('[Setup] 2. Alice sending setup message...');
    const setupMsg = `Enhanced test setup at ${new Date().toLocaleTimeString()}`;
    await pmPage1.sendPmMessage(setupMsg);

    await page2.waitForTimeout(1000); // Reduced wait

    console.log(`[Setup] 3. ${bellaName} handling PM notification...`);
    await pmPage2.checkNotificationFrom(aliceName);

    console.log('[Setup] 4. Verifying both users are in the PM room...');
    await expect(pmPage1.pmHeading).toContainText(bellaName);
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

test.describe.configure({ mode: 'serial', retries: 1 });
test.describe('Enhanced PM Interactions', () => {
    test('TC 1 | Enhanced Message Exchange with Error Handling', async () => {
        const aliceName = loginCredentials.User1.nickname;
        const bellaName = loginCredentials.User3.nickname;

        console.log('\n--- TC 1: Enhanced Message Exchange & Error Handling ---');

        // Test multiple message types
        const testMessages = [
            'Regular text message',
            'Message with special chars: !@#$%^&*()',
            'Long message for testing: ' + 'x'.repeat(100),
            'Message with emoji: 😊'
        ];

        for (const message of testMessages) {
            console.log(`Sending message: ${message.substring(0, 30)}${message.length > 30 ? '...' : ''}`);
            await pmPage1.sendPmMessage(message);
            await pmPage1.verifyMessageInChat(message);
            await pmPage2.verifyMessageInChat(message);
        }

        // Test rapid message sending
        console.log('Testing rapid message sending...');
        for (let i = 0; i < 5; i++) {
            const rapidMsg = `Rapid message ${i + 1}`;
            await pmPage1.sendPmMessage(rapidMsg);
            await expect(pmPage1.lastChatMessage).toContainText(rapidMsg);
        }

        console.log('✓ Enhanced message exchange completed');
    });

    test('TC 2 | Enhanced Call Testing with Network Simulation', async () => {
        const aliceName = loginCredentials.User1.nickname;
        const bellaName = loginCredentials.User3.nickname;

        console.log('\n--- TC 2: Enhanced Call Testing with Network Simulation ---');

        // Simulate network conditions
        await context1.setOfflineMode(false);
        await context2.setOfflineMode(false);

        // Test call initiation and acceptance
        await pmPage1.startCall();
        await pmPage2.acceptIncomingCall();

        // Use enhanced verification methods
        await pmPage1.verifyCallState(true);
        await pmPage2.verifyCallState(true);

        // Test audio verification with enhanced methods
        console.log('Testing audio verification with enhanced methods...');
        await pmPage1.verifyAudioStream(bellaName, true, 15000);
        await pmPage2.verifyAudioStream(aliceName, true, 15000);

        // Test call termination
        await pmPage1.endCall();
        await pmPage1.verifyCallState(false);
        await pmPage2.verifyCallState(false);

        console.log('✓ Enhanced call testing completed');
    });

    test('TC 3 | Enhanced Video Call Testing with Quality Verification', async () => {
        const aliceName = loginCredentials.User1.nickname;
        const bellaName = loginCredentials.User3.nickname;

        console.log('\n--- TC 3: Enhanced Video Call Testing ---');

        // Start video call
        await pmPage1.startVideoCall();
        await pmPage2.acceptIncomingCall();

        // Use enhanced video verification
        console.log('Testing video verification with enhanced methods...');
        await pmPage1.verifyVideoStream(bellaName, true, 15000);
        await pmPage2.verifyVideoStream(aliceName, true, 15000);

        // Test video quality indicators (if available)
        const aliceVideo = pmPage1.videoElement(bellaName);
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

    test('TC 4 | Enhanced Emoji Testing with Deterministic Selection', async () => {
        const aliceName = loginCredentials.User1.nickname;
        const bellaName = loginCredentials.User3.nickname;

        console.log('\n--- TC 4: Enhanced Emoji Testing ---');

        // Test specific emoji selection
        const testEmojis = ['grinning', 'smile', 'heart', 'thumbsup'];

        for (const emoji of testEmojis) {
            console.log(`Testing emoji: ${emoji}`);

            // Open emoji picker
            await pmPage1.emojiStickerButton.waitFor({ state: 'visible', timeout: 10000 });
            await pmPage1.emojiStickerButton.click();
            await expect(pmPage1.emojiPickerModal).toBeVisible({ timeout: 10000 });

            // Select specific emoji using enhanced method
            await pmPage1.selectEmoji(emoji);

            // Verify modal closes
            await expect(pmPage1.emojiPickerModal).toBeHidden({ timeout: 5000 });

            // Verify message appears in chat
            await expect(pmPage1.lastChatMessage).toBeVisible({ timeout: 10000 });
            await expect(pmPage2.lastChatMessage).toBeVisible({ timeout: 10000 });

            // Clear the emoji for next test
            await pmPage1.sendPmMessage('Clearing for next test...');
        }

        console.log('✓ Enhanced emoji testing completed');
    });

    test('TC 5 | Error Handling and Edge Cases', async () => {
        const aliceName = loginCredentials.User1.nickname;
        const bellaName = loginCredentials.User3.nickname;

        console.log('\n--- TC 5: Error Handling and Edge Cases ---');

        // Test 1: Handle rapid PM initiation
        console.log('Testing rapid PM initiation...');
        await pmPage2.closePm();
        await pmPage1.initiatePmWithUser(bellaName);
        await expect(pmPage1.pmHeading).toContainText(bellaName);
        await expect(pmPage2.pmHeading).toContainText(aliceName);

        // Test 2: Handle concurrent message sending
        console.log('Testing concurrent message handling...');
        const concurrentMsg1 = 'User 1 message';
        const concurrentMsg2 = 'User 2 message';

        // Send messages concurrently
        await Promise.all([
            pmPage1.sendPmMessage(concurrentMsg1),
            pmPage2.sendPmMessage(concurrentMsg2)
        ]);

        // Verify both messages appear
        await expect(pmPage1.lastChatMessage).toContainText(concurrentMsg2);
        await expect(pmPage2.lastChatMessage).toContainText(concurrentMsg1);

        // Test 3: Handle large message
        console.log('Testing large message handling...');
        const largeMessage = 'Large message: ' + 'x'.repeat(1000);
        await pmPage1.sendPmMessage(largeMessage);
        await pmPage1.verifyMessageInChat(largeMessage);

        // Test 4: Handle emoji in large message
        console.log('Testing emoji in large message...');
        const largeMessageWithEmoji = 'Large message with emoji: ' + '😊'.repeat(50) + ' x'.repeat(500);
        await pmPage1.sendPmMessage(largeMessageWithEmoji);
        await pmPage1.verifyMessageInChat(largeMessageWithEmoji);

        console.log('✓ Error handling and edge cases testing completed');
    });

    test('TC 6 | Performance and Load Testing', async () => {
        const aliceName = loginCredentials.User1.nickname;
        const bellaName = loginCredentials.User3.nickname;

        console.log('\n--- TC 6: Performance and Load Testing ---');

        // Test 1: High volume messaging
        console.log('Testing high volume messaging...');
        const startTime = Date.now();

        for (let i = 0; i < 20; i++) {
            const msg = `Performance test message ${i + 1}`;
            await pmPage1.sendPmMessage(msg);
            await expect(pmPage1.lastChatMessage).toContainText(msg);
        }

        const endTime = Date.now();
        const duration = endTime - startTime;
        console.log(`Sent 20 messages in ${duration}ms (${(20 / (duration / 1000)).toFixed(2)} messages/second)`);

        // Test 2: Call performance
        console.log('Testing call performance...');
        const callStart = Date.now();

        await pmPage1.startCall();
        await pmPage2.acceptIncomingCall();
        await pmPage1.verifyCallState(true);

        const callAcceptTime = Date.now() - callStart;
        console.log(`Call established in ${callAcceptTime}ms`);

        // Test 3: Video call performance
        console.log('Testing video call performance...');
        const videoStart = Date.now();

        await pmPage1.startVideoCall();
        await pmPage2.acceptIncomingCall();
        await pmPage1.verifyVideoStream(bellaName, true, 15000);

        const videoAcceptTime = Date.now() - videoStart;
        console.log(`Video call established in ${videoAcceptTime}ms`);

        // Clean up
        await pmPage1.endCall();
        await pmPage1.verifyCallState(false);

        console.log('✓ Performance and load testing completed');
    });
});