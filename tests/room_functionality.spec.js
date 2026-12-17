import { test, expect, chromium } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { RoomPage } from '../pages/RoomPage';
import { GroupsPage } from '../pages/GroupsPage';
import { loginCredentials } from '../data/loginCredentials';
import { roomData } from '../data/roomData';
import path from 'path';


// Global timeouts and configurations
test.setTimeout(240000);

// Shared setup for all test suites
let browser1, browser2;
let context1, page1, loginPage1, dashboardPage1, groupsPage1;
/** @type {RoomPage} */
let roomPage1;
let context2, page2, loginPage2, dashboardPage2, groupsPage2;
/** @type {RoomPage} */
let roomPage2;
let roomOwner, user1Name, user2Name;

test.beforeAll(async () => {
    test.setTimeout(240000); // Set high timeout for the setup and all tests
    const { category, name, lockWord, roomOwner: owner, AdminCode } = roomData.lockedRoom;
    roomOwner = owner;
    user1Name = owner;
    user2Name = loginCredentials.User2.nickname;

    // --- Setup User 1 (User3) ---
    browser1 = await chromium.launch({
        args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--autoplay-policy=no-user-gesture-required',
            `--use-file-for-fake-audio-capture=${path.join(process.cwd(), 'data/audio/applause-crowd-242638.wav')}`
        ],
        headless: !!process.env.CI // Run headless in cloud, headed locally
    });
    context1 = await browser1.newContext({
        permissions: ['microphone', 'camera'],
        viewport: { width: 1280, height: 720 }
    });
    page1 = await context1.newPage();
    loginPage1 = new LoginPage(page1);
    dashboardPage1 = new DashboardPage(page1);
    groupsPage1 = new GroupsPage(page1);
    roomPage1 = new RoomPage(page1);

    // --- Setup User 2 (Visitor) ---
    browser2 = await chromium.launch({
        args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--autoplay-policy=no-user-gesture-required',
            `--use-file-for-fake-audio-capture=${path.join(process.cwd(), 'data/audio/okay-sound-hd-379993.wav')}`
        ],
        headless: !!process.env.CI // Run headless in cloud, headed locally
    });
    context2 = await browser2.newContext({
        permissions: ['microphone', 'camera'],
        viewport: { width: 1280, height: 720 }
    });
    page2 = await context2.newPage();
    loginPage2 = new LoginPage(page2);
    dashboardPage2 = new DashboardPage(page2);
    groupsPage2 = new GroupsPage(page2);
    roomPage2 = new RoomPage(page2);

    try {
        // -- Authentication --
        await loginPage1.navigate();
        await loginPage1.acceptCookies().catch(() => { });
        await loginPage1.login(loginCredentials.User1);
        await page1.waitForURL('**/dashboard', { timeout: 30000 });

        await loginPage2.navigate();
        await loginPage2.acceptCookies().catch(() => { });
        await loginPage2.login(loginCredentials.User2);
        await page2.waitForURL('**/dashboard', { timeout: 30000 });

        // -- Both users join room from Groups --
        await page1.locator('.loader-container').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => { });
        await page2.locator('.loader-container').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => { });

        if (category) {
            console.log("User 1: Joining room from Groups...");
            await dashboardPage1.goToGroups();
            await groupsPage1.joinRoom(category, name, lockWord);
        } else {
            // SQA Room closes when empty: the owner (User1) opens it with Join as Admin first.
            console.log("User 1: Joining room as Admin (opens the room)...");
            await dashboardPage1.joinRoomAsAdmin(roomOwner, AdminCode);
        }
        await expect(roomPage1.roomHeading(name)).toBeVisible({ timeout: 30000 });

        console.log("User 2: Joining room from Groups...");
        await dashboardPage2.goToGroups();
        await groupsPage2.joinRoom(category, name, lockWord);
        await expect(roomPage2.roomHeading(name)).toBeVisible({ timeout: 30000 });

        console.log("Global Setup: Both users logged in and joined the room.");
    } catch (error) {
        console.error("Failed in global beforeAll startup:");
        if (page1) await page1.screenshot({ path: 'tests/screenshots/failed_setup_user1.png' });
        if (page2) await page2.screenshot({ path: 'tests/screenshots/failed_setup_user2.png' });
        throw error;
    }
});

test.afterEach(async () => {
    test.setTimeout(180000);
    const { category, name, lockWord } = roomData.lockedRoom;
    console.log(`\n[--- AFTER EACH --- Attempting recovery...]`);

    try {
        // Try quick refresh recovery first
        await page1.reload({ waitUntil: 'load' });
        await page2.reload({ waitUntil: 'load' });

        // Verify room state
        await expect(roomPage1.roomHeading(name)).toBeVisible({ timeout: 10000 });
        await expect(roomPage2.roomHeading(name)).toBeVisible({ timeout: 10000 });
        await expect(roomPage1.userInList(user1Name)).toBeVisible({ timeout: 5000 });
        await expect(roomPage2.userInList(user2Name)).toBeVisible({ timeout: 5000 });

        console.log("[--- AFTER EACH: Quick refresh recovery succeeded ---]");
    } catch (refreshError) {
        // Refresh failed - do full exit/rejoin recovery
        console.log("[--- AFTER EACH: Refresh failed, performing exit/rejoin recovery ---]");

        // User 1: Exit and rejoin
        try {
            await roomPage1.exitRoom().catch(() => { });
            await dashboardPage1.goToGroups().catch(() => { });
        } catch (e) {
            await page1.goto('/groups').catch(() => { });
        }
        await groupsPage1.joinRoom(category, name, lockWord);

        // User 2: Exit and rejoin
        try {
            await roomPage2.exitRoom().catch(() => { });
            await dashboardPage2.goToGroups().catch(() => { });
        } catch (e) {
            await page2.goto('/groups').catch(() => { });
        }
        await groupsPage2.joinRoom(category, name, lockWord);

        console.log("[--- AFTER EACH: Exit/rejoin recovery completed ---]");
    }
});

test.afterAll(async () => {
    console.log("\n[--- AFTER ALL --- Logging out and closing browsers]");

    // Logout Users
    if (roomPage1) {
        await roomPage1.logout().catch(() => { });
    }
    if (roomPage2) {
        await roomPage2.logout().catch(() => { });
    }

    // Close browsers
    if (browser1) await browser1.close();
    if (browser2) await browser2.close();

    console.log("[--- AFTER ALL COMPLETED ---]");
});

/**
 * Microphone Interactions Test Suite
 */
test.describe('Microphone Interactions', () => {

    // Helper: Check Mic Indicator with Screenshot on Failure
    const checkMic = async (page, username, shouldBeVisible = true, observerName = 'User') => {
        try {
            if (shouldBeVisible) {
                await expect(page.userMicIndicator(username)).toBeVisible({ timeout: 10000 });
            } else {
                await expect(page.userMicIndicator(username)).toBeHidden({ timeout: 10000 });
            }
        } catch (error) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            console.error(`Mic check failed for ${username} on ${observerName} view. Taking screenshot...`);
            await page.page.screenshot({ path: `tests/screenshots/failure_mic_${username}_${timestamp}.png`, fullPage: true });
            throw error;
        }
    };

    test('TC 1.1 | Mic Icon Verification', async () => {
        // --- Step 0: Verify Mics NOT present initially ---
        await checkMic(roomPage1, user1Name, false, 'User 1');
        await checkMic(roomPage1, user2Name, false, 'User 1');
        await checkMic(roomPage2, user1Name, false, 'User 2');
        await checkMic(roomPage2, user2Name, false, 'User 2');

        // --- Step 1: Verify Mic Button appears ---
        await expect(roomPage1.unlockMicButton).toBeVisible();
        await expect(roomPage2.unlockMicButton).toBeVisible();

        // --- Step 2: User 1 Mic ON ---
        await roomPage1.unlockMicButton.click();
        await expect(roomPage1.lockMicButton).toBeVisible();

        // Verify User 1 sees own mic
        await checkMic(roomPage1, user1Name, true, 'User 1');
        // Verify User 2 sees User 1 mic
        await checkMic(roomPage2, user1Name, true, 'User 2');

        // --- Step 3: User 1 Mic OFF ---
        await roomPage1.lockMicButton.click();
        await checkMic(roomPage1, user1Name, false, 'User 1');
        await checkMic(roomPage2, user1Name, false, 'User 2');

        // --- Step 4: User 2 Mic ON ---
        await roomPage2.unlockMicButton.click();
        await checkMic(roomPage2, user2Name, true, 'User 2');
        await checkMic(roomPage1, user2Name, true, 'User 1');

        // --- Step 5: User 2 Mic OFF ---
        await roomPage2.lockMicButton.click();
        await checkMic(roomPage2, user2Name, false, 'User 2');
        await checkMic(roomPage1, user2Name, false, 'User 1');

        // --- Step 6: Both Mic ON ---
        await roomPage1.unlockMicButton.click();
        await roomPage2.unlockMicButton.click();

        await checkMic(roomPage1, user1Name, true, 'User 1');
        await checkMic(roomPage1, user2Name, true, 'User 1');
        await checkMic(roomPage2, user1Name, true, 'User 2');
        await checkMic(roomPage2, user2Name, true, 'User 2');

        // Cleanup: Turn off mics before next test
        await roomPage1.lockMicButton.click();
        await roomPage2.lockMicButton.click();
    });

    test('TC 1.2 | Audio Stream Verification', async () => {
        // Helper to check for active audio
        const checkAudio = async (page, message, shouldBePresent = true) => {
            await expect.poll(async () => {
                return await page.evaluate(() => {
                    const els = Array.from(document.querySelectorAll('audio, video'));
                    return els.some(el => {
                        const hasSource = el.srcObject != null || el.src.length > 0;
                        let hasAudio = true;
                        if (el.srcObject && el.srcObject.getAudioTracks) {
                            hasAudio = el.srcObject.getAudioTracks().length > 0;
                        }
                        return hasSource && !el.paused && hasAudio;
                    });
                });
            }, { message: message, timeout: 30000 }).toBe(shouldBePresent);
        };

        // --- Step 1: User 1 Mic ON (Sends Applause) ---
        console.log("User 1 (User3) turning on mic - Playing Applause...");
        await roomPage1.unlockMicButton.click();
        await expect(roomPage1.lockMicButton).toBeVisible();

        // Verify User 2 receives audio (Applause)
        await checkAudio(page2, 'User 2 receives applause from User 1');
        await page1.waitForTimeout(10000);

        // --- Step 2: User 1 Mic OFF ---
        await roomPage1.lockMicButton.click();
        await checkAudio(page2, 'User 2 audio stopped', false);

        // --- Step 3: User 2 Mic ON (Sends "Okay" sound) ---
        console.log("User 2 turning on mic - Playing 'Okay' sound...");
        await roomPage2.unlockMicButton.click();

        // Verify User 1 receives audio ("Okay")
        await checkAudio(page1, 'User 1 receives "Okay" audio from User 2');
        await page2.waitForTimeout(10000);

        // --- Step 4: User 2 Mic OFF ---
        await roomPage2.lockMicButton.click();
        await checkAudio(page1, 'User 1 audio stopped', false);

        // --- Step 5: Both Mic ON & Bidirectional Audio ---
        console.log("Both Mics ON - Verifying Bidirectional Audio...");
        await roomPage1.unlockMicButton.click();
        await roomPage2.unlockMicButton.click();

        // Verify bidirectional audio receipt
        await checkAudio(page1, 'User 1 receives User 2 audio ("Okay")');
        await checkAudio(page2, 'User 2 receives User 1 audio (Applause)');

        await page1.waitForTimeout(10000);

        // Cleanup: Turn off mics before next test
        await roomPage1.lockMicButton.click();
        await roomPage2.lockMicButton.click();
    });
});

/**
 * Camera/Video Interactions Test Suite
 */
test.describe('Camera Interactions', () => {

    // Helper: Check Cam Indicator with Screenshot on Failure
    const checkCam = async (page, username, shouldBeVisible = true, observerName = 'User') => {
        try {
            if (shouldBeVisible) {
                await expect(page.userCamIndicator(username)).toBeVisible({ timeout: 10000 });
            } else {
                await expect(page.userCamIndicator(username)).toBeHidden({ timeout: 10000 });
            }
        } catch (error) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            console.error(`Cam check failed for ${username} on ${observerName} view. Taking screenshot...`);
            await page.page.screenshot({ path: `tests/screenshots/failure_cam_${username}_${timestamp}.png`, fullPage: true });
            throw error;
        }
    };

    test('TC 2.1 | Camera Icon Verification', async () => {
        // --- Step 0: Initial Verification (Cams OFF) ---
        // Commented out as per user's modification

        // --- Step 1: User 1 Opens Webcam ---
        await roomPage1.openWebcam();

        // Verify Indicators
        await checkCam(roomPage1, user1Name, true, 'User 1');
        await checkCam(roomPage2, user1Name, true, 'User 2');

        // --- Step 2: User 1 Stops Stream ---
        await roomPage1.closeWebcam();
        await checkCam(roomPage1, user1Name, false, 'User 1');
        await checkCam(roomPage2, user1Name, false, 'User 2');

        // --- Step 3: User 2 Opens Webcam ---
        await roomPage2.openWebcam();

        // Verify Indicators
        await checkCam(roomPage2, user2Name, true, 'User 2');
        await checkCam(roomPage1, user2Name, true, 'User 1');

        // --- Step 4: User 1 Opens Webcam Again (Both ON) ---
        await roomPage1.openWebcam();

        // Verify All Indicators
        await checkCam(roomPage1, user1Name, true, 'User 1');
        await checkCam(roomPage1, user2Name, true, 'User 1');
        await checkCam(roomPage2, user1Name, true, 'User 2');
        await checkCam(roomPage2, user2Name, true, 'User 2');

        // --- Step 5: Both Close ---
        await roomPage1.closeWebcam();
        await roomPage2.closeWebcam();

        // Final State Check
        await checkCam(roomPage1, user1Name, false, 'User 1');
        await checkCam(roomPage1, user2Name, false, 'User 1');
    });

    test('TC 2.2 | Video Stream Verification', async () => {
        const checkVideo = async (page, message, shouldBePresent = true) => {
            const startTime = Date.now();
            try {
                await expect.poll(async () => {
                    return await page.evaluate(() => {
                        const els = Array.from(document.querySelectorAll('video'));
                        return els.some(el => {
                            const hasSource = (el.srcObject != null && el.srcObject.active) || el.src.length > 0;
                            let hasVideoTracks = false;
                            if (el.srcObject && el.srcObject.getVideoTracks) {
                                hasVideoTracks = el.srcObject.getVideoTracks().length > 0;
                            }
                            // Added check for videoWidth as a backup for stream readiness
                            return hasSource && !el.paused && (hasVideoTracks || el.videoWidth > 0);
                        });
                    });
                }, {
                    message: message,
                    timeout: 40000 // Increased timeout for slower network connections
                }).toBe(shouldBePresent);

                if (shouldBePresent) {
                    const delay = (Date.now() - startTime) / 1000;
                    console.log(`[STREAM DELAY] ${message}: ${delay.toFixed(2)}s`);
                }
            } catch (error) {
                const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
                console.error(`Video verification failed: ${message}. Taking screenshot...`);
                await page.screenshot({ path: `tests/screenshots/failure_video_${timestamp}.png`, fullPage: true });
                throw error;
            }
        };

        // --- Step 1: User 1 Streams -> User 2 Verifies ---
        await roomPage1.openWebcam();
        console.log("User 1 opened webcam. Waiting 5s for signaling...");
        await page1.waitForTimeout(5000); // Give time for signaling/socket to reach other user

        // Verify Video Stream - Check for either "Open Cams" or "Close Cams"
        await expect(roomPage2.openCamsButton.or(roomPage2.closeCamsButton)).toBeVisible({ timeout: 15000 });
        await roomPage2.openRemoteStream();
        await checkVideo(page2, 'Step 1: User 2 sees User 1 stream', true);

        // Play for 15 seconds
        console.log("Playing User 1 Cam for 15 seconds...");
        await page1.waitForTimeout(15000);
        await checkVideo(page2, 'Step 1: User 2 still sees User 1 stream after 15s', true);

        // --- Step 2: User 1 Stops Stream -> Disappears for User 2 ---
        await roomPage1.closeWebcam();
        await page1.waitForTimeout(2000);
        await checkVideo(page2, 'Step 2: User 1 stream disappears', false);

        // --- Step 3: User 2 Streams -> User 1 Verifies ---
        await roomPage2.openWebcam();
        console.log("User 2 opened webcam. Waiting 5s for signaling...");
        await page2.waitForTimeout(5000);

        await expect(roomPage1.openCamsButton.or(roomPage1.closeCamsButton)).toBeVisible({ timeout: 15000 });
        await roomPage1.openRemoteStream();
        await checkVideo(page1, 'Step 3: User 1 sees User 2 stream', true);

        // Play for 10 seconds
        console.log("Playing User 2 Cam for 10 seconds...");
        await page1.waitForTimeout(10000);
        await checkVideo(page1, 'Step 3: User 1 still sees User 2 stream after 10s', true);

        // --- Step 4: User 1 Streams Again -> Both Enabled ---
        await roomPage1.openWebcam();
        console.log("User 1 (Alice) opened webcam. Now both will ensure they are watching each other...");
        await page1.waitForTimeout(5000);

        // User 1 (Alice) ensures they are enable/watching User 2's stream
        console.log("User 1 (Alice) enabling/verifying User 2 stream...");
        await roomPage1.openRemoteStream();

        // User 2 (erintester) must click "Open Cams" to see User 1, while User 2 is already streaming
        console.log("User 2 (erintester) enabling/verifying User 1 stream...");
        await expect(roomPage2.openCamsButton.or(roomPage2.closeCamsButton)).toBeVisible({ timeout: 15000 });
        await roomPage2.openRemoteStream();

        // Verify Both see each other
        await checkVideo(page2, 'Step 4: User 2 (erintester) sees User 1 (Alice) stream (Both ON)', true);
        await checkVideo(page1, 'Step 4: User 1 (Alice) sees User 2 (erintester) stream (Both ON)', true);

        // Play video/audio for 15 seconds
        console.log("Both Cams ON - Playing for 15 seconds...");
        await page1.waitForTimeout(15000);

        // --- Step 5: Both Close -> Disappear ---
        await roomPage1.closeWebcam();
        await roomPage2.closeWebcam();

        await checkVideo(page1, 'Step 5: Streams disappeared for User 1', false);
        await checkVideo(page2, 'Step 5: Streams disappeared for User 2', false);
    });
});

/**
 * Messaging Test Suite
 */
test.describe('Messaging', () => {

    test.beforeAll(async () => {
        console.log("\n[--- MESSAGING DESCRIBE: BEFORE ALL ---]");
        // We stay in the room inherited from the global setup to keep the room alive.
        console.log("BEFORE ALL: Messaging suite starting. Maintaining existing room state.");
    });


    test.afterEach(async ({ }, testInfo) => {
        console.log(`\n[--- MESSAGING DESCRIBE: AFTER --- Test: ${testInfo.title}]`);
    });

    test.afterAll(async () => {
        console.log("\n[--- MESSAGING DESCRIBE: AFTER ALL ---]");
        console.log("AFTER ALL: Messaging suite finished.");
    });

    test('TC#3.1 | verify that 2 simple users can send messages in a room', async () => {
        // Redundant exit/join logic removed as it's now in beforeEach
        console.log("TC#3.1: Starting test with both users joined as simple users...");

        const msg1_U1 = "First single message from User 1";
        const msg1_U2 = "First single message from User 2";

        // 2. Send single messages and verify each way
        console.log("TC#3.1: Exchanging single messages...");
        await roomPage1.sendMessage(msg1_U1);
        await expect(roomPage2.textMessages.filter({ hasText: msg1_U1 }).last()).toBeVisible({ timeout: 15000 });

        await roomPage2.sendMessage(msg1_U2);
        await expect(roomPage1.textMessages.filter({ hasText: msg1_U2 }).last()).toBeVisible({ timeout: 15000 });

        // 3. Send 2 messages from each user with human-like delay
        const msg2a_U1 = "User 1 multi-message part A";
        const msg2b_U1 = "User 1 multi-message part B";

        console.log("Sending double messages from User 1 with delay...");
        await roomPage1.sendMessage(msg2a_U1);
        await page1.waitForTimeout(2000); // Human typing delay
        await roomPage1.sendMessage(msg2b_U1);

        await expect(roomPage2.textMessages.filter({ hasText: msg2a_U1 }).last()).toBeVisible({ timeout: 15000 });
        await expect(roomPage2.textMessages.filter({ hasText: msg2b_U1 }).last()).toBeVisible({ timeout: 15000 });

        const msg2a_U2 = "User 2 multi-message part A";
        const msg2b_U2 = "User 2 multi-message part B";

        console.log("Sending double messages from User 2 with delay...");
        await roomPage2.sendMessage(msg2a_U2);
        await page2.waitForTimeout(2000); // Human typing delay
        await roomPage2.sendMessage(msg2b_U2);

        await expect(roomPage1.textMessages.filter({ hasText: msg2a_U2 }).last()).toBeVisible({ timeout: 15000 });
        await expect(roomPage1.textMessages.filter({ hasText: msg2b_U2 }).last()).toBeVisible({ timeout: 15000 });

        console.log("Finished exchange of single and double messages.");

    });

    test('TC#3.2 | Verify that Admin can send messages in the room', async () => {
        await roomPage1.exitRoom();
        await page1.goto('/dashboard');
        await dashboardPage1.joinRoomAsAdmin(roomOwner, roomData.lockedRoom.AdminCode);
        const User3Msg = "User3 (Owner) message from Alice";
        await roomPage1.sendMessage(User3Msg);
        await expect(roomPage2.textMessages.filter({ hasText: User3Msg }).last()).toBeVisible({ timeout: 10000 });
    });

    test('TC#3.3 | Verify that After leaving and joining the room again the previous chat disappears', async () => {
        const { category, name, lockWord } = roomData.lockedRoom;
        const msg = `Message to be cleared upon exit ${Math.random()}`;

        await roomPage1.exitRoom();
        await page1.goto('/dashboard');
        await dashboardPage1.goToGroups();
        await groupsPage1.joinRoom(category, name, lockWord);
        await roomPage2.sendMessage(msg);
        await expect(roomPage1.textMessages.filter({ hasText: msg }).last()).toBeVisible({ timeout: 10000 });

        await roomPage2.exitRoom();
        await dashboardPage2.goToGroups();
        await groupsPage2.joinRoom(category, name, lockWord);

        // Verify the SPECIFIC message is gone for User 2
        await expect(roomPage2.textMessages.filter({ hasText: msg })).toHaveCount(0);
        console.log("Verified that the specific message is no longer present after re-join.");
    });

    test('TC#3.4 | Verify that when user navigate back to dashboard (Don\'t exit the room) and come back to the same room the messages does not disappear', async () => {
        const { category, name, lockWord } = roomData.lockedRoom;
        const persistMsg = "Persistence Test Message";

        await roomPage2.sendMessage(persistMsg);

        await page2.goto('/dashboard', { waitUntil: 'load' });
        await page2.waitForTimeout(2000);

        await dashboardPage2.goToGroups();
        await groupsPage2.joinBackAlreadyJoinedRoom(category, name);

        await expect(roomPage2.textMessages.filter({ hasText: persistMsg }).last()).toBeVisible({ timeout: 15000 });
    });

    test('TC#3.5 | Verify that when a user Switch/does not exit but navigate to dashboard His name retains in the user list and when he exists his username disappears from the room', async () => {
        const { category, name } = roomData.lockedRoom;

        await expect(roomPage1.userInList(user2Name)).toBeVisible();

        await page2.goto('/dashboard');
        await page2.waitForTimeout(4000);
        await expect(roomPage1.userInList(user2Name)).toBeVisible();

        await dashboardPage2.goToGroups();
        await groupsPage2.joinBackAlreadyJoinedRoom(category, name);
        await roomPage2.exitRoom();
        await expect(roomPage1.userInList(user2Name)).toBeHidden({ timeout: 15000 });
    });

    test('TC#3.6 | when one user directly logs out while in room, verify that he is automatically removed from the room', async () => {
        await expect(roomPage1.userInList(user2Name)).toBeVisible();
        await roomPage2.logout();
        await expect(roomPage1.userInList(user2Name)).toBeHidden({ timeout: 15000 });

        // Restore login for next tests if any
        await loginPage2.navigate();
        await loginPage2.login(loginCredentials.User2);
        await page2.waitForURL('**/dashboard');
    });

    test('TC#3.7 | Verify that user can open emoji modal and send emojis', async () => {
        console.log("TC#3.7: Testing emoji modal and sending emoji...");

        // modal does not fully appear so temperoraly zooming out for the modal to fully appear
        await page1.evaluate(() => document.body.style.zoom = '80%');

        // Step 1: Click emoji/sticker icon to open modal
        await roomPage1.clickEmojiIcon();

        // Step 2: Verify modal is open
        await roomPage1.verifyEmojiModalOpen();

        // Step 3: Verify emoji tab is active by default (optional explicit check)
        await expect(roomPage1.emojiTab).toHaveClass(/active/);
        console.log("Emoji tab is active by default.");

        // Step 4: Select and send an emoji
        await roomPage1.selectEmoji('grinning');
        await roomPage1.sendButton.click();

        // Step 5: Verify message appears
        const lastMsg = await roomPage1.getLastMessage();
        await expect(lastMsg).toBeVisible({ timeout: 10000 });

        console.log("TC#3.7: Emoji sent successfully!");
    });

    test('TC#3.8 | Verify Sticker/SVGA sending and receiving', async () => {
        const { diamondProposal } = roomData.svgaData;
        const { category, name, lockWord } = roomData.lockedRoom;

        console.log(`\n=== Starting SVGA Test: ${diamondProposal.name} ===`);

        // 0. Switch User 2 to CaraTest for SVGA testing
        console.log("Step 0: Logging out DanTest and logging in as CaraTest...");
        await roomPage2.logout();
        await loginPage2.navigate();
        await loginPage2.login(loginCredentials.User4);
        await page2.waitForURL('**/dashboard', { timeout: 30000 });

        // Join room as CaraTest
        console.log("CaraTest joining room...");
        await dashboardPage2.goToGroups();
        await groupsPage2.joinRoom(category, name, lockWord);
        await expect(roomPage2.roomHeading(name)).toBeVisible({ timeout: 30000 });

        // === STEP 1: CaraTest (User2) opens stickers panel and sends Diamond Proposal ===
        console.log(`\nStep 1: CaraTest opening stickers panel...`);
        await page2.waitForTimeout(2000);
        // modal does not fully appear so temperoraly zooming out for the modal to fully appear
        await page2.evaluate(() => document.body.style.zoom = '75%');
        await page2.waitForTimeout(2000);
        // 1a: Click emoji/sticker icon (opens modal with emoji tab by default)
        await roomPage2.clickEmojiIcon();
        console.log("  ✓ Emoji/Sticker modal opened");

        // 1b: Switch to stickers tab
        await roomPage2.clickStickersTab();
        console.log("  ✓ Stickers tab activated");

        // 1c: Select and send Diamond Proposal SVGA
        console.log(`  → Sending ${diamondProposal.name}...`);
        await roomPage2.sendSVGA(diamondProposal.name);
        console.log(`  ✓ ${diamondProposal.name} sent and overlay appeared`);

        // === STEP 2: Verify animation appears on both sides ===
        console.log("Step 2: Verifying SVGA animation on both users...");
        await roomPage1.verifySVGAAnimation(); // AliceOwner (receiver) sees animation
        await roomPage2.verifySVGAAnimation(); // CaraTest (sender) sees animation

        // === STEP 3: Verify audio toggle and source (on sender side) ===
        console.log("Step 3: Verifying audio toggle and source...");
        await roomPage2.verifySVGAAudioToggle(); // Audio toggle should be visible
        await roomPage2.verifySVGAAudio(diamondProposal.audioSrc); // Verify correct audio source

        // === STEP 4: CRITICAL - Verify replay permissions ===
        console.log("Step 4: Verifying replay permissions (CRITICAL)...");
        console.log("  → Sender (CaraTest) should be able to REPLAY");
        console.log("  → Receiver (AliceOwner) should only see AUTOMATIC playback, NO replay");

        await roomPage2.senderCanReplaySVGA(); // Sender CAN replay
        await roomPage1.receiverCannotReplaySVGA(); // Receiver CANNOT replay (automatic playback only)

        // === STEP 5: Close SVGA overlay ===
        console.log("Step 5: Closing SVGA overlay...");
        await roomPage2.closeSVGA();

        console.log(`\n✅ ${diamondProposal.name} SVGA test completed successfully!`);
        console.log("Summary:");
        console.log("  ✓ Animation verified on both sides");
        console.log("  ✓ Audio toggle and source verified");
        console.log("  ✓ Replay permissions: Sender can replay, Receiver automatic only");
        console.log("  ✓ SVGA closed successfully");

        // 6. Keep CaraTest logged in (no switch back)
        // This allows for future SVGA tests to continue with the same user
    });
});