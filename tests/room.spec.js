import { test, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { GroupsPage } from '../pages/GroupsPage';
import { RoomPage } from '../pages/RoomPage';
import { loginCredentials } from '../data/loginCredentials';
import { roomData } from '../data/roomData';

test.describe('Room Functionality', () => {
    /** @type {LoginPage} */
    let loginPage;
    /** @type {DashboardPage} */
    let dashboardPage;
    /** @type {GroupsPage} */
    let groupsPage;
    /** @type {RoomPage} */
    let roomPage;

    test.beforeEach(async ({ page }) => {
        loginPage = new LoginPage(page);
        dashboardPage = new DashboardPage(page);
        groupsPage = new GroupsPage(page);
        roomPage = new RoomPage(page);

        await loginPage.navigate();
        await loginPage.acceptCookies();
        await loginPage.login(loginCredentials.User1);
        await page.waitForURL('**/dashboard');
    });

    test('TC 1 | should join a specific room dynamically', async ({ page }) => {
        const { category, name, lockWord } = roomData.defaultRoom;

        // 1. Navigate to Groups
        await dashboardPage.goToGroups();

        // 2. Join the room dynamically
        await groupsPage.joinRoom(category, name, lockWord);

        // 3. Assert correct room joined
        await expect(roomPage.roomHeading(name)).toBeVisible({ timeout: 10000 });
        await expect(page).toHaveURL(/.*room-details/);
    });

    test('TC 2 | should join a locked room with a lock word', async ({ page }) => {
        const { category, name, lockWord } = roomData.lockedRoom;

        // 1. Navigate to Groups
        await dashboardPage.goToGroups();

        // 2. Join the locked room
        await groupsPage.joinRoom(category, name, lockWord);

        // 3. Assert correct room joined
        await expect(roomPage.roomHeading(name)).toBeVisible({ timeout: 5000 });
        await expect(page).toHaveURL(/.*room-details/);
    });

    test('TC 3 | after joining room there is no message in chat window, should send a text message in the room', async ({ page }) => {
        const { category, name, lockWord } = roomData.lockedRoom;
        const testMessage = `Hello World! ${Date.now()}`;

        // 1. Join room
        await dashboardPage.goToGroups();
        await groupsPage.joinRoom(category, name, lockWord);

        // 2. Assert only welcome message exists, no text messages
        await expect(roomPage.welcomeMessages).toBeVisible();
        await expect(roomPage.textMessages).toHaveCount(0);

        // 3. Send message
        await roomPage.sendMessage(testMessage);

        // 4. Verify message appears in chat
        await expect(page.getByText(testMessage).last()).toBeVisible();
    });

    test('TC 4 | should join a room as an Admin', async ({ page }) => {
        const { roomOwner, AdminCode, name } = roomData.lockedRoom;

        // 1. Join as Admin
        await dashboardPage.joinRoomAsAdmin(roomOwner, AdminCode);

        // 2. Verify Room Heading
        await expect(roomPage.roomHeading(name)).toBeVisible({ timeout: 10000 });

        // 3. Verify Admin Badge
        await expect(roomPage.AdminBadge).toBeVisible();

        // 4. Verify User in List with @ prefix
        await expect(roomPage.userInList(/@Alice [tT]ester01/)).toBeVisible();
    });
});
