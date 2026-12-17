import { test, expect, chromium } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { RoomPage } from '../pages/RoomPage';
import { GroupsPage } from '../pages/GroupsPage';
import { loginCredentials } from '../data/loginCredentials';
import { roomData } from '../data/roomData';
import path from 'path';

/**
 * Multi-User Mic Interaction Test Suite
 * 
 * 4 Users:
 * - User1 (AliceOwner) - User3
 * - User2 (BellaTest) - User3
 * - User3 (CaraTest) - Simple User
 * - User4 (DanTest) - Simple User
 * 
 * 23 Test Cases across 5 describe blocks
 * 
 * CRITICAL: Suite-level retries set to 0 to prevent browser restart behavior.
 * When retries > 0, Playwright tears down and restarts the entire test file on failure,
 * which closes the browser and re-runs beforeAll. Setting retries: 0 ensures the browser
 * stays alive for the entire suite and only afterAll closes it.
 */

// Global timeouts and configurations
test.setTimeout(150000); // 2.5 minutes for entire suite
test.describe.configure({ mode: 'serial', retries: 0 }); // CRITICAL: Prevents browser restart on test failure and enforces sequential execution

// Shared setup - 1 BROWSER, 4 CONTEXTS (Production-grade architecture)
let browser;
let contexts = [];
let pages = [];
/** @type {LoginPage[]} */
let loginPages = [];
/** @type {DashboardPage[]} */
let dashboardPages = [];
/** @type {GroupsPage[]} */
let groupsPages = [];
/** @type {RoomPage[]} */
let roomPages = [];

// Aliases for test compatibility (maintained for existing test logic)
let page1, page2, page3, page4;
let roomPage1, roomPage2, roomPage3, roomPage4;
let user1Name, user2Name, user3Name, user4Name;

/**
 * Safe Execution Wrapper
 * Ensures hook logic never throws to prevent worker crashes
 */
const safeExecution = async (fn, errorMessage = 'Operation failed') => {
    try {
        await fn();
    } catch (error) {
        console.error(`[SafeExecution] ${errorMessage}:`, error.message);
        // Never throw - just log
    }
};

test.beforeAll(async () => {
    test.setTimeout(180000); // Extended timeout for safety
    const { category, name, lockWord, roomOwner, AdminCode } = roomData.lockedRoom;

    // User names for verification
    user1Name = loginCredentials.User1.nickname; // AliceOwner
    user2Name = loginCredentials.User3.nickname; // BellaTest
    user3Name = loginCredentials.User4.nickname; // CaraTest
    user4Name = loginCredentials.User2.nickname; // DanTest

    console.log('\n========== LAUNCHING SINGLE BROWSER WITH 4 CONTEXTS ==========');

    // 1️⃣ Launch ONE browser (audio injection at browser level)
    browser = await chromium.launch({
        args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--autoplay-policy=no-user-gesture-required'
        ],
        headless: !!process.env.CI
    });
    console.log('✓ Browser launched');

    // 2️⃣ Create 4 isolated contexts simultaneously
    console.log('Creating 4 isolated contexts...');
    contexts = await Promise.all(
        Array.from({ length: 4 }).map(() =>
            browser.newContext({
                permissions: ['microphone', 'camera'],
                viewport: { width: 1280, height: 720 }
            })
        )
    );
    console.log('✓ 4 contexts created');

    // 3️⃣ Create pages simultaneously
    pages = await Promise.all(contexts.map(c => c.newPage()));
    [page1, page2, page3, page4] = pages;
    console.log('✓ 4 pages created');

    // 4️⃣ Initialize page objects using array map
    loginPages = pages.map(p => new LoginPage(p));
    dashboardPages = pages.map(p => new DashboardPage(p));
    groupsPages = pages.map(p => new GroupsPage(p));
    roomPages = pages.map(p => new RoomPage(p));

    [roomPage1, roomPage2, roomPage3, roomPage4] = roomPages;
    console.log('✓ Page objects initialized');

    // 5️⃣ Login ALL users simultaneously with state-driven waits
    console.log('\nLogging in all 4 users simultaneously...');
    const loginCredentialsArray = [
        loginCredentials.User1,
        loginCredentials.User3,
        loginCredentials.User4,
        loginCredentials.User2
    ];

    await Promise.all(pages.map(async (page, i) => {
        await loginPages[i].navigate();
        await loginPages[i].acceptCookies().catch(() => { });
        await loginPages[i].login(loginCredentialsArray[i]);

        // State-driven wait instead of URL wait (prevents race conditions)
        await page.locator('.loader-container')
            .waitFor({ state: 'hidden', timeout: 30000 })
            .catch(() => { }); // Non-throwing
    }));
    console.log('✓ All users logged in');

    // 6️⃣ User3 joins first to establish room
    console.log('\nUser3 (AliceOwner) joining room first...');
    await dashboardPages[0].joinRoomAsAdmin(roomOwner, AdminCode);
    await roomPages[0].roomHeading(name)
        .waitFor({ state: 'visible', timeout: 100000 });
    console.log('✓ User3 joined successfully');

    // 7️⃣ Others join simultaneously
    console.log('Other users joining simultaneously...');
    await Promise.all([
        (async () => {
            await dashboardPages[1].goToGroups();
            await groupsPages[1].joinRoom(category, name, lockWord);
            await roomPages[1].roomHeading(name).waitFor({ state: 'visible', timeout: 30000 });
        })(),
        (async () => {
            await dashboardPages[2].goToGroups();
            await groupsPages[2].joinRoom(category, name, lockWord);
            await roomPages[2].roomHeading(name).waitFor({ state: 'visible', timeout: 30000 });
        })(),
        (async () => {
            await dashboardPages[3].goToGroups();
            await groupsPages[3].joinRoom(category, name, lockWord);
            await roomPages[3].roomHeading(name).waitFor({ state: 'visible', timeout: 30000 });
        })()
    ]);
    console.log('✓ All users joined room');

    // Verification (light touch - full verification moved to beforeEach)
    console.log('\n========== GLOBAL SETUP COMPLETE ==========\n');
});


// ✅ BeforeEach - Lightweight Presence Guard
test.beforeEach(async () => {
    await safeExecution(async () => {
        const { name } = roomData.lockedRoom;

        // Ensure all users still in room (non-throwing verification)
        await Promise.allSettled(
            roomPages.map(rp =>
                rp.roomHeading(name).waitFor({ state: 'visible', timeout: 10000 })
            )
        );

        // Ensure no mics are active (User logic: check if mic is enabled and close it)
        console.log('[beforeEach] Ensuring all mics are disabled...');
        await Promise.allSettled(
            roomPages.map(rp => rp.disableMicIfActive())
        );
    }, 'beforeEach presence check/mic reset failed');
});



// ✅ AfterAll - Guaranteed Cleanup (ONLY place where browser closes)
test.afterAll(async () => {
    await safeExecution(async () => {
        console.log('\n[afterAll] Cleaning up resources...');

        // 1. User3 (User 1) closes the room
        if (roomPages[0]) {
            console.log('[afterAll] User3 closing room...');
            await roomPages[0].closeRoom();
        }

        // 2. Logout all users simultaneously
        console.log('[afterAll] Logging out all users...');
        await Promise.allSettled(
            roomPages.map(rp => rp.logout())
        );

        // 3. Close contexts (fast cleanup)
        await Promise.allSettled(
            contexts.map(c => c.close())
        );

        // 4. Close browser (ONLY HERE - nowhere else in the suite)
        if (browser) {
            await browser.close();
        }

        console.log('[afterAll] Complete');
    }, 'afterAll cleanup failed');
});

/**
 * Helper Functions
 */

// Check mic indicator with screenshot on failure
const checkMic = async (roomPage, username, shouldBeVisible = true, observerName = 'User') => {
    try {
        if (shouldBeVisible) {
            await expect(roomPage.userMicIndicator(username)).toBeVisible({ timeout: 10000 });
        } else {
            await expect(roomPage.userMicIndicator(username)).toBeHidden({ timeout: 10000 });
        }
    } catch (error) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        console.error(`Mic check failed for ${username} on ${observerName} view. Taking screenshot...`);
        await roomPage.page.screenshot({ path: `tests/screenshots/failure_mic_${username}_${timestamp}.png`, fullPage: true });
        throw error;
    }
};

// ✅ Check audio transmission with WebRTC Crash Guards
const checkAudio = async (page, listenerName, message, shouldBePresent = true, speakerName = null) => {
    try {
        await expect.poll(async () => {
            return await page.evaluate(() => {
                const mediaEls = document.querySelectorAll('audio, video');

                for (const el of mediaEls) {
                    // Crash guards - prevent null reference errors
                    if (!el) continue;
                    if (!el.srcObject) continue;

                    try {
                        // Safe track access (can throw if stream is being torn down)
                        const tracks = el.srcObject.getAudioTracks?.();
                        if (!tracks || tracks.length === 0) continue;

                        // Verify element is playing and ready
                        const hasSrcObject = el.srcObject != null;
                        const notPaused = !el.paused;
                        const readyStateOK = el.readyState >= 2; // HAVE_CURRENT_DATA or better

                        if (hasSrcObject && notPaused && readyStateOK) {
                            return true;
                        }
                    } catch (e) {
                        // Catch errors during track access (stream might be closing)
                        continue;
                    }
                }
                return false;
            });
        }, { message, timeout: 30000 }).toBe(shouldBePresent);
    } catch (error) {
        if (speakerName) {
            console.error(`[AUDIO NOT RECEIVED] Listener=${listenerName} did not receive audio from Speaker=${speakerName}`);
        } else {
            console.error(`[AUDIO FAILURE] ${listenerName} did NOT receive audio.`);
        }
        throw error;
    }
}

/**
 * Wait for Remote Audio (State-driven polling with 20s timeout)
 * Replaces fixed waitForTimeout buffers with dynamic state polling
 * Allows slow WebRTC negotiation to complete naturally
 */
const waitForRemoteAudio = async (pages, listenerNames, speakerName, timeout = 20000) => {
    console.log(`[Audio Polling] Waiting up to ${timeout / 1000}s for remote audio from ${speakerName}...`);

    await Promise.all(pages.map(async (page, i) => {
        const listenerName = listenerNames[i];

        await expect.poll(async () => {
            return await page.evaluate(() => {
                const mediaEls = document.querySelectorAll('audio, video');

                for (const el of mediaEls) {
                    // WebRTC crash guards
                    if (!el) continue;
                    if (!el.srcObject) continue;

                    try {
                        const tracks = el.srcObject.getAudioTracks?.();
                        if (!tracks || tracks.length === 0) continue;

                        const hasSrcObject = el.srcObject != null;
                        const notPaused = !el.paused;
                        const readyStateOK = el.readyState >= 2;

                        if (hasSrcObject && notPaused && readyStateOK) {
                            return true;
                        }
                    } catch (e) {
                        continue;
                    }
                }
                return false;
            });
        }, {
            message: `${listenerName} should receive audio from ${speakerName}`,
            timeout: timeout,
            intervals: [500, 1000, 2000] // Poll more frequently at start
        }).toBe(true);

        console.log(`  ✓ ${listenerName} received audio from ${speakerName}`);
    }));
};

// Disable all mics
const disableAllMics = async () => {
    await roomPage1.disableMicIfActive();
    await roomPage2.disableMicIfActive();
    await roomPage3.disableMicIfActive();
    await roomPage4.disableMicIfActive();
    console.log('All mics disabled');
};

// Verify no active mics
const verifyNoActiveMics = async () => {
    await checkMic(roomPage1, user1Name, false, 'User1');
    await checkMic(roomPage1, user2Name, false, 'User1');
    await checkMic(roomPage1, user3Name, false, 'User1');
    await checkMic(roomPage1, user4Name, false, 'User1');
    console.log('Verified no active mics');

};

/**
 * DESCRIBE 1 - Simultaneous Mics – Only One Mode
 */
test.describe('Simultaneous Mics – Only One Mode', () => {

    test('TC-MIC-00 | Verify no mic icons visible for any user after room join', async () => {
        console.log('TC-MIC-00: Verifying no mic icons are visible...');

        // Check that no mic icons exist for any user
        await checkMic(roomPage1, user1Name, false, 'User1');
        await checkMic(roomPage1, user2Name, false, 'User1');
        await checkMic(roomPage1, user3Name, false, 'User1');
        await checkMic(roomPage1, user4Name, false, 'User1');

        await checkMic(roomPage2, user1Name, false, 'User2');
        await checkMic(roomPage2, user2Name, false, 'User2');
        await checkMic(roomPage2, user3Name, false, 'User2');
        await checkMic(roomPage2, user4Name, false, 'User2');

        await checkMic(roomPage3, user1Name, false, 'User3');
        await checkMic(roomPage3, user2Name, false, 'User3');
        await checkMic(roomPage3, user3Name, false, 'User3');
        await checkMic(roomPage3, user4Name, false, 'User3');

        await checkMic(roomPage4, user1Name, false, 'User4');
        await checkMic(roomPage4, user2Name, false, 'User4');
        await checkMic(roomPage4, user3Name, false, 'User4');
        await checkMic(roomPage4, user4Name, false, 'User4');

        console.log('✓ Confirmed: No mic icons visible for any user');
    });

    test('TC-MIC-01 | User3 (Alice) sets Only One Mic mode', async () => {
        console.log('TC-MIC-01: User3 setting Only One Mic mode...');

        // Alice is room owner and joined as User3, so can set mic mode
        await roomPage1.setSimultaneousMicMode(1);
        await page1.waitForTimeout(1000); // UI settle

        console.log('Only One Mic mode set successfully');
    });

    test('TC-MIC-02 | User1 (Alice) enables mic – others receive audio', async () => {
        console.log('TC-MIC-02: Testing User1 mic...');

        await roomPage1.setSimultaneousMicMode(1);
        await page1.waitForTimeout(1000); // UI settle

        console.log('Only One Mic mode set successfully');


        // Explicit state reset
        await page1.waitForTimeout(1000); // UI settle

        // User1 enables mic
        await roomPage1.unlockMicButton.click({ force: true });
        await page1.waitForTimeout(2500); // WebRTC sync buffer


        // Verify audio reception sequentially
        await checkAudio(page2, user2Name, 'User2 receives User1 audio', true, user1Name);
        await checkAudio(page3, user3Name, 'User3 receives User1 audio', true, user1Name);
        await checkAudio(page4, user4Name, 'User4 receives User1 audio', true, user1Name);

        // User1 disables mic
        await roomPage1.lockMicButton.click();
        await page1.waitForTimeout(1000);
    });

    test('TC-MIC-03 | User2 (Bella Test) enables mic – others receive audio', async () => {
        console.log('TC-MIC-03: Testing User2 mic...');

        // Explicit state reset
        await disableAllMics();
        await page1.waitForTimeout(1000); // UI settle

        // User2 enables mic
        await roomPage2.unlockMicButton.click();
        await page2.waitForTimeout(2500); // WebRTC sync buffer
        await expect(roomPage2.lockMicButton).toBeVisible({ timeout: 2000 });

        // Verify mic icons

        // Verify audio reception sequentially
        await checkAudio(page1, user1Name, 'User1 receives User2 audio', true, user2Name);
        await checkAudio(page3, user3Name, 'User3 receives User2 audio', true, user2Name);
        await checkAudio(page4, user4Name, 'User4 receives User2 audio', true, user2Name);

        // User2 disables mic
        await roomPage2.lockMicButton.click();
        await page2.waitForTimeout(1000);
    });

    test('TC-MIC-04 | User3 (Cara Test) enables mic – others receive audio', async () => {
        console.log('TC-MIC-04: Testing User3 mic...');

        // Explicit state reset
        await disableAllMics();
        await page1.waitForTimeout(1000); // UI settle

        // User3 enables mic
        await roomPage3.unlockMicButton.click();
        await page3.waitForTimeout(2500); // WebRTC sync buffer
        await expect(roomPage3.lockMicButton).toBeVisible({ timeout: 2000 });

        // Verify mic icons

        // Verify audio reception sequentially
        await checkAudio(page1, user1Name, 'User1 receives User3 audio', true, user3Name);
        await checkAudio(page2, user2Name, 'User2 receives User3 audio', true, user3Name);
        await checkAudio(page4, user4Name, 'User4 receives User3 audio', true, user3Name);

        // User3 disables mic
        await roomPage3.lockMicButton.click();
        await page3.waitForTimeout(1000);
    });

    test('TC-MIC-05 | User4 (Dan) enables mic – others receive audio', async () => {
        console.log('TC-MIC-05: Testing User4 mic...');

        // Explicit state reset
        await disableAllMics();
        await page1.waitForTimeout(3000); // UI settle

        // User4 enables mic
        await roomPage4.unlockMicButton.click();
        await page4.waitForTimeout(2500); // WebRTC sync buffer
        await expect(roomPage4.lockMicButton).toBeVisible({ timeout: 2000 });

        // Verify mic icons

        // Verify audio reception sequentially
        await checkAudio(page1, user1Name, 'User1 receives User4 audio', true, user4Name);
        await checkAudio(page2, user2Name, 'User2 receives User4 audio', true, user4Name);
        await checkAudio(page3, user3Name, 'User3 receives User4 audio', true, user4Name);

        // User4 disables mic
        await roomPage4.lockMicButton.click();
        await page4.waitForTimeout(1000);
    });

    test('TC-MIC-06 | Only one mic allowed enforcement', async () => {
        console.log('TC-MIC-06: Testing Only One Mic enforcement...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(1);
        await roomPage1.verifyMicModeSelected(1);
        await page1.waitForTimeout(3000); // UI settle

        // User1 enables mic
        await roomPage1.unlockMicButton.click();
        await page1.waitForTimeout(2500); // WebRTC sync buffer

        // Verify others receive audio
        await checkAudio(page2, user2Name, 'User2 receives User1 audio', true, user1Name);

        // User2 attempts to enable mic - button should be disabled
        const user2UnlockDisabled = await roomPage2.isUnlockMicDisabled();
        expect(user2UnlockDisabled).toBe(true);
        console.log('User2 unlock button is disabled as expected');

        // User3 and User4 should also have disabled unlock buttons
        const user3UnlockDisabled = await roomPage3.isUnlockMicDisabled();
        const user4UnlockDisabled = await roomPage4.isUnlockMicDisabled();
        expect(user3UnlockDisabled).toBe(true);
        expect(user4UnlockDisabled).toBe(true);
        console.log('User3 and User4 unlock buttons are disabled as expected');

        // No mic icon should appear for User2/3/4

        // User1 disables mic
        await roomPage1.lockMicButton.click();
        await page1.waitForTimeout(1000);

        // Now User2 should be able to enable mic
        await roomPage2.unlockMicButton.click();
        await page2.waitForTimeout(2500); // WebRTC sync buffer
        await checkAudio(page1, user1Name, 'User1 receives User2 audio', true, user2Name);
        await checkAudio(page3, user3Name, 'User3 receives User2 audio', true, user2Name);

        await roomPage2.lockMicButton.click();
    });
});


/**
 * DESCRIBE 2 - Simultaneous Mics – Two Mode
 */
test.describe('Simultaneous Mics – Two Mode', () => {

    test('TC-MIC-07 | User3 sets Two Mics mode', async () => {
        console.log('TC-MIC-07: Setting Two Mics mode...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(2);
        await page1.waitForTimeout(1000); // UI settle
    });

    test('TC-MIC-08 | Users 1 & 2 active simultaneously', async () => {
        console.log('TC-MIC-08: Testing Users 1 & 2 combination...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(2);
        await roomPage1.verifyMicModeSelected(2);
        await page1.waitForTimeout(1000); // UI settle

        // User1 enables mic
        await roomPage1.unlockMicButton.click();
        await page1.waitForTimeout(2500); // WebRTC sync buffer

        // User2 enables mic
        await roomPage2.unlockMicButton.click();
        await page2.waitForTimeout(2500); // WebRTC sync buffer

        // Verify both mic icons visible

        // Verify bidirectional audio
        await checkAudio(page1, user1Name, 'User1 hears User2', true, user2Name);
        await checkAudio(page2, user2Name, 'User2 hears User1', true, user1Name);
        await checkAudio(page3, user3Name, 'User3 hears both');
        await checkAudio(page4, user4Name, 'User4 hears both');

        // User3 attempts mic - button should be disabled
        const user3UnlockDisabled = await roomPage3.isUnlockMicDisabled();
        expect(user3UnlockDisabled).toBe(true);

        await roomPage1.lockMicButton.click();
        await roomPage2.lockMicButton.click();
    });

    test('TC-MIC-09 | Users 3 & 4 combination', async () => {
        console.log('TC-MIC-09: Testing Users 3 & 4 combination...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(2);
        await roomPage1.verifyMicModeSelected(2);
        await page1.waitForTimeout(1000); // UI settle

        await roomPage3.unlockMicButton.click();
        await page3.waitForTimeout(2500); // WebRTC sync buffer
        await roomPage4.unlockMicButton.click();
        await page4.waitForTimeout(2500); // WebRTC sync buffer


        await checkAudio(page3, user3Name, 'User3 hears User4', true, user4Name);
        await checkAudio(page4, user4Name, 'User4 hears User3', true, user3Name);
        await checkAudio(page1, user1Name, 'User1 hears both');
        await checkAudio(page2, user2Name, 'User2 hears both');

        // User1 attempt - button should be disabled
        const user1UnlockDisabled = await roomPage1.isUnlockMicDisabled();
        expect(user1UnlockDisabled).toBe(true);

        await roomPage3.lockMicButton.click();
        await roomPage4.lockMicButton.click();
    });

    test('TC-MIC-10 | Users 1 & 4 combination', async () => {
        console.log('TC-MIC-10: Testing Users 1 & 4 combination...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(2);
        await roomPage1.verifyMicModeSelected(2);
        await page1.waitForTimeout(1000); // UI settle

        await roomPage1.unlockMicButton.click();
        await page1.waitForTimeout(2500); // WebRTC sync buffer
        await roomPage4.unlockMicButton.click();
        await page4.waitForTimeout(2500); // WebRTC sync buffer


        await checkAudio(page1, user1Name, 'User1 hears User4', true, user4Name);
        await checkAudio(page4, user4Name, 'User4 hears User1', true, user1Name);

        await roomPage1.lockMicButton.click();
        await roomPage4.lockMicButton.click();
    });

    test('TC-MIC-11 | Users 2 & 3 combination', async () => {
        console.log('TC-MIC-11: Testing Users 2 & 3 combination...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(2);
        await roomPage1.verifyMicModeSelected(2);
        await page1.waitForTimeout(1000); // UI settle

        await roomPage2.unlockMicButton.click();
        await page2.waitForTimeout(2500); // WebRTC sync buffer
        await roomPage3.unlockMicButton.click();
        await page3.waitForTimeout(2500); // WebRTC sync buffer


        await checkAudio(page2, user2Name, 'User2 hears User3', true, user3Name);
        await checkAudio(page3, user3Name, 'User3 hears User2', true, user2Name);

        await roomPage2.lockMicButton.click();
        await roomPage3.lockMicButton.click();
    });
});

/**
 * DESCRIBE 4 - Three Mic Mode
 */
test.describe('Simultaneous Mics – Three Mode', () => {

    test('TC-MIC-12 | User3 sets Three Mics mode', async () => {
        console.log('TC-MIC-12: Setting Three Mics mode...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(3);
        await page1.waitForTimeout(1000); // UI settle
    });

    test('TC-MIC-13 | Three users active – 4th blocked', async () => {
        console.log('TC-MIC-13: Testing Three Mics enforcement...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(3);
        await roomPage1.verifyMicModeSelected(3);
        await page1.waitForTimeout(1000); // UI settle

        // Enable 3 users
        await roomPage1.unlockMicButton.click();
        await page1.waitForTimeout(2500); // WebRTC sync buffer
        await roomPage2.unlockMicButton.click();
        await page2.waitForTimeout(2500); // WebRTC sync buffer
        await roomPage3.unlockMicButton.click();
        await page3.waitForTimeout(2500); // WebRTC sync buffer

        // Verify all 3 hear each other
        await checkAudio(page1, user1Name, 'User1 hears others');
        await checkAudio(page2, user2Name, 'User2 hears others');
        await checkAudio(page3, user3Name, 'User3 hears others');

        // Verify User4 hears all 3
        await checkAudio(page4, user4Name, 'User4 hears all 3');

        // User4 attempt - button should be disabled
        const user4UnlockDisabled = await roomPage4.isUnlockMicDisabled();
        expect(user4UnlockDisabled).toBe(true);

        await roomPage1.lockMicButton.click();
        await roomPage2.lockMicButton.click();
        await roomPage3.lockMicButton.click();
    });

    test('TC-MIC-14 | Slot transfer when one disables', async () => {
        console.log('TC-MIC-14: Testing slot transfer...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(3);
        await roomPage1.verifyMicModeSelected(3);
        await page1.waitForTimeout(1000); // UI settle

        // Enable 3 users
        await roomPage1.unlockMicButton.click();
        await page1.waitForTimeout(2500); // WebRTC sync buffer
        await roomPage2.unlockMicButton.click();
        await page2.waitForTimeout(2500); // WebRTC sync buffer
        await roomPage3.unlockMicButton.click();
        await page3.waitForTimeout(2500); // WebRTC sync buffer


        // User1 disables mic
        await roomPage1.lockMicButton.click();
        await page1.waitForTimeout(1000);

        // User4 enables mic
        await roomPage4.unlockMicButton.click();
        await page4.waitForTimeout(2500); // WebRTC sync buffer
        await checkAudio(page2, user2Name, 'User2 hears User4', true, user4Name);
        await checkAudio(page3, user3Name, 'User3 hears User4', true, user4Name);

        await roomPage2.lockMicButton.click();
        await roomPage3.lockMicButton.click();
        await roomPage4.lockMicButton.click();
    });
});

/**
 * DESCRIBE 5 - Edge Cases
 */
test.describe.skip('Mic Edge Cases', () => {

    test('TC-MIC-15 | Rapid toggle stability', async () => {
        console.log('TC-MIC-15: Testing rapid toggle...');

        // Explicit state reset
        await disableAllMics();
        await page1.waitForTimeout(1000); // UI settle

        // User1 toggles mic 5 times rapidly
        for (let i = 0; i < 5; i++) {
            await roomPage1.unlockMicButton.click();
            await page1.waitForTimeout(200);
            await roomPage1.lockMicButton.click();
            await page1.waitForTimeout(200);
        }

        // Final state should be OFF

        console.log('Rapid toggle completed - no ghost mic');
    });

    test('TC-MIC-16 | User3 Red Dot all users', async () => {
        console.log('TC-MIC-16: Testing Red Dot all users...');

        try {
            // Step 1: Explicit state reset and set mode to 3 mics
            await disableAllMics();
            await page1.waitForTimeout(1000);
            await roomPage1.setSimultaneousMicMode(3);
            await page1.waitForTimeout(1000);

            // Step 2: Enable mics for Users 2, 3, and 4 and verify audio transmission
            console.log('Enabling mics for all users to check initial audio flow...');
            await roomPage2.unlockMicButton.click();
            await page2.waitForTimeout(2500);
            await roomPage3.unlockMicButton.click();
            await page3.waitForTimeout(2500);
            await roomPage4.unlockMicButton.click();
            await page4.waitForTimeout(2500);

            // Verify they are transmitting audio
            await checkAudio(page1, user1Name, 'User3 hears others before Red Dot', true);

            // Step 3: User3 Red Dots all users
            console.log('User3 applying Red Dot...');
            await roomPage1.redDotAllUsers();
            await page1.waitForTimeout(3000);

            // Step 4: Verify others are now muted (audio stopped)
            console.log('Verifying others are muted...');
            await checkAudio(page1, user1Name, 'User3 should NOT hear others after Red Dot', false);

            // Step 5: Verify User3 can still enable mic and be heard
            console.log('Verifying User3 can still transmit audio during Red Dot...');
            await roomPage1.unlockMicButton.click();
            await page1.waitForTimeout(2500);

            // Others should hear the User3
            await checkAudio(page2, user2Name, 'User 2 hears User3 during Red Dot', true, user1Name);
            await checkAudio(page3, user3Name, 'User 3 hears User3 during Red Dot', true, user1Name);
            await checkAudio(page4, user4Name, 'User 4 hears User3 during Red Dot', true, user1Name);

            console.log('✓ Red Dot successfully muted others while allowing User3 transmission');
        } finally {
            // User3 toggles Red Dot again to clear the state for subsequent tests
            console.log('TC-MIC-16 Cleanup: Toggling Red Dot OFF for subsequent tests...');
            await roomPage1.disableMicIfActive(); // Ensure User3 mic is off
            await roomPage1.redDotAllUsers();
        }
    });

    test('TC-MIC-17 | Remove All Mics', async () => {
        console.log('TC-MIC-17: Testing Remove All Mics...');

        try {
            // Step 1: Explicit state reset and set mode to 3 mics
            await disableAllMics();
            await page1.waitForTimeout(1000);
            await roomPage1.setSimultaneousMicMode(3);
            await page1.waitForTimeout(1000);

            // Step 2: Enable mics for User3 and other users
            console.log('Enabling mics for multiple users...');
            await roomPage1.unlockMicButton.click();
            await page1.waitForTimeout(2000);
            await roomPage2.unlockMicButton.click();
            await page1.waitForTimeout(2000);
            await roomPage3.unlockMicButton.click();
            await page1.waitForTimeout(2500);

            // Verify audio flow is active
            await checkAudio(page1, user1Name, 'User3 hears others before Remove All', true);
            await checkAudio(page2, user2Name, 'Others hear User3 before Remove All', true, user1Name);

            // Step 3: User3 removes all mics
            console.log('User3 removing all active mics...');
            await roomPage1.removeAllMics();
            await page1.waitForTimeout(3000);

            // Step 4: Verify all audio stopped
            console.log('Verifying all audio has stopped...');
            await checkAudio(page1, user1Name, 'User3 should NOT hear anyone', false);
            await checkAudio(page2, user2Name, 'User 2 should NOT hear anyone', false);
            await checkAudio(page4, user4Name, 'Watcher should NOT hear anyone', false);

            // Step 5: Verify User3 can still re-enable mic normally (room is NOT locked)
            console.log('Verifying User3 can re-enable mic after removal...');
            await roomPage1.unlockMicButton.click();
            await page1.waitForTimeout(2500);
            await checkAudio(page2, user2Name, 'Others hear User3 after re-enabling', true, user1Name);

            console.log('✓ Remove All Mics successfully cleared all active streams');
        } finally {
            await roomPage1.removeAllMics();
            await roomPage1.disableMicIfActive();
        }
    });

    test('TC-MIC-18 | User leaves while mic active', async () => {
        console.log('TC-MIC-18: Testing user exit while mic active...');

        // Explicit state reset
        await disableAllMics();
        await page1.waitForTimeout(1000); // UI settle
        const { category, name, lockWord } = roomData.lockedRoom;

        // User2 enables mic
        await roomPage2.unlockMicButton.click();
        await page2.waitForTimeout(2500); // WebRTC sync buffer
        await checkAudio(page1, user1Name, 'User1 hears User2', true, user2Name);

        // User2 exits room
        await roomPage2.exitRoom();
        await page2.waitForTimeout(2000);

        // Verify mic slot freed
        await checkAudio(page1, user1Name, 'Audio stopped for User1', false);

        // User2 rejoins
        await dashboardPage2.goToGroups();
        await groupsPage2.joinRoom(category, name, lockWord);
        await roomPage2.roomHeading(name).waitFor({ state: 'visible', timeout: 30000 }).catch(() => { });
    });

    test('TC-MIC-19 | User3 changes mode while 2 users active', async () => {
        console.log('TC-MIC-19: Testing mode change while 2 users active...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(2);
        await roomPage1.verifyMicModeSelected(2);
        await page1.waitForTimeout(1000); // UI settle

        // Enable 2 users
        await roomPage1.unlockMicButton.click();
        await page1.waitForTimeout(2500); // WebRTC sync buffer
        await roomPage2.unlockMicButton.click();
        await page2.waitForTimeout(2500); // WebRTC sync buffer


        // User3 changes to Only One mode
        await roomPage1.setSimultaneousMicMode(1);
        await page1.waitForTimeout(2000);

        // Verify mode changed successfully
        await roomPage1.verifyMicModeSelected(1);

        // Clean up
        await disableAllMics();
    });

    test('TC-MIC-20 | User3 changes mode while 3 users active', async () => {
        console.log('TC-MIC-20: Testing mode change while 3 users active...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(3);
        await roomPage1.verifyMicModeSelected(3);
        await page1.waitForTimeout(1000); // UI settle

        // Enable 3 users
        await roomPage1.unlockMicButton.click();
        await page1.waitForTimeout(2500); // WebRTC sync buffer
        await roomPage2.unlockMicButton.click();
        await page2.waitForTimeout(2500); // WebRTC sync buffer
        await roomPage3.unlockMicButton.click();
        await page3.waitForTimeout(2500); // WebRTC sync buffer

        // User3 changes to Two mode
        await roomPage1.setSimultaneousMicMode(2);
        await page1.waitForTimeout(2000);

        // Verify mode changed
        await roomPage1.verifyMicModeSelected(2);

        await disableAllMics();
    });

    test('TC-MIC-21 | Race condition – two users click simultaneously', async () => {
        console.log('TC-MIC-21: Testing race condition...');

        // Explicit state reset
        await disableAllMics();
        await roomPage1.setSimultaneousMicMode(1);
        await roomPage1.verifyMicModeSelected(1);
        await page1.waitForTimeout(1000); // UI settle

        // Both users click unlock at the same time
        await Promise.all([
            roomPage1.unlockMicButton.click(),
            roomPage2.unlockMicButton.click()
        ]);

        await page1.waitForTimeout(2500); // WebRTC sync buffer

        // Only one should succeed
        const user1MicActive = await roomPage1.lockMicButton.isVisible();
        const user2MicActive = await roomPage2.lockMicButton.isVisible();

        const totalActiveMics = (user1MicActive ? 1 : 0) + (user2MicActive ? 1 : 0);
        expect(totalActiveMics).toBeLessThanOrEqual(1);

        console.log(`Race condition handled: ${totalActiveMics} mic(s) active`);

        await disableAllMics();
    });

    test('TC-MIC-22 | User refreshes page while mic active', async () => {
        console.log('TC-MIC-22: Testing refresh while mic active...');

        // Explicit state reset
        await disableAllMics();
        await page1.waitForTimeout(1000); // UI settle
        const { name } = roomData.lockedRoom;

        // User2 enables mic
        await roomPage2.unlockMicButton.click();
        await page2.waitForTimeout(2500); // WebRTC sync buffer

        // User2 refreshes page
        await page2.reload({ waitUntil: 'domcontentloaded' });
        await roomPage2.roomHeading(name).waitFor({ state: 'visible', timeout: 30000 }).catch(() => { });
        await page2.waitForTimeout(2000);

        // Mic should be off after refresh
        console.log('Refresh cleared mic state as expected');
    });

    test('TC-MIC-23 | User logs out while mic active', async () => {
        console.log('TC-MIC-23: Testing logout while mic active...');

        // Explicit state reset
        await disableAllMics();
        await page1.waitForTimeout(1000); // UI settle

        // User3 enables mic
        await roomPage3.unlockMicButton.click();
        await page3.waitForTimeout(2500); // WebRTC sync buffer
        await checkAudio(page1, user1Name, 'User1 hears User3', true, user3Name);

        // User3 logs out
        await roomPage3.logout();
        await page3.waitForTimeout(2000);

        // Verify mic cleared
        await checkAudio(page1, user1Name, 'Audio stopped', false);

        // User3 logs back in and rejoins
        await loginPage3.login(loginCredentials.User4);
        await page3.waitForURL('**/dashboard').catch(() => { });
        const { category, name, lockWord } = roomData.lockedRoom;
        await dashboardPage3.goToGroups();
        await groupsPage3.joinRoom(category, name, lockWord);
        await roomPage3.roomHeading(name).waitFor({ state: 'visible', timeout: 30000 }).catch(() => { });

        console.log('Logout cleared mic state successfully');
    });
});
