import { test, expect, chromium } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { RoomPage } from '../pages/RoomPage';
import { GroupsPage } from '../pages/GroupsPage';
import { loginCredentials } from '../data/loginCredentials';
import { roomData } from '../data/roomData';

/**
 * Multi-User Room Streaming (Webcam) Interaction Test Suite
 *
 * 4 Users:
 * - User1 (AliceOwner)  - User3 / Room Owner
 * - User2 (BellaTest)  - User3
 * - User3 (CaraTest) - Simple User
 * - User4 (DanTest)    - Simple User
 *
 * Fake video is injected via Chromium's built-in test card:
 *   --use-fake-device-for-media-stream
 * This delivers a standard checkerboard/color pattern video, similar
 * to how --use-fake-device-for-media-stream works for audio.
 * If you want a specific file, Chromium supports .y4m or .mjpeg via
 *   --use-file-for-fake-video-capture=/path/to/file.y4m
 *
 * CRITICAL: retries: 0 prevents Playwright from restarting the whole
 * file (and browser) on failure — same pattern as the Mic spec.
 */

test.setTimeout(180000);
test.describe.configure({ mode: 'serial', retries: 0 });

// ─── Shared State ────────────────────────────────────────────────────────────
let browser;
let contexts = [];
let pages = [];
/** @type {LoginPage[]} */    let loginPages = [];
/** @type {DashboardPage[]} */ let dashboardPages = [];
/** @type {GroupsPage[]} */   let groupsPages = [];
/** @type {RoomPage[]} */     let roomPages = [];

let page1, page2, page3, page4;
let roomPage1, roomPage2, roomPage3, roomPage4;
let user1Name, user2Name, user3Name, user4Name;

// ─── Safe Execution Wrapper ───────────────────────────────────────────────────
const safeExecution = async (fn, errorMessage = 'Operation failed') => {
    try {
        await fn();
    } catch (error) {
        console.error(`[SafeExecution] ${errorMessage}:`, error.message);
    }
};

// ─── Helper: Stop all active webcams ─────────────────────────────────────────
const stopAllWebcams = async () => {
    console.log('[cleanup] Stopping all active webcams...');
    await Promise.allSettled(
        roomPages.map(async (rp) => {
            try {
                // If localVideoBox is present the user is streaming — stop it
                const isStreaming = await rp.localVideoBox.isVisible({ timeout: 1000 });
                if (isStreaming) await rp.stopWebcam();
            } catch { /* not streaming */ }
        })
    );
};

// ─── BeforeAll ───────────────────────────────────────────────────────────────
test.beforeAll(async () => {
    test.setTimeout(240000);
    const { category, name, lockWord, roomOwner, AdminCode } = roomData.lockedRoom;

    user1Name = loginCredentials.User1.nickname;    // AliceOwner
    user2Name = loginCredentials.User3.nickname;     // BellaTest
    user3Name = loginCredentials.User4.nickname; // CaraTest
    user4Name = loginCredentials.User2.nickname;     // DanTest

    console.log('\n========== LAUNCHING BROWSER FOR STREAMING TESTS ==========');

    // Launch ONE browser with both microphone AND camera fake devices
    browser = await chromium.launch({
        args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',   // Injects a color-bar test video
            '--autoplay-policy=no-user-gesture-required',
        ],
        headless: !!process.env.CI
    });
    console.log('✓ Browser launched with fake camera');

    // 4 isolated contexts, each with camera permission
    contexts = await Promise.all(
        Array.from({ length: 4 }).map(() =>
            browser.newContext({
                permissions: ['microphone', 'camera'],
                viewport: { width: 1280, height: 720 }
            })
        )
    );
    pages = await Promise.all(contexts.map(c => c.newPage()));
    [page1, page2, page3, page4] = pages;

    loginPages = pages.map(p => new LoginPage(p));
    dashboardPages = pages.map(p => new DashboardPage(p));
    groupsPages = pages.map(p => new GroupsPage(p));
    roomPages = pages.map(p => new RoomPage(p));
    [roomPage1, roomPage2, roomPage3, roomPage4] = roomPages;
    console.log('✓ Page objects initialized');

    // Login all users simultaneously
    console.log('\nLogging in 4 users simultaneously...');
    const creds = [
        loginCredentials.User1,
        loginCredentials.User3,
        loginCredentials.User4,
        loginCredentials.User2
    ];
    await Promise.all(pages.map(async (page, i) => {
        await loginPages[i].navigate();
        await loginPages[i].acceptCookies().catch(() => { });
        await loginPages[i].login(creds[i]);
        await page.locator('.loader-container')
            .waitFor({ state: 'hidden', timeout: 30000 })
            .catch(() => { });
    }));
    console.log('✓ All users logged in');

    // User3 joins first
    console.log('\nUser3 (AliceOwner) joining room first...');
    await dashboardPages[0].joinRoomAsAdmin(roomOwner, AdminCode);
    await roomPages[0].roomHeading(name).waitFor({ state: 'visible', timeout: 60000 });
    console.log('✓ User3 joined');

    // Others join simultaneously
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
    console.log('\n========== SETUP COMPLETE ==========\n');
});

// ─── BeforeEach ──────────────────────────────────────────────────────────────
test.beforeEach(async () => {
    await safeExecution(async () => {
        const { name } = roomData.lockedRoom;
        // Presence check
        await Promise.allSettled(
            roomPages.map(rp => rp.roomHeading(name).waitFor({ state: 'visible', timeout: 10000 }))
        );
        // Stop any lingering webcam streams
        await stopAllWebcams();
    }, 'beforeEach reset failed');
});

// ─── AfterAll ────────────────────────────────────────────────────────────────
test.afterAll(async () => {
    await safeExecution(async () => {
        console.log('\n[afterAll] Cleaning up...');
        // Stop streams
        await stopAllWebcams();

        // User3 closes room
        if (roomPages[0]) {
            console.log('[afterAll] User3 closing room...');
            await roomPages[0].closeRoom();
        }

        // Logout all
        await Promise.allSettled(roomPages.map(rp => rp.logout()));

        // Close contexts and browser
        await Promise.allSettled(contexts.map(c => c.close()));
        if (browser) await browser.close();

        console.log('[afterAll] Complete');
    }, 'afterAll cleanup failed');
});


// ═════════════════════════════════════════════════════════════════════════════
// DESCRIBE 1 — Individual User Streaming Scenarios
// Each user starts their own stream, others verify it, then the stream stops.
// ═════════════════════════════════════════════════════════════════════════════
test.describe('Individual User Streaming', () => {

    test('TC-STR-01 | User1 (User3) streams — others verify', async () => {
        console.log('\nTC-STR-01: User1 starts webcam, others verify...');

        // User1 starts streaming
        await roomPage1.openWebcam();
        await page1.waitForTimeout(2000);

        // Others open the cams panel and enable the stream
        console.log('User2 verifying User1 stream...');
        await roomPage2.enableVideoForStreamer(user1Name);
        await roomPage2.verifyRemoteStreamVisible(user1Name);
        await roomPage2.verifyStreamNickname(user1Name);

        console.log('User3 verifying User1 stream...');
        await roomPage3.enableVideoForStreamer(user1Name);
        await roomPage3.verifyRemoteStreamVisible(user1Name);
        await roomPage3.verifyStreamNickname(user1Name);

        console.log('User4 verifying User1 stream...');
        await roomPage4.enableVideoForStreamer(user1Name);
        await roomPage4.verifyRemoteStreamVisible(user1Name);
        await roomPage4.verifyStreamNickname(user1Name);

        // User1 stops streaming
        console.log('User1 stopping webcam...');
        await roomPage1.stopWebcam();
        await page1.waitForTimeout(2000);

        // Others should see "No one is streaming yet" or stream disappears
        console.log('Verifying stream ended for all observers...');
        await expect(roomPage2.noStreamingMessage).toBeVisible({ timeout: 10000 });
        await expect(roomPage3.noStreamingMessage).toBeVisible({ timeout: 10000 });
        await expect(roomPage4.noStreamingMessage).toBeVisible({ timeout: 10000 });

        console.log('✓ TC-STR-01 Complete');
    });

    test('TC-STR-02 | User2 streams — others verify', async () => {
        console.log('\nTC-STR-02: User2 starts webcam, others verify...');

        await roomPage2.openWebcam();
        await page2.waitForTimeout(2000);

        console.log('User1 verifying User2 stream...');
        await roomPage1.enableVideoForStreamer(user2Name);
        await roomPage1.verifyRemoteStreamVisible(user2Name);
        await roomPage1.verifyStreamNickname(user2Name);

        console.log('User3 verifying User2 stream...');
        await roomPage3.enableVideoForStreamer(user2Name);
        await roomPage3.verifyRemoteStreamVisible(user2Name);
        await roomPage3.verifyStreamNickname(user2Name);

        console.log('User4 verifying User2 stream...');
        await roomPage4.enableVideoForStreamer(user2Name);
        await roomPage4.verifyRemoteStreamVisible(user2Name);
        await roomPage4.verifyStreamNickname(user2Name);

        console.log('User2 stopping webcam...');
        await roomPage2.stopWebcam();
        await page2.waitForTimeout(2000);

        await expect(roomPage1.noStreamingMessage).toBeVisible({ timeout: 10000 });
        await expect(roomPage3.noStreamingMessage).toBeVisible({ timeout: 10000 });
        await expect(roomPage4.noStreamingMessage).toBeVisible({ timeout: 10000 });

        console.log('✓ TC-STR-02 Complete');
    });

    test('TC-STR-03 | User3 streams — others verify', async () => {
        console.log('\nTC-STR-03: User3 starts webcam, others verify...');

        await roomPage3.openWebcam();
        await page3.waitForTimeout(2000);

        console.log('User1 verifying User3 stream...');
        await roomPage1.enableVideoForStreamer(user3Name);
        await roomPage1.verifyRemoteStreamVisible(user3Name);
        await roomPage1.verifyStreamNickname(user3Name);

        console.log('User2 verifying User3 stream...');
        await roomPage2.enableVideoForStreamer(user3Name);
        await roomPage2.verifyRemoteStreamVisible(user3Name);
        await roomPage2.verifyStreamNickname(user3Name);

        console.log('User4 verifying User3 stream...');
        await roomPage4.enableVideoForStreamer(user3Name);
        await roomPage4.verifyRemoteStreamVisible(user3Name);
        await roomPage4.verifyStreamNickname(user3Name);

        console.log('User3 stopping webcam...');
        await roomPage3.stopWebcam();
        await page3.waitForTimeout(2000);

        await expect(roomPage1.noStreamingMessage).toBeVisible({ timeout: 10000 });
        await expect(roomPage2.noStreamingMessage).toBeVisible({ timeout: 10000 });
        await expect(roomPage4.noStreamingMessage).toBeVisible({ timeout: 10000 });

        console.log('✓ TC-STR-03 Complete');
    });

    test('TC-STR-04 | User4 streams — others verify', async () => {
        console.log('\nTC-STR-04: User4 starts webcam, others verify...');

        await roomPage4.openWebcam();
        await page4.waitForTimeout(2000);

        console.log('User1 verifying User4 stream...');
        await roomPage1.enableVideoForStreamer(user4Name);
        await roomPage1.verifyRemoteStreamVisible(user4Name);
        await roomPage1.verifyStreamNickname(user4Name);

        console.log('User2 verifying User4 stream...');
        await roomPage2.enableVideoForStreamer(user4Name);
        await roomPage2.verifyRemoteStreamVisible(user4Name);
        await roomPage2.verifyStreamNickname(user4Name);

        console.log('User3 verifying User4 stream...');
        await roomPage3.enableVideoForStreamer(user4Name);
        await roomPage3.verifyRemoteStreamVisible(user4Name);
        await roomPage3.verifyStreamNickname(user4Name);

        console.log('User4 stopping webcam...');
        await roomPage4.stopWebcam();
        await page4.waitForTimeout(2000);

        await expect(roomPage1.noStreamingMessage).toBeVisible({ timeout: 10000 });
        await expect(roomPage2.noStreamingMessage).toBeVisible({ timeout: 10000 });
        await expect(roomPage3.noStreamingMessage).toBeVisible({ timeout: 10000 });

        console.log('✓ TC-STR-04 Complete');
    });

    test('TC-STR-05 | Streamer closes their own stream via × button (observer side)', async () => {
        console.log('\nTC-STR-05: Verifying × close button reverts card to Enable Video state...');

        await roomPage1.openWebcam();
        await page1.waitForTimeout(2000);

        // User2 enables the stream
        await roomPage2.enableVideoForStreamer(user1Name);
        await roomPage2.verifyRemoteStreamVisible(user1Name);

        // User2 closes the stream card via × button
        await roomPage2.closeRemoteStream(user1Name);

        // Card should now show "Enable Video" again
        await roomPage2.verifyRemoteStreamHidden(user1Name);

        // User2 can re-enable
        await roomPage2.enableVideoForStreamer(user1Name);
        await roomPage2.verifyRemoteStreamVisible(user1Name);

        await roomPage1.stopWebcam();
        console.log('✓ TC-STR-05 Complete');
    });

    test('TC-STR-06 | Fullscreen toggle on remote stream', async () => {
        console.log('\nTC-STR-06: Testing fullscreen expand/collapse on remote stream...');

        await roomPage2.openWebcam();
        await page2.waitForTimeout(2000);

        // User1 enables the stream
        await roomPage1.enableVideoForStreamer(user2Name);
        await roomPage1.verifyRemoteStreamVisible(user2Name);

        // Expand to fullscreen
        console.log('Expanding to fullscreen...');
        await roomPage1.toggleFullscreenStream(user2Name);
        await page1.waitForTimeout(1500);

        // Collapse back
        console.log('Collapsing fullscreen...');
        await roomPage1.toggleFullscreenStream(user2Name);
        await page1.waitForTimeout(1000);

        // Stream should still be visible after collapse
        await roomPage1.verifyRemoteStreamVisible(user2Name);

        await roomPage2.stopWebcam();
        console.log('✓ TC-STR-06 Complete');
    });
});


// ═════════════════════════════════════════════════════════════════════════════
// DESCRIBE 2 — Concurrent Streams & Stream Count Verification
// Multiple users stream simultaneously. Tests verify correct card counts.
// ═════════════════════════════════════════════════════════════════════════════
test.describe('Concurrent Streams & Count Verification', () => {

    test('TC-STR-07 | 2 users streaming — non-streamers see 2 cards, streamers see 1', async () => {
        console.log('\nTC-STR-07: User1 + User2 streaming simultaneously...');

        await roomPage1.openWebcam();
        await page1.waitForTimeout(1500);
        await roomPage2.openWebcam();
        await page2.waitForTimeout(2000);

        // Users NOT streaming (User3 & User4) should see 2 stream cards
        console.log('User3 enabling both streams...');
        await roomPage3.enableVideoForStreamer(user1Name);
        await roomPage3.enableVideoForStreamer(user2Name);
        console.log('User3 verifying 2 stream cards...');
        await roomPage3.verifyStreamCount(2);
        await roomPage3.verifyStreamNickname(user1Name);
        await roomPage3.verifyStreamNickname(user2Name);

        console.log('User4 enabling both streams...');
        await roomPage4.enableVideoForStreamer(user1Name);
        await roomPage4.enableVideoForStreamer(user2Name);
        console.log('User4 verifying 2 stream cards...');
        await roomPage4.verifyStreamCount(2);

        // Users who ARE streaming should only see the OTHER streamer's card (1 card each)
        console.log('User1 (streaming) enabling User2 stream — should see only 1 card...');
        await roomPage1.enableVideoForStreamer(user2Name);
        await roomPage1.verifyStreamCount(1);

        console.log('User2 (streaming) enabling User1 stream — should see only 1 card...');
        await roomPage2.enableVideoForStreamer(user1Name);
        await roomPage2.verifyStreamCount(1);

        await roomPage1.stopWebcam();
        await roomPage2.stopWebcam();
        console.log('✓ TC-STR-07 Complete');
    });

    test('TC-STR-08 | 3 users streaming — 4th user sees 3 cards', async () => {
        console.log('\nTC-STR-08: User1 + User2 + User3 streaming simultaneously...');

        await roomPage1.openWebcam();
        await page1.waitForTimeout(1500);
        await roomPage2.openWebcam();
        await page2.waitForTimeout(1500);
        await roomPage3.openWebcam();
        await page3.waitForTimeout(2000);

        // User4 (not streaming) should see 3 stream cards
        console.log('User4 enabling all 3 streams...');
        await roomPage4.enableVideoForStreamer(user1Name);
        await roomPage4.enableVideoForStreamer(user2Name);
        await roomPage4.enableVideoForStreamer(user3Name);
        console.log('User4 verifying 3 stream cards...');
        await roomPage4.verifyStreamCount(3);
        await roomPage4.verifyStreamNickname(user1Name);
        await roomPage4.verifyStreamNickname(user2Name);
        await roomPage4.verifyStreamNickname(user3Name);

        await roomPage1.stopWebcam();
        await roomPage2.stopWebcam();
        await roomPage3.stopWebcam();
        console.log('✓ TC-STR-08 Complete');
    });

    test('TC-STR-09 | All 4 users streaming simultaneously', async () => {
        console.log('\nTC-STR-09: All 4 users streaming simultaneously...');

        await roomPage1.openWebcam();
        await page1.waitForTimeout(1000);
        await roomPage2.openWebcam();
        await page2.waitForTimeout(1000);
        await roomPage3.openWebcam();
        await page3.waitForTimeout(1000);
        await roomPage4.openWebcam();
        await page4.waitForTimeout(2000);

        // Each user should see 3 cards (the other 3 streamers)
        console.log('User1 enabling other 3 streams — expecting 3 cards...');
        await roomPage1.enableVideoForStreamer(user2Name);
        await roomPage1.enableVideoForStreamer(user3Name);
        await roomPage1.enableVideoForStreamer(user4Name);
        await roomPage1.verifyStreamCount(3);

        console.log('User2 enabling other 3 streams — expecting 3 cards...');
        await roomPage2.enableVideoForStreamer(user1Name);
        await roomPage2.enableVideoForStreamer(user3Name);
        await roomPage2.enableVideoForStreamer(user4Name);
        await roomPage2.verifyStreamCount(3);

        console.log('Verifying all stream nicknames for User1 view...');
        await roomPage1.verifyStreamNickname(user2Name);
        await roomPage1.verifyStreamNickname(user3Name);
        await roomPage1.verifyStreamNickname(user4Name);

        await roomPage1.stopWebcam();
        await roomPage2.stopWebcam();
        await roomPage3.stopWebcam();
        await roomPage4.stopWebcam();
        await page1.waitForTimeout(2000);

        // After all stop, no-streaming message should appear
        await expect(roomPage1.noStreamingMessage).toBeVisible({ timeout: 10000 });

        console.log('✓ TC-STR-09 Complete');
    });

    test('TC-STR-10 | Stream count updates dynamically as users join/leave', async () => {
        console.log('\nTC-STR-10: Dynamic stream count verification...');

        // User1 starts streaming
        await roomPage1.openWebcam();
        await page1.waitForTimeout(1500);

        console.log('User3 opening cams — should see 1 stream card...');
        await roomPage3.enableVideoForStreamer(user1Name);
        await roomPage3.verifyStreamCount(1);

        // User2 also starts streaming
        await roomPage2.openWebcam();
        await page2.waitForTimeout(2000);

        console.log('User3 enabling User2 stream — count should be 2...');
        await roomPage3.enableVideoForStreamer(user2Name);
        await roomPage3.verifyStreamCount(2);

        // User1 stops
        await roomPage1.stopWebcam();
        await page1.waitForTimeout(2000);

        console.log('User3 verifying count drops to 1 after User1 stops...');
        await roomPage3.verifyStreamCount(1);

        // User2 stops
        await roomPage2.stopWebcam();
        await page2.waitForTimeout(2000);

        console.log('Verifying "No one is streaming" appears...');
        await expect(roomPage3.noStreamingMessage).toBeVisible({ timeout: 10000 });

        console.log('✓ TC-STR-10 Complete');
    });
});
