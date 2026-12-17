import { Navbar } from './components/Navbar';

export class LoginPage {
    /**
     * @param {import('@playwright/test').Page} page
     */
    constructor(page) {
        this.page = page;
        this.navbar = new Navbar(page);
        this.cookieConsent = page.getByText('Cookie Consent');
        this.acceptAllButton = page.getByRole('button', { name: 'Accept All' });
        this.nicknameInput = page.getByRole('textbox', { name: 'Nickname' });
        this.passwordInput = page.getByRole('textbox', { name: 'Password' });
        this.loginButton = page.getByRole('button', { name: 'Log In' });
        this.rememberNicknameText = page.getByText('Remember Nickname');
        this.alertOkButton = page.getByRole('link', { name: 'Ok', exact: true });
        this.savedAccountsDropdown = page.locator('#my-full-page').getByRole('button').filter({ hasText: /^$/ });
        this.loginInvisibleCheckbox = page.getByText('Login Invisible');
        this.loginAutomaticallyCheckbox = page.getByText('Login Automatically');
        this.userStatus = page.locator('.user-status');
        this.sidebarHeading = (name) => page.locator('#sidebar-menu').getByRole('heading', { name });
    }

    // Status colors for assertions
    static STATUS_COLORS = {
        available: 'rgb(0, 200, 0)',     // #00c800
        invisible: 'rgb(204, 204, 204)', // #ccc
        dnd: 'rgb(202, 42, 42)',         // #ca2a2a
        away: 'rgb(241, 180, 76)'        // #f1b44c
    };

    async navigate() {
        await this.page.goto('/');
    }

    async acceptCookies() {
        await this.cookieConsent.click();
        await this.acceptAllButton.click();
    }

    async login(user, options = { remember: false, invisible: false, autoLogin: false }) {
        await this.nicknameInput.click();
        await this.nicknameInput.fill(user.nickname);
        await this.passwordInput.click();
        await this.passwordInput.fill(user.password);

        if (options.remember) {
            await this.rememberNicknameText.click();
            await this.alertOkButton.click();
        }

        if (options.invisible) {
            await this.loginInvisibleCheckbox.click();
        }

        if (options.autoLogin) {
            await this.loginAutomaticallyCheckbox.click();
        }

        await this.page.waitForTimeout(100);
        await this.loginButton.click();
        // Wait for loader to handle blocking overlay
        try {
            await this.page.locator('.loader-container').waitFor({ state: 'visible', timeout: 5000 });
            await this.page.locator('.loader-container').waitFor({ state: 'hidden' });
        } catch (e) {
            // Loader might be too fast or not appear
        }
    }

    async selectSavedNickname(nickname, options = { invisible: false }) {
        await this.savedAccountsDropdown.click();
        await this.page.getByText(nickname).click();

        if (options.invisible) {
            await this.loginInvisibleCheckbox.check();
        }

        await this.loginButton.click();
    }
}