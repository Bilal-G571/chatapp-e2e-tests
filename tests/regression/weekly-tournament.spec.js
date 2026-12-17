// Weekly Tournament regression (API level while the web feature is switched off).
// Read-only by default. Set RUN_MUTATING=1 to also run checks that create data on the server.
import { test, expect } from '@playwright/test';
import { env } from '../../config/env';
import { hasAuth, api } from '../../utils/auth';

test.describe('Weekly Tournament', () => {
    test('WT-01 | web build has the Weekly Tournament switched on', async ({ request }) => {
        // Known: switched off on DEV build of 16 Nov 2026 (RoomsDetail gate returns false). Remove test.fail when on.
        test.fail(true, 'Weekly Tournament feature switch off on DEV (16 Nov 2026)');
        const manifest = await (await request.get(`${env.baseURL}/asset-manifest.json?nocache=${Date.now()}`)).json();
        const files = Object.values(manifest.files || {}).filter((f) => f.endsWith('.js'));
        let gateOn = null;
        for (const f of files) {
            const js = await (await request.get(`${env.baseURL}${f}`)).text();
            // The weekly event module exports its on/off constant right before the admin board component.
            const m = js.match(/,se=!([01]);t\.b=e=>\{var t,a,r;let\{show:d,onHide/);
            if (m) { gateOn = m[1] === '0'; break; }
            if (/weeklyEvent/.test(js) && /setShowWeeklyEventModal/.test(js) && gateOn === null) gateOn = gateOn ?? null;
        }
        expect(gateOn, 'weekly event gate found and true').toBe(true);
    });

    test.describe('API (logged in)', () => {
        test.skip(!hasAuth('User1'), 'Run `npm run auth -- User1` first');

        test('WT-02 | tournament list returns tournaments with room, dates and eligibility', async () => {
            const c = await api('User1');
            const res = await c.get('tournaments/list');
            expect(res.status()).toBe(200);
            const body = await res.json();
            expect(typeof body.eligibility).toBe('boolean');
            expect(Array.isArray(body.data)).toBe(true);
            for (const t of body.data) {
                expect(t).toHaveProperty('registration_start_at');
                expect(t).toHaveProperty('registration_end_at');
                expect(t).toHaveProperty('room_id');
            }
            await c.dispose();
        });

        test('WT-03 | every tournament is linked to a room', async () => {
            // Known: tournament 1 "Name of tornament" has no room (16 Nov 2026).
            test.fail(true, 'Tournament 1 on DEV has room_id null');
            const c = await api('User1');
            const { data } = await (await c.get('tournaments/list')).json();
            expect(data.filter((t) => t.room_id == null).map((t) => t.id)).toEqual([]);
            await c.dispose();
        });

        test('WT-04 | registering for a closed tournament is refused with a clear message', async () => {
            const c = await api('User1');
            const { data } = await (await c.get('tournaments/list')).json();
            const closed = data.find((t) => new Date(t.registration_end_at) < new Date());
            test.skip(!closed, 'No tournament with a closed registration window');
            const res = await c.post('tournaments/register', { data: { tournament_id: closed.id } });
            expect(res.status()).toBe(400);
            expect((await res.json()).message).toMatch(/registration is closed|already registered/i);
            await c.dispose();
        });

        test('WT-05 | registering for a tournament that has not opened is refused', async () => {
            const c = await api('User1');
            const { data } = await (await c.get('tournaments/list')).json();
            const future = data.find((t) => new Date(t.registration_start_at) > new Date());
            test.skip(!future, 'No tournament with a future registration window');
            const res = await c.post('tournaments/register', { data: { tournament_id: future.id } });
            expect(res.status()).toBe(400);
            expect((await res.json()).message).toMatch(/has not started yet/i);
            await c.dispose();
        });

        test('WT-06 | unknown tournament id is refused', async () => {
            const c = await api('User1');
            const res = await c.post('tournaments/register', { data: { tournament_id: 99999999 } });
            expect(res.status()).toBeGreaterThanOrEqual(400);
            await c.dispose();
        });

        test('WT-07 | a user who does not own the room cannot create a tournament in it', async () => {
            test.skip(!process.env.RUN_MUTATING, 'Creates data on the server; set RUN_MUTATING=1 to run');
            // Known open bug. Remove test.fail when fixed.
            test.fail(true, 'Known bug: non owners can create tournaments');
            const c = await api(process.env.NON_OWNER_USER || 'User2');
            const roomId = Number(process.env.FOREIGN_ROOM_ID || 206);
            const res = await c.post('tournaments/create', {
                data: { room_id: roomId, name: `auto_nonowner_${Date.now()}`, week_number: 1, from_date: '2030-01-01', to_date: '2030-01-07', registration_start_at: '2029-12-30 10:00:00', registration_end_at: '2029-12-31 10:00:00', status: 1 },
            });
            expect([401, 403]).toContain(res.status());
            await c.dispose();
        });
    });
});
