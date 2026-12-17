export class Navbar {
    /**
     * @param {import('@playwright/test').Page} page
     */
    constructor(page) {
        this.page = page;
        this.loginButton = page.locator('text=Login');
        this.signUpButton = page.locator('text=Sign Up');
        this.profileDropdown = page.locator('.profile-dropdown');
        this.userMenuButton = page.getByRole('button', { name: /Header Avatar/ });
        this.logoutButton = page.getByRole('link', { name: 'Logout' });
        this.logoutNotification = page.getByText('Logged out successfully');
    }

    async clickLogin() {
        await this.loginButton.click();
    }

    async clickSignUp() {
        await this.signUpButton.click();
    }

    async logout() {
        await this.userMenuButton.click();
        await this.logoutButton.click();
        // Wait for the logout notification and navigation
        await this.logoutNotification.waitFor({ state: 'visible' });
        await this.page.waitForURL('**/login');
        await this.page.waitForTimeout(300);
    }
}
