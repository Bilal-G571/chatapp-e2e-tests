// ES-15 Live Games, full Solo flow on PRODUCTION: web admin (room owner, saved session) + Android streamer (adb).
// Web user = ESS_WEB_USER (default User1, owner of ESS_ROOM). Android user = whoever is logged in on the phone.
// The Android Live Games screens are not visible to uiautomator, so Android steps are coordinate taps
// (720x1600 test phone, see ess.lg) and Android state is read from `dumpsys media_projection`.
// The web side is the source of truth: stream size/fps, admin panel status, captured media.
// Run: npm run test:essentials:lg
import { chromium, test, expect } from '@playwright/test';
import { Android } from '../utils/android.js';
import { authFile, hasAuth, env } from '../config/env.js';
import { ess } from './config.js';

const a = new Android({ outDir: 'test-results/essentials-android' });
const L = ess.lg;
const title = `LG auto ${ess.tag}`;

test.describe.configure({ mode: 'serial', retries: 0 });
test.setTimeout(5 * 60 * 1000);

let browser, ctx, page, androidNick;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const webShot = (name) => page.screenshot({ path: `test-results/essentials-web/${name}.png` });
const dialog = () => page.locator('[role=dialog]').last();
const projecting = () => /packageName: com\.example\.chatapp/.test(a.sh('dumpsys media_projection'));

// Stream health on the web stage: size, frames per second, brightness
const probe = () => page.evaluate(async () => {
    const v = document.querySelector('video.stream-game-broadcast-video');
    if (!v || !v.videoWidth) return { w: 0, fps: 0 };
    const f1 = v.getVideoPlaybackQuality().totalVideoFrames;
    await new Promise((r) => setTimeout(r, 2000));
    const f2 = v.getVideoPlaybackQuality().totalVideoFrames;
    return { w: v.videoWidth, h: v.videoHeight, fps: (f2 - f1) / 2 };
});
const expectStream = (timeout = 30000) =>
    expect.poll(async () => (await probe()).fps, { timeout, intervals: [2000] }).toBeGreaterThan(5);

async function androidGoLive(x = L.goLive[0], y = L.goLive[1]) {
    await a.tap(x, y); await sleep(2000);
    let t = a.screenText();
    if (/Share one app/.test(t)) { await a.tap(...L.shareModeDropdown); await a.tap(...L.shareEntireScreen); t = a.screenText(); }
    const ok = a.find({ id: 'android:id/button1' });
    if (ok) await a.tap(ok.cx, ok.cy);
    await sleep(4000);
}

async function androidJoinRoom() {
    await a.toHome();
    await a.tap({ id: 'imgSideMenu' }); await a.tap('Actions'); await a.tap('Find and Join a Room');
    await a.tap({ id: 'edtRoomName' }); await a.type(ess.room); await a.key(111);
    await a.tap({ id: 'btnSearch' }); await sleep(2000);
    const row = a.find({ id: 'tvRoomName', text: ess.room });
    const menu = a.findAll({ id: 'imgRoomMenu' }).find((m) => Math.abs(m.cy - (row.cy - 50)) < 60) || a.find({ id: 'imgRoomMenu' });
    await a.tap(menu.cx, menu.cy); await a.tap(557, menu.cy + 133);
    await a.waitFor({ id: 'messageEditText' }, { timeout: 60000 });
}

async function webOpenLiveGames() {
    await page.getByRole('button', { name: 'Games Menu' }).click();
    await page.getByRole('button', { name: 'Live Games' }).click();
    await expect(page.getByText('Active Battles')).toBeVisible({ timeout: 15000 });
}

async function webPickPlayer(nick) {
    const box = dialog().getByText(nick, { exact: true })
        .locator('xpath=ancestor::*[.//input[@type="checkbox"]][1]//input[@type="checkbox"]');
    await box.click({ force: true });
}

test.beforeAll(async () => {
    test.skip(!a.available, 'No Android device on adb');
    test.skip(!hasAuth(ess.webUser), `No saved prod session for ${ess.webUser}: run ENV=prod npm run auth -- ${ess.webUser}`);
    browser = await chromium.launch({ headless: !!process.env.CI, args: ['--autoplay-policy=no-user-gesture-required'] });
    ctx = await browser.newContext({ storageState: authFile(ess.webUser), viewport: { width: 1462, height: 812 } });
    page = await ctx.newPage();
    // Fresh Android app session: a second game in the same app session fails result capture (see LG-06 note)
    await a.launch({ restart: true });
    await a.toHome();
    androidNick = a.find({ id: 'tvUserName' }).text;
    await androidJoinRoom();
    await page.goto(env.baseURL + '/dashboard');
    await page.getByText('Active Rooms', { exact: true }).click();
    await page.getByText(ess.room).first().click();
    await expect(page.locator('.room-chat-content-editable')).toBeVisible({ timeout: 30000 });
    await page.keyboard.press('Escape');
    console.log(`web admin=${ess.webUser} android streamer=${androidNick} room=${ess.room} title=${title}`);
});

test.afterAll(async () => { await browser?.close(); });

test('LG-01 Admin creates a Solo game; admin cannot be a player; Android gets the lobby live', async () => {
    await webOpenLiveGames();
    await page.getByText('+ NEW').click();
    await expect(page.getByRole('button', { name: /START GAME|START SOLO GAME/ })).toBeDisabled();
    await page.getByText('SOLO', { exact: true }).click();
    await page.getByPlaceholder('e.g. Midnight Tap Rush').fill(title);
    await page.getByRole('combobox').last().click();
    await page.keyboard.type('Star'); await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'START SOLO GAME' }).click();
    await expect(page.getByText('Select Participants')).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'PUBLISH MATCH' })).toBeDisabled();
    // Admin as player is refused
    const me = (await page.locator('#page-header-user-dropdown').innerText()).trim();
    await webPickPlayer(me);
    await page.getByRole('button', { name: /ASSIGN PLAYERS/ }).click();
    await expect(page.getByText('Admin can not be a player of the game.')).toBeVisible();
    await webPickPlayer(me);
    await webPickPlayer(androidNick);
    await page.getByRole('button', { name: /ASSIGN PLAYERS \(1\/1\)/ }).click();
    await expect(dialog().getByText('PREPARING')).toBeVisible({ timeout: 15000 });
    await sleep(3000);
    a.screenshot('LG01_android_lobby');
});

test('LG-02 Start; Android goes live; web receives the stream', async () => {
    await page.getByRole('button', { name: 'START COMPETITION' }).click();
    await expect(page.getByText('Competition started!')).toBeVisible({ timeout: 15000 });
    await sleep(2000);
    await androidGoLive();
    expect(projecting(), 'Android screen share active').toBe(true);
    await expectStream(40000);
    console.log('stream', JSON.stringify(await probe()));
    a.screenshot('LG02_android_live'); await webShot('LG02_web_stream');
});

test('LG-03 Web reload while live gets the stream back', async () => {
    await page.reload();
    await expect(page.locator('.room-chat-content-editable')).toBeVisible({ timeout: 30000 });
    await expectStream(40000);
});

test('LG-04 Android stop share shows Waiting for broadcaster; go live again restores it', async () => {
    await page.keyboard.press('Escape');
    await a.tap(...L.stopShare);
    await expect(page.getByText(/WAITING FOR BROADCASTER/i).first()).toBeVisible({ timeout: 20000 });
    // Known inconsistency 16 Dec: LIVE • BROADCASTING pill and timer keep running after stop
    await androidGoLive();
    await expectStream(40000);
});

test('LG-05 Admin ends the game: Pending Verification, Android share stops', async () => {
    await webOpenLiveGames();
    await dialog().getByText(title).locator('xpath=ancestor::*[.//button][1]').getByRole('button').last().click();
    await page.getByRole('button', { name: 'END STREAM GAME' }).click();
    await expect(page.getByText('Stream game ended successfully')).toBeVisible({ timeout: 15000 });
    await expect(dialog()).toContainText('PENDING VERIFICATION');
    await sleep(3000);
    expect(projecting(), 'Android share stopped on end').toBe(false);
});

test('LG-06 Android captures the result; admin sees the image', async () => {
    // Known bug 16 Dec: in an app session that already played a game, capture fails with
    // "The selected stream game player is invalid for this stream game." beforeAll restarts the app for this.
    await androidGoLive(...L.captureGoLive);
    await a.tap(...L.captureGoLive); // same spot turns into CAPTURE RESULT
    await sleep(5000);
    a.screenshot('LG06_android_captured');
    await expect(dialog()).toContainText('MEDIA UPLOADED', { timeout: 30000 });
    await expect(dialog().locator('img[alt="Game Result"]')).toBeVisible();
    await webShot('LG06_web_media');
    expect(projecting(), 'Android share stops after capture').toBe(false);
});

test('LG-07 Admin confirms winner: Completed', async () => {
    await page.getByRole('button', { name: 'CONFIRM WINNER' }).click();
    await expect(page.getByText('Winner set and match finalized!')).toBeVisible({ timeout: 15000 });
    await expect(dialog()).toContainText('COMPLETED');
    await webShot('LG07_web_completed');
});
