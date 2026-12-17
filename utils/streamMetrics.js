/**
 * Stream health instrumentation for the Live Games screen share.
 *
 * Two independent measurement paths, because they answer different questions:
 *
 *   1. WebRTC stats  (installRtcProbe + sampleInboundVideo)
 *      What the transport delivered: bitrate, decoded fps, packet loss,
 *      freeze count/duration reported by the receiver.
 *
 *   2. Video element (sampleVideoPlayback)
 *      What the user actually saw: painted frames, dropped frames, whether
 *      playback advanced in step with wall-clock time.
 *
 * A stream can look fine on one and bad on the other — a stuttering picture
 * with healthy bitrate is a decode/render problem, healthy playback with a
 * collapsed bitrate means the encoder scaled quality down. Both are reported.
 */

/**
 * Captures every RTCPeerConnection the page creates so getStats() can be read
 * later. Must be installed on the context BEFORE any page navigates.
 * @param {import('@playwright/test').BrowserContext} context
 */
export async function installRtcProbe(context) {
    await context.addInitScript(() => {
        const OriginalPeerConnection = window.RTCPeerConnection;
        if (!OriginalPeerConnection) return;

        window.__rtcPeers = [];

        function TrackedPeerConnection(...args) {
            const connection = new OriginalPeerConnection(...args);
            window.__rtcPeers.push(connection);
            return connection;
        }

        TrackedPeerConnection.prototype = OriginalPeerConnection.prototype;
        Object.setPrototypeOf(TrackedPeerConnection, OriginalPeerConnection);

        window.RTCPeerConnection = TrackedPeerConnection;
        window.webkitRTCPeerConnection = TrackedPeerConnection;
    });
}

/**
 * Replaces getDisplayMedia with a synthetic, deterministic screen source:
 * an animated canvas at a known resolution and frame rate, plus a silent
 * audio track so the streamer's UNMUTE control still has something to toggle.
 *
 * Without this, a screen share under automation depends on the OS picker and
 * on whatever happens to be on the desktop — neither of which produces
 * comparable quality numbers between runs.
 *
 * @param {import('@playwright/test').BrowserContext} context
 * @param {{width?: number, height?: number, fps?: number}} [options]
 */
export async function installSyntheticDisplaySource(context, options = {}) {
    const config = { width: 1280, height: 720, fps: 30, ...options };

    await context.addInitScript((settings) => {
        // navigator.mediaDevices only exists in a secure context; provide the
        // container so the stub still installs where it does not.
        if (!navigator.mediaDevices) {
            Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true });
        }

        const buildVideoTrack = () => {
            const canvas = document.createElement('canvas');
            canvas.width = settings.width;
            canvas.height = settings.height;
            const context2d = canvas.getContext('2d');
            let frame = 0;

            // A moving gradient + counter: every frame differs from the last,
            // so encoder frame-drops and freezes are actually visible in stats.
            const draw = () => {
                frame += 1;
                const offset = (frame * 8) % canvas.width;
                const gradient = context2d.createLinearGradient(offset, 0, offset + canvas.width, canvas.height);
                gradient.addColorStop(0, '#101a4b');
                gradient.addColorStop(0.5, '#8b2fd6');
                gradient.addColorStop(1, '#00d1ff');
                context2d.fillStyle = gradient;
                context2d.fillRect(0, 0, canvas.width, canvas.height);

                context2d.fillStyle = '#ffffff';
                context2d.font = `${Math.round(canvas.height / 8)}px monospace`;
                context2d.fillText(`FRAME ${frame}`, 40, canvas.height / 2);

                context2d.fillStyle = '#ff3b3b';
                const barX = (frame * 12) % (canvas.width - 80);
                context2d.fillRect(barX, canvas.height - 100, 80, 60);
            };

            draw();
            const timer = setInterval(draw, Math.round(1000 / settings.fps));
            const stream = canvas.captureStream(settings.fps);
            const [track] = stream.getVideoTracks();
            track.addEventListener('ended', () => clearInterval(timer));
            window.__syntheticDisplayTimer = timer;
            return track;
        };

        const buildSilentAudioTrack = () => {
            try {
                const audioContext = new (window.AudioContext || window.webkitAudioContext)();
                const oscillator = audioContext.createOscillator();
                const gain = audioContext.createGain();
                gain.gain.value = 0.0001;
                const destination = audioContext.createMediaStreamDestination();
                oscillator.connect(gain).connect(destination);
                oscillator.start();
                return destination.stream.getAudioTracks()[0];
            } catch {
                return null;
            }
        };

        navigator.mediaDevices.getDisplayMedia = async () => {
            const tracks = [buildVideoTrack()];
            const audioTrack = buildSilentAudioTrack();
            if (audioTrack) tracks.push(audioTrack);
            return new MediaStream(tracks);
        };
    }, config);
}

/**
 * Waits until a video element on the page is genuinely painting frames, and
 * returns how long that took in milliseconds.
 * @param {import('@playwright/test').Page} page
 * @param {number} [timeoutMs]
 */
export async function waitForFirstFrame(page, timeoutMs = 30000) {
    const startedAt = Date.now();

    await page.waitForFunction(() => {
        const videos = Array.from(document.querySelectorAll('video'));
        return videos.some((video) => {
            if (!video.videoWidth || video.readyState < 2 || video.paused) return false;
            const quality = video.getVideoPlaybackQuality?.();
            return !quality || quality.totalVideoFrames > 0;
        });
    }, undefined, { timeout: timeoutMs, polling: 100 });

    return Date.now() - startedAt;
}

/**
 * Samples the largest playing video element over a window and reports what the
 * viewer actually saw.
 * @param {import('@playwright/test').Page} page
 * @param {number} durationMs
 * @returns {Promise<null|{width:number,height:number,fps:number,droppedRatio:number,playbackRatio:number,stalls:number,elapsedSeconds:number}>}
 */
export async function sampleVideoPlayback(page, durationMs) {
    return page.evaluate(async (windowMs) => {
        const pickVideo = () => Array.from(document.querySelectorAll('video'))
            .filter((video) => video.videoWidth > 0 && video.readyState >= 2 && !video.paused)
            .sort((a, b) => (b.videoWidth * b.videoHeight) - (a.videoWidth * a.videoHeight))[0];

        const video = pickVideo();
        if (!video) return null;

        const readQuality = () => video.getVideoPlaybackQuality
            ? video.getVideoPlaybackQuality()
            : { totalVideoFrames: 0, droppedVideoFrames: 0 };

        let stalls = 0;
        const countStall = () => { stalls += 1; };
        video.addEventListener('waiting', countStall);
        video.addEventListener('stalled', countStall);

        const startQuality = readQuality();
        const startTime = performance.now();
        const startPlayhead = video.currentTime;

        await new Promise((resolve) => setTimeout(resolve, windowMs));

        const endQuality = readQuality();
        const elapsedSeconds = (performance.now() - startTime) / 1000;
        const playbackAdvance = video.currentTime - startPlayhead;

        video.removeEventListener('waiting', countStall);
        video.removeEventListener('stalled', countStall);

        const painted = endQuality.totalVideoFrames - startQuality.totalVideoFrames;
        const dropped = endQuality.droppedVideoFrames - startQuality.droppedVideoFrames;

        return {
            width: video.videoWidth,
            height: video.videoHeight,
            fps: painted / elapsedSeconds,
            droppedRatio: (painted + dropped) > 0 ? dropped / (painted + dropped) : 0,
            playbackRatio: playbackAdvance / elapsedSeconds,
            stalls,
            elapsedSeconds
        };
    }, durationMs);
}

/**
 * Reads inbound video RTP stats from every peer connection on the page.
 * @param {import('@playwright/test').Page} page
 */
async function readInboundVideoStats(page) {
    return page.evaluate(async () => {
        const collected = [];
        for (const connection of window.__rtcPeers || []) {
            let report;
            try {
                report = await connection.getStats();
            } catch {
                continue;
            }
            report.forEach((entry) => {
                if (entry.type !== 'inbound-rtp') return;
                if ((entry.kind || entry.mediaType) !== 'video') return;
                collected.push({
                    id: entry.id,
                    timestamp: entry.timestamp,
                    bytesReceived: entry.bytesReceived || 0,
                    packetsReceived: entry.packetsReceived || 0,
                    packetsLost: entry.packetsLost || 0,
                    framesDecoded: entry.framesDecoded || 0,
                    framesDropped: entry.framesDropped || 0,
                    framesReceived: entry.framesReceived || 0,
                    freezeCount: entry.freezeCount || 0,
                    totalFreezesDuration: entry.totalFreezesDuration || 0,
                    frameWidth: entry.frameWidth || 0,
                    frameHeight: entry.frameHeight || 0,
                    jitter: entry.jitter || 0
                });
            });
        }
        return collected;
    });
}

/**
 * Waits for the encoder to finish ramping up before quality is judged.
 *
 * WebRTC deliberately starts a screen share at a low resolution and scales up
 * as its bandwidth estimate settles — a sample taken seconds after GO LIVE
 * reads ~320x180 even on a perfect connection. This polls until the received
 * width reaches `minWidth`, or stops growing, whichever comes first.
 *
 * Ramping happens in steps with plateaus between them, so "stopped growing"
 * only counts after `plateauMs` of no growth at all.
 *
 * @param {import('@playwright/test').Page} page
 * @param {{minWidth?: number, timeoutMs?: number, pollMs?: number, plateauMs?: number}} [options]
 * @returns {Promise<{width:number, reachedTarget:boolean, waitedMs:number}>}
 */
export async function waitForStreamRampUp(page, options = {}) {
    const { minWidth = 640, timeoutMs = 30000, pollMs = 1000, plateauMs = 10000 } = options;
    const startedAt = Date.now();

    let bestWidth = 0;
    let lastGrowthAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
        const stats = await readInboundVideoStats(page);
        const width = stats.reduce((max, entry) => Math.max(max, entry.frameWidth || 0), 0);

        if (width >= minWidth) {
            return { width, reachedTarget: true, waitedMs: Date.now() - startedAt };
        }
        if (width > bestWidth) {
            bestWidth = width;
            lastGrowthAt = Date.now();
        } else if (bestWidth > 0 && Date.now() - lastGrowthAt >= plateauMs) {
            // Encoder has genuinely stopped scaling up below the target.
            return { width: bestWidth, reachedTarget: false, waitedMs: Date.now() - startedAt };
        }
        await page.waitForTimeout(pollMs);
    }

    return { width: bestWidth, reachedTarget: false, waitedMs: Date.now() - startedAt };
}

/**
 * Takes two WebRTC stat samples and reports the delta over the window.
 * Returns null when the page has no inbound video stream at all.
 * @param {import('@playwright/test').Page} page
 * @param {number} durationMs
 */
export async function sampleInboundVideo(page, durationMs) {
    const first = await readInboundVideoStats(page);
    if (first.length === 0) return null;

    await page.waitForTimeout(durationMs);
    const second = await readInboundVideoStats(page);

    // Pick the busiest stream — a room can carry more than one inbound track.
    let best = null;
    for (const after of second) {
        const before = first.find((entry) => entry.id === after.id);
        if (!before) continue;

        const seconds = (after.timestamp - before.timestamp) / 1000;
        if (seconds <= 0) continue;

        const decoded = after.framesDecoded - before.framesDecoded;
        const dropped = after.framesDropped - before.framesDropped;
        const received = after.packetsReceived - before.packetsReceived;
        const lost = after.packetsLost - before.packetsLost;

        const sample = {
            seconds,
            fps: decoded / seconds,
            bitrateKbps: ((after.bytesReceived - before.bytesReceived) * 8) / 1000 / seconds,
            frameDropRatio: (decoded + dropped) > 0 ? dropped / (decoded + dropped) : 0,
            packetLossRatio: (received + lost) > 0 ? lost / (received + lost) : 0,
            freezeCount: after.freezeCount - before.freezeCount,
            freezeMs: (after.totalFreezesDuration - before.totalFreezesDuration) * 1000,
            width: after.frameWidth,
            height: after.frameHeight,
            jitterMs: after.jitter * 1000
        };

        if (!best || sample.bitrateKbps > best.bitrateKbps) best = sample;
    }

    return best;
}

/**
 * Formats a sample for the test log so a failure in CI is readable without
 * opening the trace.
 * @param {string} label
 * @param {object|null} sample
 */
export function formatSample(label, sample) {
    if (!sample) return `${label}: no data`;
    return Object.entries(sample)
        .map(([key, value]) => `${key}=${typeof value === 'number' ? value.toFixed(2) : value}`)
        .join('  ');
}
