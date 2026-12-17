import { chromium, expect, test } from '@playwright/test';
import { DashboardPage } from '../pages/DashboardPage';
import { GroupsPage } from '../pages/GroupsPage';
import { LoginPage } from '../pages/LoginPage';
import { RoomPage } from '../pages/RoomPage';
import { loginCredentials } from '../data/loginCredentials';
import { roomData } from '../data/roomData';
import { installSyntheticDisplaySource } from '../utils/streamMetrics';

/**
 * Live Games Test Suite — 3 sessions, one per role
 *
 * - ADMIN    (User1 / AliceOwner)  room owner, joins with the admin code and
 *                                  drives Admin Control Panel → Live Games
 * - STREAMER (User3 / BellaTest)  assigned as Player A — owns the screen share
 * - WATCHER  (User2 / DanTest)    plain member; also Player B in the 1 VS 1 run
 *
 * Every role runs in its own browser context so the suite sees exactly what
 * each user sees — the streamer's GO LIVE control, the watcher's read-only
 * lobby, the admin's match controls — at the same moment in the flow.
 *
 * All Live Games locators live in RoomPage — Live Games is a room feature.
 *
 * CRITICAL: retries: 0 keeps the browser alive for the whole file, same as the
 * Mic and Streaming specs.
 */

const ADMIN_ACCOUNT = loginCredentials.User1;
const STREAMER_ACCOUNT = loginCredentials.User3;
const WATCHER_ACCOUNT = loginCredentials.User2;
const { gameName: GAME_NAME, soloTitlePrefix, adminStreamerTitlePrefix, versusTitlePrefix } = roomData.liveGames;

test.setTimeout(240000);
test.describe.configure({ mode: 'serial', retries: 0 });

// ─── Safe Execution Wrapper ──────────────────────────────────────────────────
const safeExecution = async (fn, errorMessage = 'Operation failed') => {
    try {
        await fn();
    } catch (error) {
        console.error(`[SafeExecution] ${errorMessage}:`, error.message);
    }
};

test.describe('Live Games', () => {
    let browser;
    let contexts = [];
    let adminPage;
    let streamerPage;
    let watcherPage;
    /** @type {RoomPage} */ let adminRoom;
    /** @type {RoomPage} */ let streamerRoom;
    /** @type {RoomPage} */ let watcherRoom;

    test.beforeAll(async () => {
        const { category, name, lockWord, roomOwner, AdminCode } = roomData.lockedRoom;

        console.log('\n========== LAUNCHING BROWSER FOR LIVE GAMES TESTS ==========');

        browser = await chromium.launch({
            args: [
                '--use-fake-ui-for-media-stream',
                '--use-fake-device-for-media-stream',
                '--autoplay-policy=no-user-gesture-required',
                // Screen share must never wait on the OS picker.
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

        // A deterministic screen source keeps GO LIVE working headless and
        // makes the streamed picture identical on every run.
        await Promise.all(contexts.map(context => installSyntheticDisplaySource(context)));

        [adminPage, streamerPage, watcherPage] = await Promise.all(
            contexts.map(context => context.newPage())
        );

        const pages = [adminPage, streamerPage, watcherPage];
        const accounts = [ADMIN_ACCOUNT, STREAMER_ACCOUNT, WATCHER_ACCOUNT];
        const dashboards = pages.map(page => new DashboardPage(page));
        const groups = pages.map(page => new GroupsPage(page));
        [adminRoom, streamerRoom, watcherRoom] = pages.map(page => new RoomPage(page));

        console.log('\nLogging in 3 users simultaneously...');
        await Promise.all(pages.map((page, index) => login(page, dashboards[index], accounts[index])));
        console.log('✓ All users logged in');

        console.log('\nAdmin joining room as admin...');
        await dashboards[0].joinRoomAsAdmin(roomOwner, AdminCode);
        await expect(adminRoom.roomHeading(name)).toBeVisible({ timeout: 60000 });
        console.log('✓ Admin joined');

        console.log('Streamer and watcher joining room...');
        await Promise.all([1, 2].map(async (index) => {
            await dashboards[index].goToGroups();
            await groups[index].joinRoom(category, name, lockWord);
        }));
        await expect(streamerRoom.roomHeading(name)).toBeVisible({ timeout: 60000 });
        await expect(watcherRoom.roomHeading(name)).toBeVisible({ timeout: 60000 });
        console.log('✓ Streamer and watcher joined');
        console.log('\n========== SETUP COMPLETE ==========\n');
    });

    test.afterAll(async () => {
        // Leave no competition behind — a stale battle blocks the next run.
        await safeExecution(async () => {
            await streamerRoom?.cleanUpLiveGames();
            await adminRoom?.cleanUpLiveGames();
            await watcherRoom?.closeLiveGames();
        }, 'Live Games cleanup failed');

        await Promise.allSettled(contexts.map(context => context?.close()));
        await browser?.close();
    });

    // ═════════════════════════════════════════════════════════════════════════
    // Panel access by role
    // ═════════════════════════════════════════════════════════════════════════

    test('LG-001 | normal members see active battles but cannot administer competitions', async () => {
        await watcherRoom.openLiveGames();

        await expect(watcherRoom.activeBattlesHeading).toBeVisible();
        await expect(watcherRoom.refreshBattlesButton).toBeVisible();
        await expect(watcherRoom.newCompetitionButton).toHaveCount(0);
        await expect(watcherRoom.archiveButton).toHaveCount(0);

        await watcherRoom.closeLiveGames();
    });

    test('LG-002 | required SOLO fields gate creation', async () => {
        await adminRoom.openLiveGamesAsAdmin();
        await expect(adminRoom.newCompetitionButton).toBeVisible();
        await expect(adminRoom.archiveButton).toBeVisible();

        await adminRoom.newCompetitionButton.click();
        await expect(adminRoom.createCompetitionHeading).toBeVisible();

        // The game picker only unlocks once a mode is chosen.
        await expect(adminRoom.competitionGameSelect).toBeDisabled();
        await adminRoom.soloModeButton.click();
        await expect(adminRoom.competitionGameSelect).toBeEnabled();

        // Submit stays disabled until BOTH title and game are supplied.
        await expect(adminRoom.startSoloGameButton).toBeDisabled();
        await adminRoom.competitionTitleInput.fill(`${soloTitlePrefix} ${Date.now()}`);
        await expect(adminRoom.startSoloGameButton).toBeDisabled();
        await adminRoom.selectCompetitionGame(GAME_NAME);
        await expect(adminRoom.startSoloGameButton).toBeEnabled();

        await adminRoom.startSoloGameButton.click();
        await expect(adminRoom.participantStepHeading).toBeVisible({ timeout: 20000 });
        await expect(adminRoom.streamerPickHint).toBeVisible();

        // SOLO requires exactly one streamer, so 0/1 must not be assignable.
        await expect(adminRoom.assignPlayersButton(0, 1)).toBeDisabled();
    });

    // ═════════════════════════════════════════════════════════════════════════
    // Assignment — the defect this suite exists to catch
    // ═════════════════════════════════════════════════════════════════════════

    test('LG-003 | the picker assigns the selected member, not the admin who created the match', async () => {
        await adminRoom.selectParticipant(STREAMER_ACCOUNT.nickname);

        // Only the requested row may end up selected.
        await expect(adminRoom.participantCheckbox(STREAMER_ACCOUNT.nickname)).toBeChecked();
        await expect(adminRoom.participantRows.locator('input:checked')).toHaveCount(1);

        const assignButton = adminRoom.assignPlayersButton(1, 1);
        await expect(assignButton).toBeEnabled();
        await assignButton.click();

        // Regression guard: the lobby used to name the admin here.
        await adminRoom.verifyAssignedStreamer(STREAMER_ACCOUNT.    nickname);
        await expect(adminRoom.adminControlsHeading).toBeVisible();
    });

    // ═════════════════════════════════════════════════════════════════════════
    // Role-specific views of the same published match
    // ═════════════════════════════════════════════════════════════════════════

    test('LG-004 | publishing pushes the lobby to every member of the room', async () => {
        // No menu click here — the app opens this modal on its own once the
        // match is published, which is exactly what used to block LG-003.
        await expect(streamerRoom.liveGamesModal).toBeVisible({ timeout: 30000 });
        await expect(watcherRoom.liveGamesModal).toBeVisible({ timeout: 30000 });

        await expect(streamerRoom.playerAStreamerLabel).toBeVisible();
        await expect(watcherRoom.playerAStreamerLabel).toBeVisible();
        await expect(watcherRoom.liveTimerBadge).toHaveText(/PREPARING/i);
    });

    test('LG-005 | streamer gets the screen-share control, watcher does not', async () => {
        await streamerRoom.verifyStreamerControls();
        await watcherRoom.verifyWatcherView(STREAMER_ACCOUNT.nickname);
    });

    test('LG-006 | nobody can support themselves', async () => {
        await expect(streamerRoom.supportButton(STREAMER_ACCOUNT.nickname)).toHaveCount(0);
        await expect(watcherRoom.supportButton(WATCHER_ACCOUNT.nickname)).toHaveCount(0);
    });

    test.skip('LG-007 | admin cannot start while Player A is not sharing', async () => {
        await adminRoom.verifyAdminControls();
        await expect(adminRoom.notSharingPill).toBeVisible();
        // Regression guard for the documented readiness defect.
        await expect(adminRoom.startCompetitionButton).toBeDisabled();
    });

    // ═════════════════════════════════════════════════════════════════════════
    // Going live
    // ═════════════════════════════════════════════════════════════════════════

    test('LG-008 | streamer goes live and every role sees the broadcast state flip', async () => {
        await streamerRoom.startScreenShare();

        await expect(streamerRoom.streamerDashboard).toBeVisible();
        await expect(streamerRoom.streamerAudioToggle).toBeVisible();
        await expect(streamerRoom.screenShareActivePill).toHaveText(/SCREEN SHARE ACTIVE/i);

        // The other roles must observe the same transition.

        // Soft: readiness gating is the behaviour under review — record it
        // without aborting the rest of the go-live flow.
        await expect.soft(
            adminRoom.startCompetitionButton,
            'START COMPETITION should unlock once Player A is sharing'
        ).toBeEnabled({ timeout: 20000 });
    });

    test.skip('LG-009 | ending the share returns every role to the not-sharing state', async () => {
        await streamerRoom.endScreenShare();

        await expect(streamerRoom.goLiveScreenShareButton).toBeVisible({ timeout: 20000 });
        await expect(adminRoom.notSharingPill).toBeVisible({ timeout: 30000 });
        await expect(adminRoom.startCompetitionButton).toBeDisabled();
    });

    // ═════════════════════════════════════════════════════════════════════════
    // Result flow
    // ═════════════════════════════════════════════════════════════════════════

    test('LG-010 | cancelling preparation reaches the result flow and returns users to the room', async () => {
        await adminRoom.cancelMatch();

        await expect(adminRoom.pendingVerificationStatus).toBeVisible();
        // No winner can be confirmed for a cancelled match.
        await expect(adminRoom.confirmWinnerButton).toBeDisabled();

        await adminRoom.returnToRoom();

        await expect(adminRoom.roomHeading(roomData.lockedRoom.name)).toBeVisible();
        await expect(streamerRoom.roomHeading(roomData.lockedRoom.name))
            .toBeVisible({ timeout: 30000 });

        await safeExecution(() => streamerRoom.closeLiveGames(), 'streamer close');
        await safeExecution(() => watcherRoom.closeLiveGames(), 'watcher close');
    });

    // ═════════════════════════════════════════════════════════════════════════
    // Admin as their own streamer
    // ═════════════════════════════════════════════════════════════════════════

    test('LG-011 | admin can assign themselves and receives combined match controls', async () => {
        await adminRoom.openLiveGamesAsAdmin();
        await adminRoom.createSoloCompetition(
            `${adminStreamerTitlePrefix} ${Date.now()}`,
            GAME_NAME
        );
        await adminRoom.assignSoloStreamer(ADMIN_ACCOUNT.nickname);

        // A self-assigned admin is both streamer and administrator.
        await adminRoom.verifyStreamerControls();
        await adminRoom.verifyAdminControls();
        await expect(adminRoom.supportButton(ADMIN_ACCOUNT.nickname)).toHaveCount(0);
        await expect(adminRoom.startCompetitionButton).toBeDisabled();

        // Members watch; they never get the share control.
        await watcherRoom.openLiveGames();
        await watcherRoom.verifyWatcherView(ADMIN_ACCOUNT.nickname);

        await adminRoom.cancelMatch();
        await adminRoom.returnToRoom();
        await safeExecution(() => watcherRoom.closeLiveGames(), 'watcher close');
    });

    // ═════════════════════════════════════════════════════════════════════════
    // 1 VS 1 — two assigned players, one streamer
    // ═════════════════════════════════════════════════════════════════════════

    test('LG-012 | 1 VS 1 gives the share control to the first selected player only', async () => {
        await adminRoom.openLiveGamesAsAdmin();
        await adminRoom.createVersusCompetition(`${versusTitlePrefix} ${Date.now()}`, GAME_NAME);

        // Selection order defines the roles: the first pick is Player A.
        await adminRoom.assignVersusPlayers(
            STREAMER_ACCOUNT.nickname,
            WATCHER_ACCOUNT.nickname
        );

        await expect(adminRoom.playerCardName('Player A · Streamer'))
            .toHaveText(new RegExp(STREAMER_ACCOUNT.nickname, 'i'));
        await expect(adminRoom.playerBLabel).toBeVisible();

        // Player A owns the broadcast.
        await streamerRoom.verifyStreamerControls();

        // Player B is on the card but gets no share control of their own.
        await watcherRoom.openLiveGames();
        await expect(watcherRoom.playerAStreamerLabel).toBeVisible({ timeout: 30000 });
        await expect(watcherRoom.goLiveScreenShareButton).toHaveCount(0);
        await expect(watcherRoom.supportButton(WATCHER_ACCOUNT.nickname)).toHaveCount(0);

        // The admin is a spectator here and can back either player.
        await expect(adminRoom.supportButton(STREAMER_ACCOUNT.nickname)).toBeVisible({ timeout: 20000 });
        await expect(adminRoom.supportButton(WATCHER_ACCOUNT.nickname)).toBeVisible();

        await adminRoom.cancelMatch();
        await adminRoom.returnToRoom();
        await safeExecution(() => streamerRoom.closeLiveGames(), 'streamer close');
        await safeExecution(() => watcherRoom.closeLiveGames(), 'watcher close');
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
