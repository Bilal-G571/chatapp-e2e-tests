// Room chat regression (web): join, send, reply, edit, two users see each other.
// Needs saved sessions: npm run auth -- User1 / User2
import { test, expect } from '@playwright/test';
import { hasAuth, loggedInPage } from '../../utils/auth';
import { GroupsPage } from '../../pages/GroupsPage';
import { RoomPage } from '../../pages/RoomPage';
import { roomData } from '../../data/roomData';

const stamp = () => new Date().toISOString().slice(5, 16).replace(/[-T:]/g, '');

async function joinDefaultRoom(page) {
    await page.goto('/groups');
    await page.getByRole('button', { name: 'Accept All' }).click({ timeout: 3000 }).catch(() => {});
    const { category, name } = roomData.defaultRoom;
    await new GroupsPage(page).joinRoom(category, name);
    return new RoomPage(page);
}

const lastMessageRow = (page, text) =>
    page.locator('li, [class*=message]').filter({ hasText: text }).last();

test.describe('Room chat', () => {
    test.skip(!hasAuth('User1') || !hasAuth('User2'), 'Run `npm run auth -- User1` and `npm run auth -- User2` first');
    test.describe.configure({ mode: 'serial' });

    let ctx1, ctx2, p1, p2, room1;

    test.beforeAll(async ({ browser }) => {
        ({ context: ctx1, page: p1 } = await loggedInPage(browser, 'User1'));
        ({ context: ctx2, page: p2 } = await loggedInPage(browser, 'User2'));
        room1 = await joinDefaultRoom(p1);
        await joinDefaultRoom(p2);
    });

    test.afterAll(async () => {
        await ctx1?.close();
        await ctx2?.close();
    });

    test('CHAT-01 | a message from User1 shows for User2', async () => {
        const msg = `auto_msg_${stamp()}`;
        await room1.sendMessage(msg);
        await expect(p2.getByText(msg).last()).toBeVisible({ timeout: 15000 });
    });

    test('CHAT-02 | User2 replies and both users see the quoted message', async () => {
        const original = `auto_quote_${stamp()}`;
        const reply = `auto_reply_${stamp()}`;
        await room1.sendMessage(original);
        const row = lastMessageRow(p2, original);
        await expect(row).toBeVisible({ timeout: 15000 });
        await row.hover();
        await row.locator('button[title="Reply"]').click();
        await expect(p2.getByText(/Replying to/i)).toBeVisible();
        await p2.keyboard.type(reply);
        await p2.keyboard.press('Enter');
        const replyOnP1 = lastMessageRow(p1, reply);
        await expect(replyOnP1).toBeVisible({ timeout: 15000 });
        await expect(replyOnP1).toContainText(original);
    });

    test('CHAT-03 | User1 edits own message and User2 sees the new text, not a new message', async () => {
        const before = `auto_edit_${stamp()}`;
        const after = `${before}_EDITED`;
        await room1.sendMessage(before);
        const row = lastMessageRow(p1, before);
        await row.hover();
        await row.locator('button[title="Edit"]').click();
        await p1.keyboard.press('ControlOrMeta+A');
        await p1.keyboard.type(after);
        await p1.keyboard.press('Enter');
        await expect(p2.getByText(after).last()).toBeVisible({ timeout: 15000 });
        await expect(p2.getByText(before, { exact: true })).toHaveCount(0);
    });

    test('CHAT-04 | Edit is offered only on own messages', async () => {
        const msg = `auto_own_${stamp()}`;
        await room1.sendMessage(msg);
        const rowOnP2 = lastMessageRow(p2, msg);
        await expect(rowOnP2).toBeVisible({ timeout: 15000 });
        await expect(rowOnP2.locator('button[title="Edit"]')).toHaveCount(0);
    });
});
