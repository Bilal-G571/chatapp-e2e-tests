// ES-01..ES-03 on the Android PRODUCTION app, driven by adb (no Appium, no passwords).
// Run: npm run test:essentials:android
import { test, expect } from '@playwright/test';
import { Android } from '../utils/android.js';

const a = new Android({ outDir: 'test-results/essentials-android' });

// Side menu groups and items. SKIP = would change account data, spend money or log out.
const SKIP = new Set(['Logout', 'Clear About Message', 'Upgrade Nickname', 'Switch Nickname Subscription']);
const GROUPS = ['File', 'Actions', 'Favorites', 'Help'];

test.describe.configure({ mode: 'serial', retries: 0 });
test.setTimeout(10 * 60 * 1000);

test.beforeAll(async () => {
    test.skip(!a.available, 'No Android device on adb');
    await a.launch();
});

async function openGroup(group) {
    await a.toHome();
    await a.tap({ id: 'imgSideMenu' });
    await a.tap({ id: 'tvTitle', text: group });
    await a.sleep(800);
}

function inApp() {
    // popups (e.g. Leaderboard menu) report as PopupWindow focus, still inside the app
    const f = a.sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp"');
    return /com\.example\.chatapp/.test(f) && !/mCurrentFocus=Window\{[^}]*(chrome|launcher|resolver)/i.test(f);
}

test('ES-01 Android: Home loads with user, contacts and tabs', async () => {
    await a.toHome();
    const nodes = a.dump();
    a.screenshot('ES01_home');
    expect(a.find({ id: 'tvUserName' }, nodes)?.text, 'own nickname on Home').toBeTruthy();
    for (const id of ['tvRPtitle', 'tvFavouritetitle', 'tvHomeText', 'tvGroupText', 'tvVoiceMailText', 'tvMyNoteText']) {
        expect(a.find({ id }, nodes), `${id} on Home`).toBeTruthy();
    }
    expect(a.find({ id: 'tvOnlineActiveCount' }, nodes)?.text).toMatch(/\d+ users online/);
    test.info().annotations.push({ type: 'android', description: `app ${a.version()} as ${a.find({ id: 'tvUserName' }, nodes).text}` });
});

test('ES-02 Android: every side menu item opens and back returns', async () => {
    test.setTimeout(15 * 60 * 1000);
    const results = [];
    for (const group of GROUPS) {
        await openGroup(group);
        // item rows are below the breadcrumb (y > 540); positions are stable, so tap by point
        const items = a.dump().filter((n) => n.id === 'tvTitle' && n.text && n.text !== group && !['Online', 'Offline'].includes(n.text) && n.cy > 540 && n.cy < 1540);
        for (const item of items) {
            if (SKIP.has(item.text)) { results.push(`${group} > ${item.text}: skipped (changes account)`); continue; }
            // make sure the group list is showing
            if (!a.find({ id: 'tvTitle', text: item.text })) await openGroup(group);
            await a.tap(item.cx, item.cy);
            await a.sleep(2000);
            const ok = inApp();
            const screen = a.dump();
            const text = a.screenText(screen);
            const crash = /has stopped|keeps stopping/i.test(text);
            const title = (screen.find((n) => /title|Toolbar|header/i.test(n.id) && n.text) || {}).text || text.split('\n')[0] || '';
            a.screenshot(`ES02_${group}_${item.text}`.replace(/[^\w]+/g, '_'));
            results.push(`${group} > ${item.text}: ${crash ? 'CRASH' : ok ? `opened (${title.slice(0, 40)})` : 'left the app'}`);
            console.log(results.at(-1));
            if (!ok) await a.launch();
            await a.back();
        }
    }
    await a.toHome();
    test.info().attach('side-menu.txt', { body: results.join('\n'), contentType: 'text/plain' });
    console.log(results.join('\n'));
    expect(results.filter((r) => /CRASH/.test(r)), 'no crashes').toEqual([]);
});

test('ES-03 Android: main pages load (Recent PMs, Online, Groups, Voicemail, Video Message, My Note, Notifications)', async () => {
    const problems = [];
    const check = async (name, open) => {
        await a.toHome();
        await open();
        await a.sleep(2500);
        const text = a.screenText();
        a.screenshot(`ES03_${name}`.replace(/[^\w]+/g, '_'));
        if (!inApp() || /has stopped|keeps stopping/i.test(text)) problems.push(`${name}: app closed or crashed`);
        else if (/^\s*$/.test(text)) problems.push(`${name}: blank screen`);
    };
    await check('Online list', () => a.tap({ id: 'tvTitle', text: 'Online' }));
    await check('Recent PMs', () => a.tap({ id: 'tvRPtitle' }));
    await check('Groups tab', () => a.tap({ id: 'tvGroupText' }));
    await check('Video Message tab', () => a.tap({ id: 'tvVideoMessageText' }));
    await check('Voicemail tab', () => a.tap({ id: 'tvVoiceMailText' }));
    await check('My Note tab', () => a.tap({ id: 'tvMyNoteText' }));
    await check('Notifications', () => a.tap({ id: 'flNotification' }));
    await check('Leaderboard > Stream Games', async () => { await a.tap({ id: 'ivGamesLeaderboardIcon' }); await a.sleep(800); await a.tap(330, 205); });
    await check('Leaderboard > Tap Challenge', async () => { await a.tap({ id: 'ivGamesLeaderboardIcon' }); await a.sleep(800); await a.tap(330, 312); });
    await a.toHome();
    expect(problems).toEqual([]);
});
