export class GroupsPage {
    /**
     * @param {import('@playwright/test').Page} page
     */
    constructor(page) {
        this.page = page;
        this.joinRoomButton = page.getByRole('link', { name: 'Join Room' });
        this.lockWordInput = page.getByRole('textbox', { name: 'Lock Word' });
        this.confirmButton = page.getByRole('button', { name: 'Confirm' });
    }

    /**
     * Dynamically joins a room based on category and room name
     * @param {string} categoryName 
     * @param {string} roomName 
     * @param {string} lockWord (Optional)
     */
    async joinRoom(categoryName, roomName, lockWord = null) {
        // No category (e.g. SQA Room, which is hidden from categories while empty): search by name instead.
        if (!categoryName) return this.findAndJoin(roomName, lockWord);
        // 1. Select Category
        await this.page.getByRole('link', { name: categoryName }).click();
        await this.page.waitForTimeout(1000);

        // 2. Wait for the room list to appear
        await this.page.locator('.voicemail-table').waitFor({ state: 'visible' });

        // 3. Locate the row and click Join button
        const roomRow = this.page.locator('tr').filter({ hasText: roomName }).first();
        const joinButton = roomRow.locator('.btn-join-room');

        await joinButton.scrollIntoViewIfNeeded();
        await joinButton.click();

        // 4. Handle Lock Word if provided
        if (lockWord) {
            await this.lockWordInput.waitFor({ state: 'visible' });
            await this.lockWordInput.fill(lockWord);
            await this.confirmButton.click();
        }

        // 5. Wait for the room details to load
        await this.page.waitForURL('**/room-details');
        await this.page.waitForTimeout(4000);
    }

    /**
     * Find & Join a Room by name (works for rooms that are not listed under a category).
     * Rule: a basic room with nobody inside closes itself, so an admin must join it first
     * (DashboardPage.joinRoomAsAdmin) before other users can find it.
     */
    async findAndJoin(roomName, lockWord = null) {
        await this.page.goto(`/find-and-join-room?room_name=${encodeURIComponent(roomName)}`);
        const row = this.page.locator('tr').filter({ hasText: roomName }).first();
        await row.waitFor({ state: 'visible', timeout: 20000 });
        const join = row.locator('.btn-join-room').or(row.getByRole('button', { name: /Join/i })).or(row.getByRole('link', { name: /Join/i })).first();
        await join.click();
        if (lockWord) {
            await this.lockWordInput.waitFor({ state: 'visible' });
            await this.lockWordInput.fill(lockWord);
            await this.confirmButton.click();
        }
        await this.page.waitForURL('**/room-details');
        await this.page.waitForTimeout(4000);
    }

    async joinBackAlreadyJoinedRoom(categoryName, roomName) {
        if (categoryName) {
            // 1. Select Category
            await this.page.getByRole('link', { name: categoryName }).click();
            await this.page.waitForTimeout(1000);
            // 2. Wait for the room list to appear
            await this.page.locator('.voicemail-table').waitFor({ state: 'visible' });
        } else {
            // Room without a category listing (e.g. SQA Room): search by name.
            await this.page.goto(`/find-and-join-room?room_name=${encodeURIComponent(roomName)}`);
            await this.page.locator('tr').filter({ hasText: roomName }).first().waitFor({ state: 'visible', timeout: 20000 });
        }

        // 3. Locate the row and click 'Already Joined' button
        const roomRow = this.page.locator('tr').filter({ hasText: roomName }).first();
        const alreadyJoinedButton = roomRow.locator('.btn-already-joined');

        console.log(`GroupsPage: Clicking 'Already Joined' for room '${roomName}'`);
        await alreadyJoinedButton.scrollIntoViewIfNeeded();
        await alreadyJoinedButton.click();

        // 4. Wait for the room details to load
        await this.page.waitForURL('**/room-details');
        await this.page.waitForTimeout(4000);
    }
}