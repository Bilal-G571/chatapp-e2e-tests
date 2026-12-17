// Backend guards: protected endpoints refuse anonymous calls.
import { test, expect } from '@playwright/test';
import { env } from '../../config/env';
import { api } from '../../utils/auth';

const PROTECTED = [
    ['GET', 'tournaments/list'],
    ['GET', 'rooms/list'],
    ['GET', 'notifications'],
    ['POST', 'tournaments/create'],
    ['POST', 'tournaments/register'],
    ['POST', 'tournaments/match/start'],
    ['POST', 'tournaments/set-winner'],
];

test.describe('API guards', () => {
    test.skip(!env.apiURL, 'No API URL configured for this environment');

    for (const [method, path] of PROTECTED) {
        test(`API-01 | ${method} ${path} without a token is refused`, async () => {
            const client = await api();
            const res = method === 'GET' ? await client.get(path) : await client.post(path, { data: {} });
            expect([401, 403], `${method} ${path} -> ${res.status()}`).toContain(res.status());
            await client.dispose();
        });
    }
});
