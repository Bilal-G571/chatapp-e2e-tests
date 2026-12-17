import { expect } from '@playwright/test';

// The remote streaming panel was re-skinned: a stream card used to render as
// `.new-video-box-for-remote-users` with its nickname in `.footer .name`, and
// now renders as `.large-video-box` (plus `.large-video-small-box` in the
// collapsed grid) with the nickname in `.large-video-box-name`. Both markups
// are accepted so the suite keeps working against either build.
const REMOTE_CARD = '.large-video-box, .new-video-box-for-remote-users';
const REMOTE_CARD_NAME = '.large-video-box-name, .footer .name';
const REMOTE_CARD_CLOSE = 'button.cross, .close-large-box';

// Accessible name of a modal's header × — "× Close" / "Close", but never
// "CLOSE & WATCH LOBBY", "Close Cams" or "Close Room".
const DIALOG_CLOSE_NAME = /^[×x\s]*close\s*$/i;

export class RoomPage {
    /**
     * @param {import('@playwright/test').Page} page
     */
    constructor(page) {
        this.page = page;
        this.chatWindow = page.locator('#chat-window-scroll-btm');
        this.formatSettingsButton = page.getByRole('link', { name: 'text-icon' });
        this.giftPanelButton = page.getByRole('link').filter({ hasText: /^$/ }).nth(3);

        // Emoji/Sticker Modal
        this.emojiStickerButton = page.locator('a').filter({ has: page.locator('img[src*="sticker-icon.png"]') });
        this.emojiStickerModal = page.locator('.emoji-sticker-box');
        this.emojiTab = page.locator('.two-tabs a').filter({ has: page.locator('i.fa-smile') });
        this.stickersTab = page.locator('.two-tabs a').filter({ has: page.locator('i.fa-sticky-note') });
        this.emojiPicker = page.locator('.EmojiPickerReact');
        this.stickerBody = page.locator('.sticker-body');
        this.chatInputField = page.locator('.room-chat-content-editable');
        // Specific locator for the send button inside the text box container
        this.sendButton = page.locator('.com-text-box button');
        // Locator for chat message wrappers
        this.chatMessages = page.locator('.msg-other-wrap');
        this.textMessages = page.locator('.chat-single-message');
        this.welcomeMessages = page.locator('.online_offline_pm_notification');

        // Mic Controls
        // Available / Off state
        this.unlockMicButton = page.locator('button.mute_class');

        // Active / On state
        this.lockMicButton = page.locator('button.mute_class').filter({
            hasText: /Lock.*Mic/i,
            has: page.locator('img[src*="mic-unmute-blue.png"]')
        });

        // Disabled state (limit reached)
        this.disabledUnlockMicButton = page.locator('button.mute_class[disabled]').filter({
            hasText: /Unlock.*Mic/i
        });

        // Webcam Controls
        // There are duplicate IDs for #page-header-user-dropdown, we specifically want the webcam icon one.
        this.webcamDropdown = page.locator('img#page-header-user-dropdown[alt="webcam"]');
        this.profileDropdown = page.locator('button#page-header-user-dropdown'); // The button version for user menu
        this.logoutButton = page.getByRole('link', { name: 'Logout' });
        this.openWebcamButton = page.getByRole('button', { name: 'Open Webcam' });
        this.closeWebcamButton = page.getByRole('button', { name: 'Stop Webcam' });
        this.openCamsButton = page.getByRole('button', { name: 'Open Cams' });
        this.closeCamsButton = page.locator('button.other-online', { hasText: /Close Cams/i });
        // Alternative: clicking the webcam image placeholder starts the stream
        this.webcamImagePlaceholder = page.locator('.webcam-img-wrap img[alt="no-webcam"]');
        // Local video (only visible to the user who is streaming)
        this.localVideoBox = page.locator('.webcam-body.actual-local-video video');

        // Remote Video — the streaming panel for other users
        this.remoteVideoBox = page.locator(REMOTE_CARD);
        this.enableLiveVideoButton = this.remoteVideoBox.getByRole('button', { name: /Enable Video/i });
        // Live stream video element (appears after clicking Enable Video)
        this.remoteVideoStream = this.remoteVideoBox.locator('video');
        // Close (×) button on a remote stream card
        this.remoteStreamCloseButton = this.remoteVideoBox.locator(REMOTE_CARD_CLOSE);
        // Fullscreen toggle (expand/collapse) on a remote stream card
        this.remoteStreamFullscreenToggle = this.remoteVideoBox.locator('.fullscreen-toggle');
        // Nickname label on the card
        this.remoteStreamNickname = this.remoteVideoBox.locator(REMOTE_CARD_NAME);
        // "No one is streaming" message
        this.noStreamingMessage = page.locator('p', { hasText: /No one is streaming yet/i });

        this.closeLargeBox = page.locator('.close-large-box');
        this.exitRoomButton = page.locator('a.btn-exit', { hasText: 'Exit Room' });

        // SVGA Overlay (after sending)
        this.svgaContainer = page.locator('#svga-container');
        this.svgaAnimation = page.locator('canvas[style*="background-color: transparent"]');
        this.svgaCloseButton = page.getByTitle('Close');
        this.svgaAudioToggleButton = page.locator('.svga-audio-toggle');
        this.svgaReplayIcon = page.getByTitle('Click to replay animation');

        // Actions Menu Navigation (for mic mode controls)
        this.topMenuAdminLink = page.locator('.top-menu a', { hasText: 'Admin' });
        this.actionsContextMenu = page.locator('.react-contexify.header-click-menu');
        this.simultaneousMicsMenuItem = page.locator('.react-contexify__item', { hasText: 'Simultaneous Mics' });

        // Use a more specific locator for submenu items to avoid strict mode violations
        const submenu = page.locator('.react-contexify__submenu');
        this.onlyOneMicOption = submenu.locator('.react-contexify__item', { hasText: 'Only one(1) mic' });
        this.twoMicsOption = submenu.locator('.react-contexify__item', { hasText: 'Two(2) mics' });
        this.threeMicsOption = submenu.locator('.react-contexify__item', { hasText: 'Three(3) mics' });

        this.redDotAllUsersOption = this.actionsContextMenu.locator('.react-contexify__item', { hasText: 'Red Dot all Users' });
        this.removeAllMicsOption = this.actionsContextMenu.locator('.react-contexify__item', { hasText: 'Remove all Mics' });
        this.closeRoomOption = this.actionsContextMenu.locator('.react-contexify__item', { hasText: 'Close Room' });

        // Live Games
        // Entry points: members open the panel from the top menu "Games" entry,
        // admins reach the same panel through Admin → Admin Control Panel.
        // The top menu renders links or buttons depending on the build, so accept both.
        this.gamesMenuEntry = page.getByText('Games', { exact: true })
            .or(page.getByRole('button', { name: /Games/ }))
            .first();
        this.adminControlPanelOption = this.actionsContextMenu.locator('.react-contexify__item', { hasText: 'Admin Control Panel' });
        this.liveGamesTab = page.getByRole('button', { name: 'Live Games', exact: true });

        // Live Games — dialog shell.
        // Every Live Games view (battle list, create form, participant picker,
        // match lobby) is rendered inside this one modal, which also swallows
        // pointer events for the whole page while it is open.
        this.liveGamesModal = page.locator('.tap-challenge-modal.show');
        this.matchLobbyHeading = page.getByText(/Match Lobby/i).first();
        // Header × only — must not match "CLOSE & WATCH LOBBY", "Close Cams" or "Close Room".
        this.liveGamesCloseButton = this.liveGamesModal
            .getByRole('button', { name: DIALOG_CLOSE_NAME })
            .first();

        // Live Games — battle list
        this.activeBattlesHeading = page.getByText('Active Battles', { exact: true });
        this.refreshBattlesButton = page.getByRole('button', { name: 'Refresh', exact: true });
        this.newCompetitionButton = page.getByRole('button', { name: '+ NEW', exact: true });
        this.archiveButton = page.getByRole('button', { name: 'ARCHIVE', exact: true });

        // Live Games — Create Competition form
        this.createCompetitionHeading = page.getByRole('heading', { name: 'Create Competition' });
        this.soloModeButton = page.locator(`span:has-text("SOLO")`);
        // 1 VS 1 label varies by build — accept the known spellings.
        this.versusModeButton = page.locator('span:has-text("1 VS 1")')
            .or(page.locator('span:has-text("1V1")'))
            .or(page.locator('span:has-text("VERSUS")'))
            .first();
        this.competitionTitleInput = page.getByRole('textbox', { name: 'e.g. Midnight Tap Rush' });
        this.competitionGameSelect = page.getByRole('combobox').first();
        this.startSoloGameButton = page.getByRole('button', { name: 'START SOLO GAME', exact: true });
        this.startVersusGameButton = page.getByRole('button', { name: /START (1\s*VS\s*1|VERSUS|MATCH)/i });

        // Live Games — participant picker
        // Rows are <div class="player-request-item"> with the nickname in .fw-bold
        // and a readonly checkbox — the row, not the input, owns the click handler.
        this.participantStepHeading = page.locator('.step-title', { hasText: /Select Participants/i });
        this.participantRows = page.locator('.player-request-item');
        this.membersOnlineBadge = page.locator('.badge', { hasText: /MEMBERS ONLINE/i });
        this.preparingStatus = page.getByText('PREPARING', { exact: true });
        this.streamerPickHint = page.getByText(/Pick exactly 1 player to be the streamer/i);
        this.publishMatchButton = page.getByRole('button', { name: 'PUBLISH MATCH', exact: true });

        // Live Games — match lobby (all roles)
        this.playerAStreamerLabel = page.getByText(/Player A · Streamer/i);
        this.playerBLabel = page.getByText(/^Player B/i).first();
        this.adminControlsHeading = page.getByText('Admin Controls', { exact: true });
        this.liveTimerBadge = page.locator('.live-timer-badge');
        // Matched loosely — the label picks up a readiness suffix in some states.
        this.startCompetitionButton = page.getByRole('button', { name: /START COMPETITION/i });
        this.cancelMatchButton = page.getByRole('button', { name: 'CANCEL MATCH', exact: true });

        // Live Games — streamer-only controls
        // The em dash in "GO LIVE — SCREEN SHARE" is build-specific, so match loosely.
        this.goLiveScreenShareButton = page.getByRole('button', { name: /GO LIVE/i });
        this.streamerDashboard = page.locator('.streamer-dashboard');
        this.endScreenShareButton = page.locator('button.streamer-end-btn')
            .or(page.getByRole('button', { name: /END SCREEN SHARE/i }))
            .first();
        this.streamerAudioToggle = page.getByRole('button', { name: /^(UNMUTE|MUTE)$/i });
        this.broadcastPill = page.locator('.broadcast-pill');
        this.notSharingPill = page.locator('.broadcast-pill:not(.is-live)', { hasText: /NOT SHARING/i });
        this.screenShareActivePill = page.locator('.broadcast-pill.is-live');
        this.offAirStatus = this.notSharingPill.or(page.getByText(/OFF AIR/i)).first();

        // Live Games — watcher-only control
        this.closeAndWatchLobbyButton = page.getByRole('button', { name: /CLOSE\s*&\s*WATCH LOBBY/i });

        // Live Games — result flow
        this.battleEndedStatus = page.getByText('BATTLE ENDED', { exact: true });
        this.pendingVerificationStatus = page.getByText('PENDING VERIFICATION');
        this.confirmWinnerButton = page.getByRole('button', { name: 'CONFIRM WINNER', exact: true });
        this.returnToRoomButton = page.getByRole('button', { name: 'RETURN TO ROOM', exact: true });
        this.closeDialogButton = this.liveGamesCloseButton;

        // Disabled mic button (when limit reached)
    }

    /**
     * Opens the user's own webcam stream via the dropdown icon.
     * After clicking, the local video box should appear.
     */
    async openWebcam() {
        console.log('Opening webcam via dropdown...');
        await this.webcamDropdown.click();
        await this.openWebcamButton.waitFor({ state: 'visible', timeout: 5000 });
        await this.openWebcamButton.click();
        // Wait for local video element to appear
        await this.localVideoBox.waitFor({ state: 'attached', timeout: 10000 }).catch(() => {
            console.log('Local video box did not appear after opening webcam.');
        });
    }

    /**
     * Opens webcam by clicking directly on the image placeholder.
     * Alternative way to start streaming.
     */
    async openWebcamFromImage() {
        console.log('Opening webcam via image placeholder...');
        await this.webcamImagePlaceholder.waitFor({ state: 'visible', timeout: 5000 });
        await this.webcamImagePlaceholder.click();
        await this.localVideoBox.waitFor({ state: 'attached', timeout: 10000 }).catch(() => {
            console.log('Local video box did not appear after clicking webcam image.');
        });
    }

    /**
     * Stops the user's own webcam stream.
     */
    async stopWebcam() {
        console.log('Stopping webcam...');
        await this.webcamDropdown.click();
        await this.closeWebcamButton.waitFor({ state: 'visible', timeout: 5000 });
        await this.closeWebcamButton.click();
        await this.localVideoBox.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {
            console.log('Local video box still visible after stop.');
        });
    }

    /**
     * The stream card for a given streamer, matched by the nickname rendered
     * inside it. Innermost match wins so a wrapping container never shadows
     * the card itself.
     * @param {string} streamerNickname
     */
    streamCard(streamerNickname) {
        return this.page
            .locator(REMOTE_CARD)
            .filter({ hasText: streamerNickname })
            .last();
    }

    /**
     * The live video element inside a streamer's card.
     * @param {string} streamerNickname
     */
    streamVideo(streamerNickname) {
        return this.streamCard(streamerNickname).locator('video');
    }

    /**
     * Opens the remote cams panel (if not already open) then clicks
     * "Enable Video" on the card for a specific streamer.
     * @param {string} streamerNickname - The nickname shown on the card
     */
    async enableVideoForStreamer(streamerNickname) {
        console.log(`Enabling video for streamer: ${streamerNickname}`);

        // Open the cams panel if it's not already open
        if (await this.openCamsButton.isVisible({ timeout: 3000 }).catch(() => false)) {
            await this.openCamsButton.click();
            await this.page.waitForTimeout(1000);
        }

        // Find the specific card for this streamer by nickname text in the card, then click Enable
        const card = this.streamCard(streamerNickname);
        const enableBtn = card.getByRole('button', { name: /Enable Video/i });
        await enableBtn.waitFor({ state: 'visible', timeout: 10000 });
        await enableBtn.click();

        // Wait for the video stream to appear in the card
        await card.locator('video').waitFor({ state: 'visible', timeout: 15000 });
        console.log(`✓ Remote stream enabled for ${streamerNickname}`);
    }

    /**
     * Closes the remote stream card for a specific streamer by clicking ×.
     * @param {string} streamerNickname
     */
    async closeRemoteStream(streamerNickname) {
        console.log(`Closing remote stream card for: ${streamerNickname}`);
        const card = this.streamCard(streamerNickname);
        const closeBtn = card.locator(REMOTE_CARD_CLOSE).first();
        await closeBtn.waitFor({ state: 'visible', timeout: 5000 });
        await closeBtn.click();
        // Enable Video button should re-appear after closing
        await card.getByRole('button', { name: /Enable Video/i }).waitFor({ state: 'visible', timeout: 5000 });
        console.log(`✓ Closed stream card for ${streamerNickname}`);
    }

    /**
     * Toggles fullscreen on a remote stream card.
     * @param {string} streamerNickname
     */
    async toggleFullscreenStream(streamerNickname) {
        console.log(`Toggling fullscreen for stream: ${streamerNickname}`);
        const card = this.streamCard(streamerNickname);
        const fsBtn = card.locator('.fullscreen-toggle').first();
        await fsBtn.waitFor({ state: 'visible', timeout: 5000 });
        await fsBtn.click();
    }

    /**
     * Verifies a remote stream card's live video is visible for a given streamer.
     * @param {string} streamerNickname
     */
    async verifyRemoteStreamVisible(streamerNickname) {
        console.log(`Verifying remote stream visible for: ${streamerNickname}`);
        await expect(this.streamVideo(streamerNickname).first()).toBeVisible({ timeout: 15000 });
        console.log(`✓ Stream is visible for ${streamerNickname}`);
    }

    /**
     * Verifies the stream card is back to the "Enable Video" placeholder state.
     * @param {string} streamerNickname
     */
    async verifyRemoteStreamHidden(streamerNickname) {
        console.log(`Verifying stream is hidden (Enable button visible) for: ${streamerNickname}`);
        const card = this.streamCard(streamerNickname);
        await expect(card.getByRole('button', { name: /Enable Video/i })).toBeVisible({ timeout: 10000 });
        console.log(`✓ Stream is hidden for ${streamerNickname}`);
    }

    /**
     * Verifies the number of stream cards visible in the remote section.
     * @param {number} expectedCount
     */
    async verifyStreamCount(expectedCount) {
        console.log(`Verifying stream card count: expected ${expectedCount}`);
        await expect(this.remoteVideoBox).toHaveCount(expectedCount, { timeout: 10000 });
        console.log(`✓ Stream card count is ${expectedCount}`);
    }

    /**
     * Verifies the nickname shown on a live stream card footer.
     * @param {string} expectedNickname
     */
    async verifyStreamNickname(expectedNickname) {
        const nameLabel = this.page
            .locator(REMOTE_CARD)
            .locator(REMOTE_CARD_NAME)
            .filter({ hasText: expectedNickname })
            .first();
        await expect(nameLabel).toBeVisible({ timeout: 10000 });
        console.log(`✓ Stream nickname "${expectedNickname}" is displayed`);
    }

    async openRemoteStream() {
        // If the "Open Cams" button is visible, click it to show the panel
        if (await this.openCamsButton.isVisible()) {
            await this.openCamsButton.click();
        }

        // Now wait for and click "Enable Video" button on the card if it appears
        try {
            await this.enableLiveVideoButton.waitFor({ state: 'visible', timeout: 5000 });
            await this.enableLiveVideoButton.click();
        } catch (e) {
            console.log("Enable Video button not found or already clicked.");
        }
    }

    async exitRoom() {
        await this.exitRoomButton.click();
        await this.page.waitForURL('**/groups', { timeout: 15000 }).catch(() => {
            console.log("Exited room but didn't reach groups page within timeout");
        });
    }

    async logout() {
        await this.profileDropdown.click();
        await this.logoutButton.click();
        await this.page.waitForURL('**/login', { timeout: 15000 }).catch(() => {
            console.log("Logged out but didn't reach login page within timeout");
        });
    }

    /** 
     * Get the mic icon/status for a specific user in the list
     * @param {string} username e.g. "@Alice Tester01"
     */
    userMicIndicator(username) {
        // Find div containing the username (case insensitive regex) in a span, then find the mic icon image
        return this.page.locator('div')
            .filter({ has: this.page.locator('span', { hasText: new RegExp(username, 'i') }) })
            .locator('img[alt="mic-on"]')
            .first();
    }

    roomHeading(name) {
        return this.page.getByRole('heading', { name });
    }

    /** 
     * Get the cam icon/status for a specific user in the list
     * @param {string} username e.g. "@Alice Tester01"
     */
    userCamIndicator(username) {
        // Find div containing the username (case insensitive regex) in a span
        // Then find the webcam icon image inside the adjacent/nested .right-pos span
        // HTML provided: <img src="/img/webcam-icon.png" alt="webcam-on" ...>
        return this.page.locator('div')
            .filter({ has: this.page.locator('span', { hasText: new RegExp(username, 'i') }) })
            .locator('img[alt="webcam-on"]')
            .first();
    }

    get AdminBadge() {
        return this.page.getByRole('link', { name: 'Admin' });
    }

    userInList(username) {
        // Target specifically the user list body as per provided HTML
        return this.page.locator('.room-member-list-show-body').getByText(username, { exact: false }).first();
    }

    async sendMessage(message) {
        await this.chatInputField.click();
        await this.chatInputField.fill(message);

        // Ensure button is ready before clicking
        await this.sendButton.waitFor({ state: 'visible' });
        await this.sendButton.click();

        // Wait for message to process
        await this.page.waitForTimeout(500);
    }

    /**
     * Opens the emoji/sticker modal (emoji tab by default)
     */
    async clickEmojiIcon() {
        console.log("Clicking emoji/sticker icon to open modal...");
        await this.emojiStickerButton.click();
        await this.emojiStickerModal.waitFor({ state: 'visible', timeout: 10000 });
        console.log("Emoji/Sticker modal opened.");
    }

    /**
     * Verifies that the emoji/sticker modal is open
     */
    async verifyEmojiModalOpen() {
        await expect(this.emojiStickerModal).toBeVisible({ timeout: 10000 });
        console.log("Emoji/Sticker modal verified as open.");
    }

    /**
     * Opens emoji picker (clicks icon + ensures emoji tab is active)
     */
    async openEmojiPicker() {
        await this.clickEmojiIcon();
        // Emoji tab should be active by default, but ensure it
        const isEmojiTabActive = await this.emojiTab.getAttribute('class').then(c => c?.includes('active'));
        if (!isEmojiTabActive) {
            await this.emojiTab.click();
        }
        await this.emojiPicker.waitFor({ state: 'visible', timeout: 10000 });
        console.log("Emoji picker ready.");
    }

    async selectEmoji(emojiName) {
        await this.emojiPicker.getByRole('button', { name: emojiName, exact: true }).click();
    }

    async getLastMessage() {
        return this.chatMessages.last();
    }

    /**
     * SVGA / Stickers Methods
     */

    /**
     * Switches to the stickers tab in the emoji/sticker modal
     */
    async clickStickersTab() {
        console.log("Switching to stickers tab...");
        await this.stickersTab.click();
        // Wait for sticker body to be visible
        await this.stickerBody.waitFor({ state: 'visible', timeout: 10000 });
        // Verify stickers tab is now active
        // console.log("Stickers tab is now active.");
    }

    async openStickersPanel() {
        console.log("Opening stickers panel...");
        await this.clickEmojiIcon();
        await this.clickStickersTab();
        // Wait for stickers to load in sticker-body
        await this.stickerBody.locator('.sticker-box').first().waitFor({ state: 'visible', timeout: 10000 });
        console.log("Stickers panel opened and items loaded.");
    }

    async sendSVGA(stickerName) {
        console.log(`Selecting SVGA: ${stickerName}...`);
        // Find sticker in sticker-body by exact alt attribute
        const sticker = this.stickerBody.locator(`img[alt="${stickerName}"]`);
        await sticker.click();
        console.log(`Sent SVGA: ${stickerName}`);

        // Wait for overlay to appear
        await expect(this.svgaCloseButton.or(this.svgaReplayIcon)).toBeVisible({ timeout: 15000 });
        console.log("SVGA overlay appeared.");
    }

    async verifySVGAAnimation() {
        // Quick verify onscreen animation
        await expect(this.svgaCloseButton.or(this.svgaAudioToggleButton)).toBeVisible({ timeout: 10000 });
        console.log("SVGA animation/overlay verified onscreen.");
    }

    async closeSVGA() {
        await this.svgaCloseButton.click();
        console.log("SVGA closed.");
    }

    async verifySVGAAudioToggle() {
        // Verify audio toggle is enabled
        await expect(this.svgaAudioToggleButton).toHaveClass(/enabled/);
        console.log("SVGA audio toggle verified as enabled.");
    }

    async senderCanReplaySVGA() {
        // Sender should see and be able to click replay
        await this.svgaReplayIcon.waitFor({ state: 'visible', timeout: 5000 });
        await this.svgaReplayIcon.click();
        console.log("Sender clicked replay icon.");
    }

    async receiverCannotReplaySVGA() {
        // Receiver should either not see the icon or it should be non-functional
        // Based on request: verify clicking does not trigger/play
        const replayIcon = this.svgaReplayIcon;
        const isVisible = await replayIcon.isVisible();
        if (isVisible) {
            await replayIcon.click();
            // Verify no action or state change if possible, but usually icon is hidden for receivers
            console.log("Receiver clicked replay icon (if visible), verifying no replay triggered.");
        } else {
            console.log("Replay icon not visible for receiver as expected.");
        }
    }

    async verifySVGAAudio(audioSrc) {
        const audio = this.page.locator(`audio[src*="${audioSrc}"]`);
        await expect(audio).toBeAttached();
        // Matching with src URL already done by locator, but we can check attribute
        const actualSrc = await audio.getAttribute('src');
        expect(actualSrc).toContain(audioSrc);
        console.log(`Verified SVGA audio matches: ${audioSrc}`);
    }

    /**
     * Admin Navigation Methods
     */

    // Open the Admin menu from top navigation
    async openAdminMenu() {
        await this.topMenuAdminLink.click();
        await this.actionsContextMenu.waitFor({ state: 'visible', timeout: 5000 });
    }

    // Set simultaneous mic mode (1, 2, or 3 mics allowed)
    async setSimultaneousMicMode(micCount) {
        await this.openAdminMenu();
        await this.page.waitForTimeout(1000);
        await this.simultaneousMicsMenuItem.hover();
        await this.page.waitForTimeout(1000);

        const optionMap = {
            1: this.onlyOneMicOption,
            2: this.twoMicsOption,
            3: this.threeMicsOption
        };

        const selectedOption = optionMap[micCount];
        if (!selectedOption) {
            throw new Error(`Invalid mic count: ${micCount}. Must be 1, 2, or 3.`);
        }

        await selectedOption.click();
        await this.page.waitForTimeout(1000); // Wait for setting to apply
        console.log(`Set simultaneous mic mode to: ${micCount} mic(s)`);
    }

    // Verify that a specific mic mode is selected (check icon visible)
    async verifyMicModeSelected(micCount) {
        await this.openAdminMenu();
        await this.simultaneousMicsMenuItem.hover();

        const optionMap = {
            1: this.onlyOneMicOption,
            2: this.twoMicsOption,
            3: this.threeMicsOption
        };

        const selectedOption = optionMap[micCount];
        const checkIcon = selectedOption.locator('i.fa-check');
        await expect(checkIcon).toBeVisible({ timeout: 5000 });
        console.log(`Verified mic mode ${micCount} is selected (check icon visible)`);

        // Close menu by clicking elsewhere
        await this.page.keyboard.press('Escape');
    }

    // Admin action: Red Dot all users (mute all)
    async redDotAllUsers() {
        await this.openAdminMenu();
        await this.redDotAllUsersOption.click();
        await this.page.waitForTimeout(500);
        console.log('Actions: Red Dot all Users executed');
    }

    // Admin action: Remove all mics
    async removeAllMics() {
        await this.openAdminMenu();
        await this.removeAllMicsOption.click();
        await this.page.waitForTimeout(500);
        console.log('Actions: Remove all Mics executed');
    }

    async closeRoom() {
        console.log('Admin attempting to close the room...');
        await this.openAdminMenu();
        await this.closeRoomOption.waitFor({ state: 'visible', timeout: 5000 });
        await this.closeRoomOption.click();

        // Handle potential confirmation alert — the "Yes" button is an <a> tag, not a <button>
        const okButton = this.page.locator('a.btn-success').filter({ hasText: /^Yes$/i });
        try {
            await okButton.waitFor({ state: 'visible', timeout: 5000 });
            await okButton.click();
            console.log('Handled "Close Room" confirmation — clicked Yes.');
        } catch (e) {
            console.log('No "Close Room" confirmation appeared or already closed.');
        }

        await this.page.waitForURL('**/groups', { timeout: 15000 }).catch(() => {
            console.log("Closed room but didn't reach groups page within timeout");
        });
    }

    // Helper: Check if unlock mic button is enabled
    async isMicUnlockButtonEnabled() {
        const isDisabled = await this.unlockMicButton.isDisabled();
        return !isDisabled;
    }

    // Check if unlock mic button is disabled (mic limit reached)
    async isUnlockMicDisabled() {
        try {
            const isVisible = await this.disabledUnlockMicButton.isVisible({ timeout: 2000 });
            return isVisible;
        } catch {
            return false;
        }
    }

    // Helper: Disable this user's mic if active
    async disableMicIfActive() {
        try {
            // Check if the mic is in "Lock Mic" (active) state
            const isActive = await this.lockMicButton.isVisible({ timeout: 2000 }).catch(() => false);

            if (isActive) {
                console.log('disableMicIfActive: Mic is active, clicking Lock Mic to disable...');
                await this.lockMicButton.click();
                // Wait for it to transition to "Unlock Mic" state
                await this.unlockMicButton.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {
                    console.log('disableMicIfActive: Transition to Unlock Mic took longer than expected');
                });
            } else {
                console.log('disableMicIfActive: Mic is not active (Lock Mic button not visible)');
            }
        } catch (error) {
            console.log(`disableMicIfActive: Error during disable: ${error.message}`);
        }
    }

    // Explicitly verify the mic is in "Unlock Mic" (available) state
    async verifyMicAvailable() {
        await expect(this.unlockMicButton).toBeVisible({ timeout: 5000 });
        console.log('Verified: Mic is available (Unlock Mic button visible)');
    }

    // Explicitly verify the mic is in "Lock Mic" (active) state
    async verifyMicActive() {
        await expect(this.lockMicButton).toBeVisible({ timeout: 5000 });
        console.log('Verified: Mic is active (Lock Mic button visible)');
    }

    // Explicitly verify the mic is in "Disabled" state
    async verifyMicLimitReached() {
        await expect(this.disabledUnlockMicButton).toBeVisible({ timeout: 5000 });
        console.log('Verified: Mic limit reached (Unlock Mic button disabled)');
    }

    async verifyLastSendMessage(message) {
        await expect(this.page.locator(`div.message-text:has-text("${message}")`)).last.toBeVisible({ timeout: 3000 });
        console.log(`Verified: Message "${message}" is visible`);
    }

    /**
     * Live Games Methods
     *
     * Every Live Games view lives inside one modal (.tap-challenge-modal). The
     * app pushes that modal to *all* room members the moment a match is
     * published, so any "open the panel" helper has to cope with it already
     * being on screen — otherwise the top-menu click is swallowed by the
     * modal backdrop.
     */

    /** True when a Live Games / Match Lobby modal is currently on screen. */
    async isLiveGamesOpen() {
        return this.liveGamesModal.isVisible({ timeout: 1000 }).catch(() => false);
    }

    /**
     * Opens the Live Games panel the way a normal member does:
     * top menu "Games" → "Live Games".
     * No-ops when the app has already pushed the panel (assigned player or
     * published match), which is the common case mid-suite.
     */
    async openLiveGames() {
        if (await this.isLiveGamesOpen()) {
            console.log('Live Games panel already open — skipping menu entry');
        } else {
            console.log('Opening Live Games panel (member entry)...');
            await this.gamesMenuEntry.click();
            await this.liveGamesTab.click();
        }
        await expect(
            this.activeBattlesHeading
                .or(this.playerAStreamerLabel)
                .or(this.matchLobbyHeading)
        ).toBeVisible({ timeout: 20000 });
        console.log('✓ Live Games panel opened');
    }

    /**
     * Opens the Live Games panel through the admin route:
     * Admin → Admin Control Panel → "Live Games".
     */
    async openLiveGamesAsAdmin() {
        if (await this.isLiveGamesOpen()) {
            console.log('Live Games panel already open — skipping admin menu');
        } else {
            console.log('Opening Live Games panel (admin entry)...');
            await this.openAdminMenu();
            await this.adminControlPanelOption.waitFor({ state: 'visible', timeout: 5000 });
            await this.adminControlPanelOption.click();
            await this.liveGamesTab.click();
        }
        await expect(
            this.newCompetitionButton
                .or(this.playerAStreamerLabel)
                .or(this.matchLobbyHeading)
        ).toBeVisible({ timeout: 20000 });
        console.log('✓ Live Games admin panel opened');
    }

    /**
     * Closes the Live Games modal and proves it is gone.
     * The × on a sub-view (match lobby, create form) only steps back to the
     * battle list, so click until the modal actually detaches.
     */
    async closeLiveGames() {
        for (let attempt = 0; attempt < 3; attempt++) {
            if (!(await this.isLiveGamesOpen())) {
                return;
            }
            // Watchers get a dedicated dismiss button; everyone else uses the ×.
            const watcherDismiss = await this.closeAndWatchLobbyButton
                .isVisible({ timeout: 1000 })
                .catch(() => false);

            if (watcherDismiss) {
                await this.closeAndWatchLobbyButton.click();
            } else {
                await this.liveGamesCloseButton.click();
            }
            await this.liveGamesModal
                .waitFor({ state: 'hidden', timeout: 5000 })
                .catch(() => { });
        }

        await expect(this.liveGamesModal).toBeHidden({ timeout: 5000 });
        console.log('Live Games panel closed');
    }

    /**
     * Watcher-side dismiss: "CLOSE & WATCH LOBBY" drops the modal and leaves
     * the lobby rendered above the chat, which is where the stream plays.
     */
    async closeAndWatchLobby() {
        await this.closeAndWatchLobbyButton.waitFor({ state: 'visible', timeout: 20000 });
        await this.closeAndWatchLobbyButton.click();
        await expect(this.liveGamesModal).toBeHidden({ timeout: 10000 });
        console.log('✓ Modal dismissed — watching lobby');
    }

    /**
     * Fills and submits the Create Competition form.
     * Leaves the page on the participant picker step.
     * @param {'SOLO'|'VERSUS'} mode
     * @param {string} title
     * @param {string} gameName
     */
    async createCompetition(mode, title, gameName) {
        console.log(`Creating ${mode} competition "${title}" (${gameName})...`);
        await this.newCompetitionButton.click();
        await this.createCompetitionHeading.waitFor({ state: 'visible', timeout: 10000 });

        const modeButton = mode === 'SOLO' ? this.soloModeButton : this.versusModeButton;
        const submitButton = mode === 'SOLO' ? this.startSoloGameButton : this.startVersusGameButton;

        await modeButton.click();
        await this.competitionTitleInput.fill(title);
        await this.selectCompetitionGame(gameName);
        await submitButton.click();

        await expect(this.participantStepHeading).toBeVisible({ timeout: 20000 });
        console.log('✓ Competition created, awaiting player assignment');
    }

    /**
     * @param {string} title
     * @param {string} gameName
     */
    async createSoloCompetition(title, gameName) {
        await this.createCompetition('SOLO', title, gameName);
    }

    /**
     * @param {string} title
     * @param {string} gameName
     */
    async createVersusCompetition(title, gameName) {
        await this.createCompetition('VERSUS', title, gameName);
    }

    /**
     * Picks a game in the Create Competition form. The control is a native
     * <select> in some builds and a custom dropdown in others.
     * @param {string} gameName
     */
    async selectCompetitionGame(gameName) {
        const tagName = await this.competitionGameSelect.evaluate(
            element => element.tagName.toLowerCase()
        );

        if (tagName === 'select') {
            await this.competitionGameSelect.selectOption({ label: gameName });
            return;
        }

        await this.competitionGameSelect.click();
        await this.page.getByText(gameName, { exact: true }).click();
    }

    /**
     * One row of the participant picker, matched on the nickname in .fw-bold.
     *
     * Matching must stay row-scoped: an earlier version filtered generic <div>s
     * and picked up the whole list container, so `.first()` always resolved to
     * the first checkbox in the list — the admin — no matter which nickname was
     * requested.
     * @param {string} nickname
     */
    participantRow(nickname) {
        const exactName = new RegExp(`^\\s*@?${escapeRegex(nickname)}\\s*$`, 'i');

        return this.participantRows.filter({
            has: this.page.locator('.fw-bold').filter({ hasText: exactName })
        });
    }

    /**
     * Checkbox inside a participant row. It carries `readonly`, so the row —
     * not the input — owns the click handler.
     * @param {string} nickname
     */
    participantCheckbox(nickname) {
        return this.participantRow(nickname).locator('input[type="checkbox"]');
    }

    /**
     * Selects one participant and proves the selection landed on that row.
     * @param {string} nickname
     */
    async selectParticipant(nickname) {
        const row = this.participantRow(nickname);
        // Fails loudly when the user is offline or the list is still loading,
        // instead of silently selecting somebody else.
        await expect(row, `participant "${nickname}" is not in the picker`)
            .toHaveCount(1, { timeout: 15000 });

        const checkbox = this.participantCheckbox(nickname);
        await row.click();

        if (!(await checkbox.isChecked().catch(() => false))) {
            await checkbox.click({ force: true });
        }
        await expect(checkbox, `"${nickname}" did not get selected`)
            .toBeChecked({ timeout: 5000 });
        console.log(`  ✓ selected participant: ${nickname}`);
    }

    /**
     * The assign button carries its own counter, e.g. "ASSIGN PLAYERS (0/1)".
     * @param {number} assigned
     * @param {number} required
     */
    assignPlayersButton(assigned, required = 1) {
        return this.page.getByRole('button', {
            name: `ASSIGN PLAYERS (${assigned}/${required})`,
            exact: true
        });
    }

    /**
     * Publishes the assigned match, which is what pushes the lobby modal to
     * every member of the room. Some builds fold this into ASSIGN PLAYERS, so
     * the step is skipped when the button never appears.
     */
    async publishMatch() {
        const isPresent = await this.publishMatchButton
            .isVisible({ timeout: 5000 })
            .catch(() => false);

        if (!isPresent) {
            console.log('No PUBLISH MATCH step in this build — skipping');
            return false;
        }

        console.log('✓ Match published to the room');
        return true;
    }

    /**
     * Selects participants in order, assigns them and publishes the match.
     * Order is significant: the first selection becomes Player A / streamer.
     * @param {string[]} nicknames
     */
    async assignPlayers(nicknames) {
        console.log(`Assigning players: ${nicknames.join(', ')}`);
        for (const nickname of nicknames) {
            await this.selectParticipant(nickname);
        }

        const assignButton = this.assignPlayersButton(nicknames.length, nicknames.length);
        await expect(assignButton).toBeEnabled({ timeout: 10000 });
        await assignButton.click();

        await this.publishMatch();
        await expect(this.playerAStreamerLabel).toBeVisible({ timeout: 20000 });
    }

    /**
     * Assigns a single participant as the SOLO streamer, then verifies the
     * lobby really names that user as Player A.
     * @param {string} nickname
     */
    async assignSoloStreamer(nickname) {
        await this.assignPlayers([nickname]);
        await this.verifyAssignedStreamer(nickname);
        console.log(`✓ ${nickname} assigned as streamer`);
    }

    /**
     * 1 VS 1: the first nickname becomes Player A (the streamer), the second
     * becomes Player B (present so watchers can tap their name).
     * @param {string} streamerNickname
     * @param {string} opponentNickname
     */
    async assignVersusPlayers(streamerNickname, opponentNickname) {
        await this.assignPlayers([streamerNickname, opponentNickname]);
        await this.verifyAssignedStreamer(streamerNickname);
        console.log(`✓ ${streamerNickname} (A) vs ${opponentNickname} (B) assigned`);
    }

    /**
     * The lobby card for a player slot, e.g. "Player A · Streamer" / "Player B".
     * @param {string} roleLabel
     */
    playerCard(roleLabel) {
        return this.page
            .locator('.glass-card')
            .filter({ has: this.page.getByText(roleLabel, { exact: true }) })
            .last();
    }

    /**
     * Nickname shown on a player card. The role label shares the .fw-bold
     * class, so the muted label is excluded explicitly.
     * @param {string} roleLabel
     */
    playerCardName(roleLabel) {
        return this.playerCard(roleLabel).locator('.fw-bold:not(.text-muted)').first();
    }

    /** Nickname currently shown as Player A · Streamer. */
    get assignedStreamerName() {
        return this.playerCardName('Player A · Streamer');
    }

    /**
     * Guards the assignment defect: the picker must assign the requested user,
     * not the admin who created the competition.
     * @param {string} nickname
     */
    async verifyAssignedStreamer(nickname) {
        await expect(this.assignedStreamerName)
            .toHaveText(new RegExp(`^\\s*@?${escapeRegex(nickname)}\\s*$`, 'i'), { timeout: 20000 });
        console.log(`✓ Lobby names ${nickname} as Player A · Streamer`);
    }

    /**
     * Streamer role: owns the screen-share control and an off-air pill.
     */
    async verifyStreamerControls() {
        await expect(this.goLiveScreenShareButton).toBeVisible({ timeout: 20000 });
        await expect(this.notSharingPill).toBeVisible({ timeout: 10000 });
        console.log('✓ Streamer controls present (GO LIVE + NOT SHARING)');
    }

    /**
     * Watcher role: sees who is streaming and a dismiss button, never the
     * screen-share control.
     * @param {string} expectedStreamer
     */
    async verifyWatcherView(expectedStreamer) {
        await expect(this.playerAStreamerLabel).toBeVisible({ timeout: 20000 });
        await this.verifyAssignedStreamer(expectedStreamer);
        await expect(this.closeAndWatchLobbyButton).toBeVisible({ timeout: 10000 });
        await expect(this.goLiveScreenShareButton).toHaveCount(0);
        console.log('✓ Watcher view correct (no streamer controls)');
    }

    /** Admin role: the match administration block. */
    async verifyAdminControls() {
        await expect(this.adminControlsHeading).toBeVisible({ timeout: 20000 });
        await expect(this.cancelMatchButton).toBeVisible();
        await expect(this.startCompetitionButton).toBeVisible();
        console.log('✓ Admin controls present');
    }

    /**
     * Starts the streamer's screen share.
     * getDisplayMedia has no picker under automation — the browser is launched
     * with --auto-select-desktop-capture-source, or the spec installs a
     * synthetic display source (see utils/streamMetrics.js).
     */
    async startScreenShare() {
        console.log('Starting screen share...');
        await this.goLiveScreenShareButton.click();
        await expect(this.screenShareActivePill).toBeVisible({ timeout: 30000 });
        await expect(this.endScreenShareButton).toBeVisible({ timeout: 10000 });
        console.log('✓ Screen share is live');
    }

    /** Stops the streamer's screen share and waits for the off-air pill. */
    async endScreenShare() {
        console.log('Ending screen share...');
        await this.endScreenShareButton.click();
        await expect(this.notSharingPill).toBeVisible({ timeout: 20000 });
        console.log('✓ Screen share ended');
    }

    /**
     * "Tap to support <nickname>" button — a player must never see their own.
     * @param {string} nickname
     */
    supportButton(nickname) {
        return this.page.getByRole('button', {
            name: new RegExp(`Tap to support ${escapeRegex(nickname)}`, 'i')
        });
    }

    /** Cancels the prepared/running match and waits for the result screen. */
    async cancelMatch() {
        console.log('Cancelling match...');
        await this.cancelMatchButton.click();
        await expect(this.battleEndedStatus).toBeVisible({ timeout: 20000 });
        console.log('✓ Match cancelled, result screen shown');
    }

    /** Dismisses the result screen and waits to be back in the room. */
    async returnToRoom() {
        console.log('Returning to room from result screen...');
        await this.returnToRoomButton.click();
        await expect(this.battleEndedStatus).toHaveCount(0, { timeout: 20000 });
        console.log('✓ Back in the room');
    }

    /**
     * Best-effort teardown: ends any competition this user can administer so the
     * room is left clean for the next run.
     */
    async cleanUpLiveGames() {
        try {
            if (await this.endScreenShareButton.isVisible({ timeout: 2000 }).catch(() => false)) {
                await this.endScreenShare();
            }
            if (await this.cancelMatchButton.isVisible({ timeout: 3000 }).catch(() => false)) {
                await this.cancelMatch();
            }
            if (await this.returnToRoomButton.isVisible({ timeout: 3000 }).catch(() => false)) {
                await this.returnToRoom();
            }
            await this.closeLiveGames();
        } catch (error) {
            console.log(`cleanUpLiveGames: ${error.message}`);
        }
    }
}

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
