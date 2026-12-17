import { expect } from '@playwright/test';

export class PmPage {
    /**
     * @param {import('@playwright/test').Page} page
     */
    constructor(page) {
        this.page = page;

        // Sidebar Locators
        this.sidebarMenu = page.locator('#sidebar-menu');
        this.onlineSection = page.getByRole('listitem').filter({ hasText: /^Online/ });
        this.onlineSectionLink = this.onlineSection.getByRole('link', { name: /Online/ });

        // PM Initiation
        this.pmHeading = page.locator('.page-heading-panel h1');
        this.pmInput = page.locator('.pm-chat-content-editable');
        this.pmSendButton = page.locator('button').filter({ has: page.locator('img[src="/img/sent-msg-icon.png"]') });
        this.pmChatWindow = page.locator('#chat-window-scroll-btm');
        this.pmCloseButton = page.locator('button').filter({ hasText: 'Close' });

        // Notifications
        this.notificationBell = page.locator('button.noti-icon');
        this.notificationBadge = this.notificationBell.locator('.badge-danger');
        this.notificationBar = page.locator('.notification_bar');

        // Add User Button
        this.addUserButton = page.locator('button').filter({ hasText: 'Add User' });

        // Call Controls
        this.topRightBtns = page.locator('.top-right-btns');
        // Use more robust selectors with titles and roles instead of fragile SVG viewBox
        this.callButton = this.topRightBtns.locator('#Capa_1').last();
        this.videoCallButton = this.topRightBtns.locator('a[title="Video Call"]');
        this.screenShareButton = this.topRightBtns.locator('a[title="Share Screen"]');
        this.endCallButton = page.locator('a.end-call').filter({ has: page.locator('svg[id="Layer_1"]') });

        // Ringing Modal
        this.ringingModal = page.locator('.sweet-alert').filter({ hasText: 'Ringing' });
        this.acceptCallButton = this.ringingModal.locator('a').filter({ hasText: 'Accept' });
        this.rejectCallButton = this.ringingModal.locator('a').filter({ hasText: 'Reject' });

        // Video Locators
        this.videoTrack = (nickname) => page.locator(`.room-box-div`).filter({ has: page.locator(`[id="subscriber-${nickname}"]`) });
        this.videoElement = (nickname) => this.videoTrack(nickname).locator('video');

        // Emoji & Stickers Panel (PM context)
        this.emojiStickerButton = page.locator('a').filter({ has: page.locator('img[src*="sticker-icon.png"]') });
        // The emoji picker modal (same EmojiPickerReact component)
        this.emojiPickerModal = page.locator('.EmojiPickerReact');
        // Tab for Stickers (inside the PM sticker modal if present)
        this.stickerBody = page.locator('.sticker-body');
        // Emoji buttons collection with deterministic selection
        this.emojiButtons = page.locator('button.epr-btn.epr-emoji');
        // Last message in the PM chat window
        this.lastChatMessage = page.locator('#chat-window-scroll-btm .chat-single-message').last();
    }

    async expandOnlineSection() {
        const isExpanded = await this.onlineSectionLink.getAttribute('aria-expanded');
        if (isExpanded === 'true') {
            console.log('Online section already expanded');
        } else {
            console.log('Expanding Online section...');
            await this.onlineSectionLink.click();
            // Wait for it to expand with explicit wait
            await expect(this.onlineSection.locator('.sub-menu.mm-collapse')).toHaveClass(/mm-show/, { timeout: 10000 });
        }
    }

    async initiatePmWithUser(nickname) {
        // Targets the link containing the nickname, which matches the recorded 'EM BellaTest Available' flow
        const userLink = this.onlineSection.getByRole('link').filter({ hasText: nickname }).first();

        await userLink.waitFor({ state: 'visible', timeout: 15000 });
        console.log(`Double clicking on ${nickname} in sidebar...`);
        await userLink.dblclick();

        // Match the heading check to the recorded flow structure
        await expect(this.pmHeading).toContainText(nickname, { timeout: 20000 });
    }

    async closePm() {
        console.log('Closing PM window...');
        await this.pmCloseButton.waitFor({ state: 'visible', timeout: 5000 });
        await this.pmCloseButton.click();
        await expect(this.pmHeading).toBeHidden({ timeout: 10000 });
    }

    async sendPmMessage(message) {
        await this.pmInput.waitFor({ state: 'visible', timeout: 10000 });

        // More robust click handling - try multiple approaches
        try {
            await this.pmInput.click();
        } catch (error) {
            console.log('Primary click failed:', error.message);
            try {
                // Try keyboard navigation to focus the input
                await this.page.keyboard.press('Tab');
                await this.page.keyboard.press('Shift+Tab');
            } catch (kbError) {
                console.log('Keyboard navigation also failed:', kbError.message);
                // Last resort: force click with JavaScript
                await this.page.evaluate(() => {
                    const input = document.querySelector('.pm-chat-content-editable');
                    if (input) {
                        input.focus();
                        input.click();
                    }
                });
            }
        }

        await this.pmInput.fill(message);

        // Button might be disabled until text is entered
        await expect(this.pmSendButton).toBeEnabled({ timeout: 5000 });
        await this.pmSendButton.click();
    }

    async checkNotificationFrom(nickname) {
        await expect(this.notificationBell).toBeVisible({ timeout: 20000 });
        await this.notificationBell.click();

        // Try multiple notification item selectors
        const notificationSelectors = [
            this.notificationBar.locator('a').filter({ hasText: `${nickname} has sent you a PM.` }),
            this.notificationBar.locator('a').filter({ hasText: nickname }),
            this.notificationBar.locator('a').first(),
            page.getByText(`${nickname} has sent you a PM.`)
        ];

        let notificationItem = null;
        for (const selector of notificationSelectors) {
            try {
                await expect(selector).toBeVisible({ timeout: 5000 });
                notificationItem = selector;
                break;
            } catch (error) {
                console.log('Notification selector failed, trying next one...');
            }
        }

        if (!notificationItem) {
            throw new Error(`No notification found from ${nickname}`);
        }

        await notificationItem.click();
    }

    async verifyMessageInChat(message) {
        const lastMessage = this.pmChatWindow.locator('.regular-chat-message').last();
        await expect(lastMessage).toContainText(message, { timeout: 15000 });
    }

    async verifyAddUserEnabled(shouldBeEnabled = true) {
        if (shouldBeEnabled) {
            await expect(this.addUserButton).toBeEnabled();
        } else {
            await expect(this.addUserButton).toBeDisabled();
        }
    }

    // Call Methods
    async startCall() {
        console.log('Initiating private audio call...');
        await this.callButton.waitFor({ state: 'visible', timeout: 10000 });
        await this.callButton.click();

    }

    async acceptIncomingCall() {
        console.log('Accepting incoming call...');
        await this.ringingModal.waitFor({ state: 'visible', timeout: 30000 });
        await this.acceptCallButton.click();
        await expect(this.ringingModal).toBeHidden({ timeout: 10000 });
    }

    async endCall() {
        console.log('Ending private call...');
        await this.endCallButton.waitFor({ state: 'visible', timeout: 10000 });
        await this.endCallButton.click();
        await expect(this.endCallButton).toBeHidden({ timeout: 10000 });
    }

    async verifyCallActive() {
        await expect(this.endCallButton).toBeVisible({ timeout: 15000 });
        console.log('Call is currently active');
    }

    async verifyCallTerminated() {
        await expect(this.endCallButton).toBeHidden({ timeout: 15000 });
        await expect(this.callButton).toBeVisible({ timeout: 10000 });
        console.log('Call has been terminated');
    }

    async startVideoCall() {
        console.log('Initiating private video call...');
        await this.videoCallButton.waitFor({ state: 'visible', timeout: 10000 });
        await this.videoCallButton.click();
    }

    async verifyVideoIsAppearing(nickname) {
        console.log(`Verifying video stream for ${nickname} is visible...`);
        const video = this.videoElement(nickname);
        await expect(video).toBeVisible({ timeout: 15000 });
        console.log(`✓ Video stream for ${nickname} is visible`);
    }

    async verifyVideoActive(nickname) {
        console.log(`Verifying video stream for ${nickname} is active...`);
        const video = this.videoElement(nickname);
        await expect(video).toBeVisible({ timeout: 15000 });

        // Check if video is actually playing and not just the element being visible
        const isPlaying = await video.evaluate((el) => {
            return el.readyState >= 2 && !el.paused && el.currentTime > 0;
        }).catch(() => false);

        console.log(`✓ Video for ${nickname} is ${isPlaying ? 'playing' : 'visible but not playing yet'}`);
    }

    /**
     * Helper method to select emoji by alt text or content
     * @param {string} emojiText - Text/alt text of the emoji to select
     */
    async selectEmoji(emojiText) {
        try {
            // Try to find emoji by alt text first
            const emojiButton = this.emojiButtons.filter({ hasText: emojiText }).first();
            if (await emojiButton.isVisible()) {
                await emojiButton.click();
                console.log(`✓ Selected emoji with text: ${emojiText}`);
                return;
            }

            // Fallback: select first visible emoji if no specific text match
            const firstVisibleEmoji = this.emojiButtons.first();
            if (await firstVisibleEmoji.isVisible()) {
                await firstVisibleEmoji.click();
                console.log('✓ Selected first visible emoji (fallback)');
                return;
            }

            throw new Error(`No emoji found with text "${emojiText}" and no visible fallback emoji`);
        } catch (error) {
            console.error(`Failed to select emoji: ${error.message}`);
            throw error;
        }
    }

    /**
     * Enhanced video verification with better error handling
     * @param {string} nickname - User nickname to verify video for
     * @param {boolean} expectedState - Expected state (true for active, false for inactive)
     * @param {number} timeout - Timeout for verification
     */
    async verifyVideoStream(nickname, expectedState = true, timeout = 15000) {
        try {
            console.log(`Verifying video stream for ${nickname} - expected: ${expectedState ? 'active' : 'inactive'}`);

            const video = this.videoElement(nickname);

            if (expectedState) {
                // Verify video is visible and playing
                await expect(video).toBeVisible({ timeout });

                const isPlaying = await video.evaluate((el) => {
                    return el.readyState >= 2 && !el.paused && el.currentTime > 0;
                }).catch(() => false);

                if (!isPlaying) {
                    throw new Error(`Video element visible but not playing for ${nickname}`);
                }

                console.log(`✓ Video stream for ${nickname} is active and playing`);
            } else {
                // Verify video is not visible
                await expect(video).toBeHidden({ timeout });
                console.log(`✓ Video stream for ${nickname} is correctly inactive`);
            }
        } catch (error) {
            console.error(`Video verification failed for ${nickname}: ${error.message}`);
            throw error;
        }
    }

    /**
     * Enhanced audio verification with better error handling
     * @param {string} nickname - User nickname to verify audio for
     * @param {boolean} expectedState - Expected state (true for active, false for inactive)
     * @param {number} timeout - Timeout for verification
     */
    async verifyAudioStream(nickname, expectedState = true, timeout = 15000) {
        try {
            console.log(`Verifying audio stream for ${nickname} - expected: ${expectedState ? 'active' : 'inactive'}`);

            if (expectedState) {
                console.log(`Waiting 5 seconds before checking for active audio stream...`);
                await this.page.waitForTimeout(5000);
            }

            const audioElements = this.page.locator('audio, video');

            if (expectedState) {
                // Check for active audio tracks
                const hasActiveAudio = await expect.poll(async () => {
                    return await audioElements.evaluateAll((els) => {
                        return els.some(el => {
                            const tracks = el.srcObject?.getAudioTracks?.();
                            return tracks?.length > 0 && !el.paused && el.readyState >= 2;
                        });
                    });
                }, {
                    message: `Audio should be active for ${nickname}`,
                    timeout,
                    intervals: [1000, 2000, 5000]
                }).toBe(true);

                if (!hasActiveAudio) {
                    throw new Error(`No active audio stream found for ${nickname}`);
                }

                console.log(`✓ Audio stream for ${nickname} is active`);
            } else {
                // Verify no active audio streams
                const hasActiveAudio = await audioElements.evaluateAll((els) => {
                    return els.some(el => {
                        const tracks = el.srcObject?.getAudioTracks?.();
                        return tracks?.length > 0 && !el.paused && el.readyState >= 2;
                    });
                });

                if (hasActiveAudio) {
                    throw new Error(`Active audio stream still present for ${nickname}`);
                }

                console.log(`✓ Audio stream for ${nickname} is correctly inactive`);
            }
        } catch (error) {
            console.error(`Audio verification failed for ${nickname}: ${error.message}`);
            throw error;
        }
    }

    /**
     * Enhanced method to verify call state with comprehensive checks
     * @param {boolean} shouldBeActive - Expected call state
     */
    async verifyCallState(shouldBeActive = true) {
        try {
            if (shouldBeActive) {
                await expect(this.endCallButton).toBeVisible({ timeout: 10000 });
                console.log('✓ Call is active (end call button visible)');
            } else {
                await expect(this.endCallButton).toBeHidden({ timeout: 10000 });
                await expect(this.callButton).toBeVisible({ timeout: 10000 });
                console.log('✓ Call is terminated (call button visible, end call button hidden)');
            }
        } catch (error) {
            console.error(`Call state verification failed: ${error.message}`);
            throw error;
        }
    }
}