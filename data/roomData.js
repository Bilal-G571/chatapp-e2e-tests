import { ENV_NAME } from '../config/env';

// Base data (written for PROD). Per-environment overrides are merged below.
const baseRoomData = {
    defaultRoom: {
        category: 'Health',
        name: 'Quality Check Room'
    },
    lockedRoom: {
        category: 'Event',
        name: 'Test Lounge',
        lockWord: null,
        roomOwner: 'AliceOwner',
        AdminCode: process.env.ROOM_ADMIN_CODE || '000000',
        roomSettingCode: process.env.ROOM_ADMIN_CODE || '000000',
        welcomeMessage: 'Welcome',
        filterWords: ['LMAO', 'Boring', 'Flank']
    },
    liveGames: {
        gameName: 'Grand Theft Auto V (Story Mode)',
        soloTitlePrefix: 'Solo Playwright',
        adminStreamerTitlePrefix: 'Admin Streamer',
        versusTitlePrefix: '1v1 Playwright',
        streamQualityTitlePrefix: 'Stream Quality',
        // Thresholds for the screen-share health checks. Deliberately
        // conservative — they catch a broken or badly degraded stream, not
        // small run-to-run variance. Override per environment if needed.
        streamThresholds: {
            maxStartupMs: 15000,       // GO LIVE → first painted frame for a watcher
            rampUpTimeoutMs: 30000,    // WebRTC scales resolution up gradually after go-live
            minWidth: 640,             // received picture must not collapse to a thumbnail
            minFps: 10,
            minBitrateKbps: 100,
            maxPacketLossRatio: 0.05,
            maxDroppedFrameRatio: 0.05,
            maxFreezeMs: 1500,         // total frozen time over the sample window
            minPlaybackRatio: 0.9,     // playhead must advance with wall clock
            sampleWindowMs: 15000
        }
    },
    svgaData: {
        diamondProposal: {
            name: 'Diamond Proposal',
            stickerId: '176483856991809134.png',
            audioSrc: '17648385701475547792.mp3'
        },
        loveHeart: {
            name: 'Love Heart',
            stickerId: '176483857123456789.png',
            audioSrc: '17648385712345678901.mp3'
        },
        birthdayCake: {
            name: 'Birthday Cake',
            stickerId: '176483857234567890.png',
            audioSrc: '17648385723456789012.mp3'
        },
        celebration: {
            name: 'Celebration',
            stickerId: '176483857345678901.png',
            audioSrc: '17648385734567890123.mp3'
        }
    }
};

// Default test room is SQA Room (owner AliceOwner). Rule: a basic room with nobody inside closes
// automatically (a room with a room subscription stays). To show it, an admin of the room must
// join as admin first; the suites do that with joinRoomAsAdmin(roomOwner, AdminCode), then other
// users find it by name (category null = Find & Join by name).
// Anything here can be overridden from .env: <ENV>_ROOM_NAME, <ENV>_ROOM_CATEGORY, <ENV>_ROOM_OWNER, <ENV>_ROOM_ADMIN_CODE.
const roomFromEnv = (prefix, defaults) => ({
    category: process.env[`${prefix}_ROOM_CATEGORY`] ?? defaults.category,
    name: process.env[`${prefix}_ROOM_NAME`] || defaults.name,
    roomOwner: process.env[`${prefix}_ROOM_OWNER`] || defaults.roomOwner,
    AdminCode: process.env[`${prefix}_ROOM_ADMIN_CODE`] || baseRoomData.lockedRoom.AdminCode,
    roomSettingCode: process.env[`${prefix}_ROOM_ADMIN_CODE`] || baseRoomData.lockedRoom.roomSettingCode,
});

// PROD: SQA Room, owner AliceOwner.
const prodRoom = roomFromEnv('PROD', { category: null, name: 'SQA Room', roomOwner: 'AliceOwner' });
const prodOverrides = {
    defaultRoom: { category: prodRoom.category, name: prodRoom.name },
    lockedRoom: prodRoom,
};

// DEV: SQA Room does not exist on DEV (checked 17 Nov 2026), so DEV uses the public Coffee Talk room
// until an SQA Room is created there. Set DEV_ROOM_NAME=SQA Room once it exists.
const devRoom = roomFromEnv('DEV', { category: 'Public', name: 'Coffee Talk', roomOwner: 'AliceOwner' });
const devOverrides = {
    defaultRoom: { category: devRoom.category, name: devRoom.name },
    lockedRoom: devRoom,
    classroom: { name: 'QA Classroom', id: 206, professor: 'DevUser2' },
};

const OVERRIDES = { dev: devOverrides, prod: prodOverrides };

function merge(base, extra) {
    const out = { ...base };
    for (const [k, v] of Object.entries(extra || {})) {
        out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(base[k] || {}), ...v } : v;
    }
    return out;
}

export const roomData = merge(baseRoomData, OVERRIDES[ENV_NAME]);
