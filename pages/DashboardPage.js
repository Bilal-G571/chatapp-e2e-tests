export class DashboardPage {
    /**
     * @param {import('@playwright/test').Page} page
     */
    constructor(page) {
        this.page = page;
        this.groupsLink = page.locator('a.groups-category-btn[href="/groups"]');
    }

    async waitForDashboard(options = {}) {
        await this.groupsLink.waitFor({ state: 'visible', timeout: 120000, ...options });
        await this.page.waitForTimeout(4000);
    }

    async goToGroups() {
        await this.groupsLink.click();
        await this.page.waitForURL('**/groups');
        await this.page.waitForTimeout(1000);
    }

    async joinRoomAsAdmin(nickname, AdminCode) {
        console.log(`JoinAsAdmin: Starting flow for ${nickname}...`);

        // 1. Click Actions -> Join as Admin
        const actionsLink = this.page.locator('.top-menu').getByRole('link', { name: 'Actions' });
        await actionsLink.click();

        const menuContainer = this.page.locator('.react-contexify.header-click-menu');
        const adminJoinItem = menuContainer.locator('.react-contexify__item', { hasText: 'Join a chat room as Admin' });

        try {
            await adminJoinItem.waitFor({ state: 'visible', timeout: 5000 });
        } catch (e) {
            console.log("JoinAsAdmin: Actions menu didn't appear, clicking again...");
            await actionsLink.click();
            await adminJoinItem.waitFor({ state: 'visible', timeout: 5000 });
        }

        await adminJoinItem.click();
        console.log(`JoinAsAdmin: Menu clicked.`);

        // 2. Select Nickname
        const dropdown = this.page.locator('.css-1hwfws3');
        await dropdown.waitFor({ state: 'visible' });
        await dropdown.click();
        await this.page.waitForTimeout(500);
        await this.page.keyboard.type(nickname, { delay: 100 });

        console.log(`JoinAsAdmin: Searching for nickname ${nickname}...`);

        // Wait for and select the specific nickname option
        // The option usually has a role or a specific class. Let's try getByText.
        const option = this.page.locator('[class*="-option"]').filter({ hasText: new RegExp(`^${nickname}$`, 'i') }).first();
        await option.waitFor({ state: 'visible', timeout: 15000 });
        await option.click();
        console.log(`JoinAsAdmin: Selected nickname option.`);

        // 3. Fill Admin Code
        await this.page.getByRole('textbox', { name: 'Admin Code' }).click();
        await this.page.getByRole('textbox', { name: 'Admin Code' }).fill(AdminCode);
        console.log(`JoinAsAdmin: Filled Admin code.`);

        // 4. Confirm
        await this.page.getByRole('button', { name: 'Confirm' }).click();
        console.log(`JoinAsAdmin: Clicked Confirm.`);

        // 4.5 Handle potential alert: "You will exit the current room automatically. Do you want to proceed?"
        const okButton = this.page.locator('button').filter({ hasText: /^Ok$/i });
        try {
            await okButton.waitFor({ state: 'visible', timeout: 5000 });
            await okButton.click();
            console.log("JoinAsAdmin: Handled 'Already in room' alert.");
        } catch (e) {
            // Alert didn't appear, which is fine
        }

        // 5. Wait for room to load
        try {
            console.log("JoinAsAdmin: Waiting for /room-details...");
            await this.page.waitForURL('**/room-details', { timeout: 45000 });
            console.log(`JoinAsAdmin: Room loaded successfully for ${nickname}.`);
        } catch (error) {
            console.error(`JoinAsAdmin: Failed to reach room-details for ${nickname}. Current URL: ${this.page.url()}`);
            await this.page.screenshot({ path: `tests/screenshots/failed_join_Admin_${nickname}.png` });
            throw error;
        }
    }
}
