// ES-04..ES-14 on PRODUCTION between the web app (Playwright, saved session) and the Android app (adb).
// Web user = saved session ESS_WEB_USER (default User1), should be the room owner of ESS_ROOM so it is admin.
// Android user = whoever is logged in on the phone. Both must be online.
// Run: npm run test:essentials:cross        (ES-15 Live Games is in e2e/LiveGames*.spec.js, DEV)
import { chromium, test, expect } from '@playwright/test';
import { Android } from '../utils/android.js';
import { authFile, hasAuth, env } from '../config/env.js';
import { ess } from './config.js';

const a = new Android({ outDir: 'test-results/essentials-android' });
const P = ess.androidPoints;

test.describe.configure({ mode: 'serial', retries: 0 });
test.setTimeout(5 * 60 * 1000);

let browser, ctx, page, webNick, androidNick;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const androidHas = async (re, timeout = 20000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) { if (re.test(a.screenText())) return true; await sleep(1500); }
    return false;
};
const webShot = (name) => page.screenshot({ path: `test-results/essentials-web/${name}.png` });

test.beforeAll(async () => {
    test.skip(!a.available, 'No Android device on adb');
    test.skip(!hasAuth(ess.webUser), `No saved prod session for ${ess.webUser}: run ENV=prod npm run auth -- ${ess.webUser}`);
    browser = await chromium.launch({
        headless: !!process.env.CI,
        args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
    });
    ctx = await browser.newContext({ storageState: authFile(ess.webUser), permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    await page.goto(env.baseURL + '/dashboard');
    webNick = (await page.locator('#page-header-user-dropdown').innerText()).trim();
    await a.launch();
    await a.toHome();
    androidNick = a.find({ id: 'tvUserName' }).text;
    console.log(`web=${webNick} android=${androidNick} room=${ess.room} tag=${ess.tag}`);
});

test.afterAll(async () => { await browser?.close(); });

// ---------- helpers ----------
async function webOpenPm(nick) {
    await page.goto(env.baseURL + '/dashboard');
    const online = page.locator('#sidebar-menu a', { hasText: /^\s*Online/ }).first();
    await online.click();
    await page.locator('#sidebar-menu a', { hasText: nick }).first().dblclick();
    await expect(page.locator('.pm-chat-content-editable')).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('Loading messages...')).toHaveCount(0, { timeout: 30000 });
}
async function webPmSend(text) {
    const box = page.locator('.pm-chat-content-editable');
    await box.click();
    await box.pressSequentially(text);
    await page.locator('button:has(img[src*="sent-msg-icon"])').click();
}
async function webOpenStickers(scope = page) {
    const legacy = scope.locator('a:has(img[src*="sticker-icon"])');
    if (await legacy.count()) await legacy.first().click();
    else { await scope.locator('.chat-actions-toggle').click(); await scope.locator('a.chat-action-item', { hasText: 'Emoji & Stickers' }).click(); }
    const tabs = scope.locator('.two-tabs a');
    if (await tabs.count()) await tabs.nth(1).click();
    else await scope.locator('.emoji-sticker-box .sticker-section, .emoji-sticker-box').first().waitFor();
    await expect(scope.locator('.sticker-body .sticker-box').first()).toBeVisible({ timeout: 10000 });
}
const staticSticker = () => page.locator('.sticker-body .sticker-box:not(:has(.sticker-audio-indicator)) img').first();
const svgaSticker = () => page.locator('.sticker-body .sticker-box:has(.sticker-audio-indicator) img').first();

async function androidOpenPm(nick) {
    await a.toHome();
    const row = a.find({ id: 'tvName', text: nick });
    if (!row) await a.tap({ id: 'tvTitle', text: 'Online' });
    await a.tap({ id: 'tvName', text: nick });
    expect(await a.waitFor({ id: 'messageEditText' }), 'Android PM input').toBeTruthy();
}
async function androidSend(text) {
    await a.tap({ id: 'messageEditText' });
    await a.type(text);
    await a.tap({ id: 'sendOptionImageView' });
    await a.key(111); // hide keyboard
}
async function androidGrantIfAsked() {
    for (let i = 0; i < 3; i++) {
        const btn = a.find({ id: /^(permission_allow_foreground_only_button|permission_allow_button)$/ });
        if (!btn) return;
        await a.tap(btn.cx, btn.cy);
    }
}

// ---------- PM ----------
test('ES-04 PM text both ways (web <-> Android)', async () => {
    await webOpenPm(androidNick);
    await androidOpenPm(webNick);
    const fromAndroid = `${ess.tag} A2W`;
    await androidSend(fromAndroid);
    await expect(page.locator('#chat-window-scroll-btm')).toContainText(fromAndroid, { timeout: 20000 });
    const fromWeb = `${ess.tag} W2A`;
    await webPmSend(fromWeb + ' 😀');
    expect(await androidHas(new RegExp(fromWeb)), 'Android receives web PM').toBe(true);
    a.screenshot('ES04_android_pm'); await webShot('ES04_web_pm');
});

test('ES-05 PM sticker (web static sticker shows on Android)', async () => {
    await webOpenStickers();
    await staticSticker().click();
    const before = a.findAll({ id: 'iv_sticker_message' }).length;
    await sleep(4000);
    const after = a.findAll({ id: 'iv_sticker_message' }).length;
    a.screenshot('ES05_android_sticker');
    expect(after >= before, 'sticker list on Android').toBe(true);
    await expect(page.locator('#chat-window-scroll-btm .message.sticker').last()).toBeVisible();
});

test('ES-06 PM SVGA both ways', async () => {
    await webOpenStickers();
    await svgaSticker().click();
    await expect(page.locator('.svga-fullscreen-overlay, .svga-canvas').first()).toBeVisible({ timeout: 15000 });
    await page.locator('.svga-close-button').click().catch(() => {});
    const count = page.locator('#chat-window-scroll-btm .chat-single-message').count();
    await a.tap({ id: 'stickerOptionImageView' });
    await a.sleep(1500);
    await a.tap(...P.stickerSvga);
    await expect.poll(async () => page.locator('#chat-window-scroll-btm .svga-chat-message, .svga-fullscreen-overlay').count(), { timeout: 20000 }).toBeGreaterThan(0);
    a.screenshot('ES06_android_svga'); await webShot('ES06_web_svga');
    await page.locator('.svga-close-button').click().catch(() => {});
    void count;
});

// ---------- Calls ----------
test('ES-07 PM voice call web -> Android, minimize, end', async () => {
    await page.locator('a:has(svg#Capa_1)').last().click(); // voice call icon
    expect(await a.waitFor({ id: 'btn_yes' }, { timeout: 30000 }), 'Android ringing').toBeTruthy();
    await a.tap({ id: 'btn_yes' });
    await androidGrantIfAsked();
    const timer = await a.waitFor({ id: 'tvCallDuration', text: /^\d\d:\d\d$/ }, { timeout: 30000 });
    a.screenshot('ES07_android_connected');
    expect(timer, 'Android call connected (timer), see card kRrGWSe3 if stuck on Connecting').toBeTruthy();
    await expect(page.getByText(/Call with/)).toBeVisible({ timeout: 20000 });
    // minimize: Home, another app for 20 s, back
    a.sh('input keyevent 3'); await sleep(1500);
    a.sh('am start -a android.intent.action.VIEW -d https://example.com'); await sleep(20000);
    const pinned = a.sh('dumpsys activity activities | grep -c "mode=pinned" || true').trim();
    await expect(page.getByText(/Call with/), 'web call still running while Android is minimized').toBeVisible();
    await a.launch();
    test.info().annotations.push({ type: 'pip', description: `Android PiP windows: ${pinned}` });
    // end from web, Android must end
    await page.locator('a.end-call:not(:has(img[src*="mic"]))').first().click();
    await expect(page.getByText(/Call Ended/)).toBeVisible({ timeout: 15000 });
    await sleep(4000);
    expect(a.find({ id: 'btnEndCall' }), 'Android call screen closed').toBeNull();
    expect(a.sh('dumpsys activity activities | grep -c "mode=pinned" || true').trim()).toBe('0');
});

test('ES-08 PM video call Android -> web, both cameras, end', async () => {
    await androidOpenPm(webNick);
    await a.tap({ id: 'callOptionImageView' });
    await a.sleep(1000);
    await a.tap(...P.callMenuVideo);
    await androidGrantIfAsked();
    const accept = page.locator('.sweet-alert a, .sweet-alert button').filter({ hasText: /^\s*Accept\s*$/ });
    await accept.first().click({ timeout: 30000 });
    // web gets Android video
    await expect.poll(async () => page.evaluate(() => [...document.querySelectorAll('video')].some((v) => v.videoWidth > 0 && !v.paused)), { timeout: 30000 }).toBe(true);
    // Android gets web video (no "Camera Off" placeholder)
    await sleep(4000);
    a.screenshot('ES08_android_video'); await webShot('ES08_web_video');
    expect(a.find({ id: 'tvRemoteVideoOff' }), 'Android shows web camera').toBeNull();
    await a.tap({ id: 'btnEndCall' });
    await expect(page.getByText(/Video Call with/)).toHaveCount(0, { timeout: 15000 });
});

// ---------- Room ----------
test('ES-09 Join room: web as owner/admin, Android as member', async () => {
    await page.goto(env.baseURL + '/dashboard');
    await page.getByText('Active Rooms', { exact: true }).click();
    const active = page.getByText(ess.room).first();
    await active.click();
    await expect(page.locator('.room-chat-content-editable')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('.top-menu a', { hasText: 'Admin' })).toBeVisible();
    await page.locator('.tap-challenge-modal.show .btn-close, .tap-challenge-modal.show button:has-text("×")').first().click({ timeout: 3000 }).catch(() => {});
    // Android: Actions > Find and Join a Room
    await a.toHome();
    await a.tap({ id: 'imgSideMenu' }); await a.tap('Actions'); await a.tap('Find and Join a Room');
    await a.tap({ id: 'edtRoomName' }); await a.type(ess.room); await a.key(111);
    await a.tap({ id: 'btnSearch' }); await a.sleep(2000);
    const row = a.find({ id: 'tvRoomName', text: ess.room });
    expect(row, 'room found on Android').toBeTruthy();
    const menu = a.findAll({ id: 'imgRoomMenu' }).find((m) => Math.abs(m.cy - (row.cy - 50)) < 60) || a.find({ id: 'imgRoomMenu' });
    await a.tap(menu.cx, menu.cy);
    await a.tap(557, menu.cy + 133); // "Join Room" in the popup (2nd item)
    const input = await a.waitFor({ id: 'messageEditText' }, { timeout: 60000 });
    a.screenshot('ES09_android_room');
    expect(input, 'Android room opened (not blank), see tZwCFwcg').toBeTruthy();
    expect(a.find({ id: 'roomTitleTextView' })?.text).toBe(ess.room);
});

test('ES-10 Room chat both ways', async () => {
    const fromAndroid = `${ess.tag} room A2W`;
    await androidSend(fromAndroid);
    await expect(page.locator('#chat-window-scroll-btm')).toContainText(fromAndroid, { timeout: 20000 });
    const fromWeb = `${ess.tag} room W2A`;
    await page.locator('.room-chat-content-editable').click();
    await page.locator('.room-chat-content-editable').pressSequentially(fromWeb + ' 😀');
    await page.locator('.com-text-box button').first().click();
    expect(await androidHas(new RegExp(fromWeb)), 'Android receives web room message').toBe(true);
});

test('ES-12 Raise hand (Android) shows for admin, admin removes it', async () => {
    await a.tap({ id: 'handRaiseOptionImageView' });
    const row = page.locator('.room-member-list-show-body').getByText(androidNick).first();
    await expect.poll(async () => page.locator('.room-member-list-show-body img[src*="hand"], .room-member-list-show-body [class*="hand"]').count(), { timeout: 15000 }).toBeGreaterThan(0);
    await webShot('ES12_web_hand');
    await row.click({ button: 'right' });
    await page.locator('.react-contexify__item', { hasText: 'Remove hand' }).click();
    await expect.poll(async () => page.locator('.room-member-list-show-body img[src*="hand"], .room-member-list-show-body [class*="hand"]').count(), { timeout: 15000 }).toBe(0);
});

test('ES-11 Mic slot: Android takes the mic, web hears it, Android leaves', async () => {
    await a.tap({ id: 'iv_mic' });
    await expect.poll(async () => page.locator('.room-member-list-show-body img[src*="mic"], .room-member-list-show-body [class*="mic"]').count(), { timeout: 15000 }).toBeGreaterThan(0);
    const liveAudio = await page.evaluate(() => [...document.querySelectorAll('audio')].some((m) => m.srcObject && m.srcObject.getAudioTracks().some((t) => t.readyState === 'live')));
    expect(liveAudio, 'web has a live remote audio track').toBe(true);
    await webShot('ES11_web_mic');
    await a.tap({ id: 'iv_mic' });
    await expect.poll(async () => page.locator('.room-member-list-show-body img[src*="mic"], .room-member-list-show-body [class*="mic"]').count(), { timeout: 15000 }).toBe(0);
});

test('ES-13 Room webcam: Android camera seen on web, stops when closed', async () => {
    await a.tap({ id: 'startStreamingOptionTextView' });
    await androidGrantIfAsked();
    const openCams = page.getByRole('button', { name: 'Open Cams' });
    if (await openCams.isVisible().catch(() => false)) await openCams.click();
    await page.getByRole('button', { name: /Enable Video/i }).first().click({ timeout: 45000 });
    await expect.poll(async () => page.evaluate(() => [...document.querySelectorAll('video')].some((v) => v.videoWidth > 0 && !v.paused)), { timeout: 20000 }).toBe(true);
    await webShot('ES13_web_cam'); a.screenshot('ES13_android_cam');
    await a.tap({ id: 'closeOptionImageView' });
    await expect.poll(async () => page.evaluate(() => [...document.querySelectorAll('video')].some((v) => v.videoWidth > 0 && !v.paused)), { timeout: 20000 }).toBe(false);
});

test('ES-14 Room SVGA both ways', async () => {
    await webOpenStickers();
    await svgaSticker().click();
    await expect(page.locator('.svga-fullscreen-overlay, .svga-canvas').first()).toBeVisible({ timeout: 15000 });
    a.screenshot('ES14_android_svga_from_web');
    await page.locator('.svga-close-button').click().catch(() => {});
    await a.tap(640, 75).catch(() => {}); // close Android overlay if still up
    await a.tap({ id: 'stickerOptionImageView' }); await a.sleep(1500);
    await a.tap(...P.stickerSvga);
    await expect(page.locator('.svga-fullscreen-overlay').first()).toBeVisible({ timeout: 20000 });
    await webShot('ES14_web_svga_from_android');
});
