import { chromium, expect, test } from '@playwright/test';
import { DashboardPage } from '../pages/DashboardPage';
import { GroupsPage } from '../pages/GroupsPage';
import { LoginPage } from '../pages/LoginPage';
import { RoomPage } from '../pages/RoomPage';
import { loginCredentials } from '../data/loginCredentials';
import { roomData } from '../data/roomData';
import {
    formatSample,
    installRtcProbe,
    installSyntheticDisplaySource,
    sampleInboundVideo,
    sampleVideoPlayback,
    waitForFirstFrame,
    waitForStreamRampUp
} from '../utils/streamMetrics';

/**
 * Live Games — screen share health
 *
 * One published SOLO match, one streamer, one watcher, three questions:
 *
 *   SQ-001  Speed      how long from GO LIVE to a frame on the watcher's screen
 *   SQ-002  Quality    resolution, bitrate, frame rate and packet loss received
 *   SQ-003  Smoothness dropped frames, freezes, and whether playback keeps up
 *
 * The streamer's screen source is synthetic (an animated canvas at a fixed
 * resolution and frame rate) so the numbers describe the delivery pipeline
 * rather than whatever happened to be on the desktop. Every sample is logged,
 * so a threshold failure comes with the measurement that caused it.
 */

const ADMIN_ACCOUNT = loginCredentials.User1;
const STREAMER_ACCOUNT = loginCredentials.User3;
const WATCHER_ACCOUNT = loginCredentials.User2;
const { gameName: GAME_NAME, streamQualityTitlePrefix, streamThresholds } = roomData.liveGames;

const SOURCE = { width: 1280, height: 720, fps: 30 };

test.setTimeout(300000);
test.describe.configure({ mode: 'serial', retries: 0 });

const safeExecution = async (fn, errorMessage = 'Operation failed') => {
    try {
        await fn();
    } catch (error) {
        console.error(`[SafeExecution] ${errorMessage}:`, error.message);
    }
};

test.describe('Live Games — stream quality', () => {
    let browser;
    let contexts = [];
    let watcherPage;
    /** @type {RoomPage} */ let adminRoom;
    /** @type {RoomPage} */ let streamerRoom;
    /** @type {RoomPage} */ let watcherRoom;

    /** GO LIVE → first frame on the watcher, measured in SQ-001. */
    let startupMs = null;

    test.beforeAll(async () => {
        const { category, name, lockWord, roomOwner, AdminCode } = roomData.lockedRoom;

        console.log('\n========== LAUNCHING BROWSER FOR STREAM QUALITY TESTS ==========');

        browser = await chromium.launch({
            args: [
                '--use-fake-ui-for-media-stream',
                '--use-fake-device-for-media-stream',
                '--autoplay-policy=no-user-gesture-required',
                '--auto-select-desktop-capture-source=Entire screen'
            ],
            headless: !!process.env.CI
        });

        contexts = await Promise.all(
            Array.from({ length: 3 }).map(() =>
                browser.newContext({
                    permissions: ['microphone', 'camera'],
                    viewport: { width: 1280, height: 720 }
                })
            )
        );

        // Probes must be installed before the first navigation.
        await Promise.all(contexts.map(context => installRtcProbe(context)));
        await Promise.all(contexts.map(context => installSyntheticDisplaySource(context, SOURCE)));

        const pages = await Promise.all(contexts.map(context => context.newPage()));
        watcherPage = pages[2];

        const accounts = [ADMIN_ACCOUNT, STREAMER_ACCOUNT, WATCHER_ACCOUNT];
        const dashboards = pages.map(page => new DashboardPage(page));
        const groups = pages.map(page => new GroupsPage(page));
        [adminRoom, streamerRoom, watcherRoom] = pages.map(page => new RoomPage(page));

        await Promise.all(pages.map((page, index) => login(page, dashboards[index], accounts[index])));

        await dashboards[0].joinRoomAsAdmin(roomOwner, AdminCode);
        await expect(adminRoom.roomHeading(name)).toBeVisible({ timeout: 60000 });

        await Promise.all([1, 2].map(async (index) => {
            await dashboards[index].goToGroups();
            await groups[index].joinRoom(category, name, lockWord);
        }));
        await expect(streamerRoom.roomHeading(name)).toBeVisible({ timeout: 60000 });
        await expect(watcherRoom.roomHeading(name)).toBeVisible({ timeout: 60000 });

        console.log('\nPublishing a SOLO match with the streamer as Player A...');
        await adminRoom.openLiveGamesAsAdmin();
        await adminRoom.createSoloCompetition(
            `${streamQualityTitlePrefix} ${Date.now()}`,
            GAME_NAME
        );
        await adminRoom.assignSoloStreamer(STREAMER_ACCOUNT.nickname);

        // The watcher dismisses the modal so the lobby (and its video) renders
        // above the chat, which is where a real viewer watches from.
        await watcherRoom.openLiveGames();
        await safeExecution(() => watcherRoom.closeAndWatchLobby(), 'watcher dismiss modal');

        console.log('========== SETUP COMPLETE ==========\n');
    });

    test.afterAll(async () => {
        await safeExecution(async () => {
            await streamerRoom?.cleanUpLiveGames();
            await adminRoom?.cleanUpLiveGames();
            await watcherRoom?.closeLiveGames();
        }, 'Stream quality cleanup failed');

        await Promise.allSettled(contexts.map(context => context?.close()));
        await browser?.close();
    });

    // ═════════════════════════════════════════════════════════════════════════

    test('SQ-001 | stream reaches the watcher quickly after GO LIVE', async () => {
        await streamerRoom.verifyStreamerControls();

        const goLiveAt = Date.now();
        await streamerRoom.startScreenShare();
        const shareAcknowledgedMs = Date.now() - goLiveAt;

        startupMs = await waitForFirstFrame(watcherPage, streamThresholds.maxStartupMs + 15000)
            .then(elapsed => shareAcknowledgedMs + elapsed);

        console.log(`[SQ-001] share accepted in ${shareAcknowledgedMs}ms, first frame at ${startupMs}ms`);

        expect(startupMs, 'GO LIVE → first frame on the watcher')
            .toBeLessThan(streamThresholds.maxStartupMs);
    });

    test('SQ-002 | received picture holds resolution, bitrate and frame rate', async () => {
        // WebRTC starts small and scales up; judging quality before the encoder
        // settles measures the ramp, not the stream.
        const rampUp = await waitForStreamRampUp(watcherPage, {
            minWidth: streamThresholds.minWidth,
            timeoutMs: streamThresholds.rampUpTimeoutMs
        });
        console.log(`[SQ-002] ramp-up: ${rampUp.width}px after ${rampUp.waitedMs}ms (target reached: ${rampUp.reachedTarget})`);

        const transport = await sampleInboundVideo(watcherPage, streamThresholds.sampleWindowMs);
        console.log(`[SQ-002] ${formatSample('inbound', transport)}`);

        expect(transport, 'watcher has no inbound video stream').not.toBeNull();

        expect(transport.width, 'received frame width').toBeGreaterThanOrEqual(streamThresholds.minWidth);
        expect(transport.fps, 'decoded frames per second').toBeGreaterThanOrEqual(streamThresholds.minFps);
        expect(transport.bitrateKbps, 'received bitrate (kbps)')
            .toBeGreaterThanOrEqual(streamThresholds.minBitrateKbps);
        expect(transport.packetLossRatio, 'packet loss ratio')
            .toBeLessThanOrEqual(streamThresholds.maxPacketLossRatio);

        // The synthetic source is 16:9 — a squashed aspect ratio means the
        // pipeline re-scaled the picture incorrectly.
        const aspectRatio = transport.width / transport.height;
        expect(aspectRatio, 'aspect ratio of the received picture').toBeGreaterThan(1.3);
        expect(aspectRatio, 'aspect ratio of the received picture').toBeLessThan(2.1);
    });

    test('SQ-003 | playback is smooth — no stutter, freezes or drift', async () => {
        const [transport, playback] = await Promise.all([
            sampleInboundVideo(watcherPage, streamThresholds.sampleWindowMs),
            sampleVideoPlayback(watcherPage, streamThresholds.sampleWindowMs)
        ]);

        console.log(`[SQ-003] ${formatSample('inbound', transport)}`);
        console.log(`[SQ-003] ${formatSample('playback', playback)}`);

        expect(playback, 'no playing video element on the watcher page').not.toBeNull();

        // What the transport reported.
        expect(transport.freezeMs, 'total freeze time (ms)')
            .toBeLessThanOrEqual(streamThresholds.maxFreezeMs);
        expect(transport.frameDropRatio, 'frames dropped by the decoder')
            .toBeLessThanOrEqual(streamThresholds.maxDroppedFrameRatio);

        // What the viewer actually saw.
        expect(playback.droppedRatio, 'frames dropped before paint')
            .toBeLessThanOrEqual(streamThresholds.maxDroppedFrameRatio);
        expect(playback.fps, 'painted frames per second')
            .toBeGreaterThanOrEqual(streamThresholds.minFps);
        expect(playback.playbackRatio, 'playhead advance vs wall clock')
            .toBeGreaterThanOrEqual(streamThresholds.minPlaybackRatio);
        expect(playback.stalls, 'stall/waiting events during the sample').toBeLessThanOrEqual(1);
    });

    test('SQ-004 | ending the share tears the stream down for the watcher', async () => {
        await streamerRoom.endScreenShare();

        await expect(watcherRoom.screenShareActivePill).toHaveCount(0, { timeout: 30000 });

        // Nothing should keep decoding once the share is over.
        const residual = await sampleInboundVideo(watcherPage, 4000);
        console.log(`[SQ-004] ${formatSample('residual', residual)}`);
        if (residual) {
            expect(residual.fps, 'decoded fps after END SCREEN SHARE').toBeLessThan(1);
        }
    });
});

/**
 * Logs a user in from the configured baseURL and waits for the dashboard.
 * @param {import('@playwright/test').Page} page
 * @param {DashboardPage} dashboardPage
 * @param {{nickname: string, password: string}} credentials
 */
async function login(page, dashboardPage, credentials) {
    const loginPage = new LoginPage(page);
    await loginPage.navigate();
    await loginPage.acceptCookies().catch(() => { });
    await loginPage.login(credentials);
    await dashboardPage.waitForDashboard();
}
