// Classroom Mode regression (web). Professor = owner of the classroom room (dev: DevUser2, QA Classroom 206).
// Needs: npm run auth -- User2 (DevUser2 on dev). Set CLASSROOM_PROF_USER to use a different user key.
import { test, expect } from '@playwright/test';
import { hasAuth, loggedInPage } from '../../utils/auth';
import { roomData } from '../../data/roomData';

const PROF = process.env.CLASSROOM_PROF_USER || 'User2';

test.describe('Classroom Mode', () => {
    test.skip(!roomData.classroom, 'No classroom room configured for this environment');
    test.skip(!hasAuth(PROF), `Run \`npm run auth -- ${PROF}\` (the professor) first`);

    let ctx, page;
    test.beforeEach(async ({ browser }) => {
        ({ context: ctx, page } = await loggedInPage(browser, PROF));
    });
    test.afterEach(async () => ctx?.close());

    async function openClassroom() {
        await page.goto('/groups');
        await page.getByRole('button', { name: 'Accept All' }).click({ timeout: 3000 }).catch(() => {});
        await page.getByRole('link', { name: 'Public' }).click();
        const row = page.locator('tr').filter({ hasText: roomData.classroom.name }).first();
        await row.locator('.btn-join-room, button, a').filter({ hasText: /Join|Already/i }).first().click();
        await page.waitForURL('**/room-details');
    }

    test('CLS-01 | professor sees Share Screen in the classroom', async () => {
        await openClassroom();
        await expect(page.getByRole('button', { name: /Share Screen/i })).toBeVisible({ timeout: 20000 });
    });

    test('CLS-02 | chat input stays visible next to the presentation area (layout rule)', async () => {
        // Product rule: the shared screen must not hide the chat; it sits like the Live Game stage.
        await openClassroom();
        const input = page.locator('[contenteditable=true], textarea').last();
        await expect(input).toBeVisible();
        const box = await input.boundingBox();
        const vh = page.viewportSize().height;
        expect(box.y + box.height, 'chat input inside the viewport').toBeLessThanOrEqual(vh + 1);
    });
});
