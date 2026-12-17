// Translations: all 10 language files load, keep the same sections as English,
// and contain the texts of features that shipped (known gaps are marked with test.fail).
import { test, expect } from '@playwright/test';
import { env } from '../../config/env';

async function load(request, lng) {
    const res = await request.get(`${env.baseURL}/locales/${lng}/translation.json?nocache=${Date.now()}`);
    expect(res.status(), `${lng} translation.json`).toBe(200);
    return res.json();
}

function flatten(obj, prefix = '', out = {}) {
    for (const [k, v] of Object.entries(obj)) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object') flatten(v, key, out);
        else out[key] = v;
    }
    return out;
}

test.describe('Translations', () => {
    for (const lng of env.locales) {
        test(`I18N-01 | ${lng} file loads and has every English section`, async ({ request }) => {
            const en = await load(request, 'en');
            const other = await load(request, lng);
            const missing = Object.keys(en).filter((s) => !(s in other));
            expect(missing, `sections missing in ${lng}`).toEqual([]);
        });
    }

    test('I18N-02 | other languages have no more than 2% of English keys missing', async ({ request }) => {
        const en = flatten(await load(request, 'en'));
        const report = [];
        for (const lng of env.locales.filter((l) => l !== 'en')) {
            const other = flatten(await load(request, lng));
            const missing = Object.keys(en).filter((k) => !(k in other));
            report.push(`${lng}: ${missing.length} missing`);
            expect(missing.length / Object.keys(en).length, `${lng} missing keys e.g. ${missing.slice(0, 5).join(', ')}`).toBeLessThanOrEqual(0.02);
        }
        test.info().annotations.push({ type: 'coverage', description: report.join(' | ') });
    });

    test('I18N-03 | Weekly Tournament and Admin Board texts exist in every language', async ({ request }) => {
        // Known issue (open bug). Remove test.fail once fixed.
        test.fail(true, 'Known bug: weeklyEvent texts missing in all languages (16 Nov 2026)');
        for (const lng of env.locales) {
            const t = await load(request, lng);
            expect(t.weeklyEvent, `weeklyEvent in ${lng}`).toBeTruthy();
            expect(t.weeklyEventAdmin, `weeklyEventAdmin in ${lng}`).toBeTruthy();
        }
    });
});
