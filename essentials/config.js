// Settings for the daily PRODUCTION essentials suite.
// Web: saved session .auth/prod/<ESS_WEB_USER>.json (make it once: `ENV=prod npm run auth -- User1`).
// Android: the phone on adb (ADB_SERIAL), already logged in to the prod app.
// No passwords or admin codes are typed by these specs.
export const ess = {
    webUser: process.env.ESS_WEB_USER || 'User1',
    room: process.env.ESS_ROOM || 'Test Lounge',
    // Messages carry a run tag so every run is easy to find in the chats.
    tag: process.env.ESS_TAG || `ES ${new Date().toISOString().slice(5, 16).replace('T', ' ')}`,
    // Android screen points for popups that uiautomator cannot see (720x1600 test phone).
    androidPoints: {
        stickerSvga: [183, 1170], // sticker panel, first row, 2nd item (Thumbs up SVGA)
        callMenuVoice: [619, 240], // PM header call icon menu: Voice Call
        callMenuVideo: [619, 304], // PM header call icon menu: Video Call
    },
    // Android Live Games modal points (web view, not visible to uiautomator).
    lg: {
        goLive: [362, 1264], // Live Stream Game / Match Lobby: GO LIVE - SCREEN SHARE
        stopShare: [512, 1264], // while live: STOP - SCREEN SHARE (MUTE is at 205,1264)
        captureGoLive: [360, 1437], // Battle Ended: GO LIVE TO CAPTURE RESULT, then CAPTURE RESULT
        shareModeDropdown: [360, 717], // system dialog: "Share one app" dropdown
        shareEntireScreen: [360, 851], // system dialog: "Share entire screen"
    },
};
