// Small adb + uiautomator driver for the ChatApp Android app, used by the essentials specs.
// No Appium needed: reads the screen with `uiautomator dump`, taps by text / resource-id.
// Device: ADB_SERIAL env, else the the first adb device.
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

export const PKG = process.env.ANDROID_PKG || 'com.example.chatapp';

function pickSerial() {
    if (process.env.ADB_SERIAL) return process.env.ADB_SERIAL;
    let out = '';
    try { out = execFileSync('adb', ['devices'], { encoding: 'utf8' }); } catch { return null; }
    const devs = out.split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((p) => p[1] === 'device').map((p) => p[0]);
    return devs[0] || null;
}

export class Android {
    constructor({ serial = pickSerial(), outDir = 'test-results/android' } = {}) {
        this.serial = serial;
        this.outDir = outDir;
        fs.mkdirSync(outDir, { recursive: true });
    }

    get available() { return Boolean(this.serial); }

    adb(...args) {
        return execFileSync('adb', ['-s', this.serial, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    }
    sh(cmd) { return this.adb('shell', cmd); }
    sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

    version() {
        const m = this.sh(`dumpsys package ${PKG} | grep versionName`).match(/versionName=(\S+)/);
        return m ? m[1] : null;
    }

    async wake() {
        this.sh('input keyevent 224');
        await this.sleep(500);
    }

    async launch({ restart = false } = {}) {
        await this.wake();
        if (restart) { this.sh(`am force-stop ${PKG}`); await this.sleep(1000); }
        this.sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
        await this.sleep(4000);
    }

    /** Current screen as a list of nodes {text, desc, id, clickable, bounds:[x1,y1,x2,y2], cx, cy}. */
    dump({ full = false } = {}) {
        // One adb round trip (~2 s). --compressed drops layout-only nodes, keeps every labelled/clickable one.
        let xml = '';
        for (let i = 0; i < 3 && !xml.includes('<hierarchy'); i++) {
            try {
                xml = execFileSync('adb', ['-s', this.serial, 'exec-out', 'uiautomator', 'dump', ...(full ? [] : ['--compressed']), '/dev/tty'],
                    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
            } catch { /* uiautomator sometimes fails on animated screens, retry */ }
        }
        const nodes = [];
        for (const m of xml.matchAll(/<node [^>]*>/g)) {
            const n = m[0];
            const g = (k) => (n.match(new RegExp(` ${k}="([^"]*)"`)) || [, ''])[1];
            const b = g('bounds').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
            if (!b) continue;
            const [x1, y1, x2, y2] = b.slice(1).map(Number);
            nodes.push({
                text: decode(g('text')), desc: decode(g('content-desc')), id: g('resource-id').split('/').pop(),
                cls: g('class'), clickable: g('clickable') === 'true', checked: g('checked') === 'true',
                bounds: [x1, y1, x2, y2], cx: Math.round((x1 + x2) / 2), cy: Math.round((y1 + y2) / 2),
            });
        }
        this.last = nodes;
        return nodes;
    }

    /** Find a node. sel: string (exact text/desc), RegExp (text/desc), or {id, text, desc}. */
    find(sel, nodes = this.dump()) {
        const label = (n) => n.text || n.desc;
        const match = (n) => {
            if (typeof sel === 'string') return label(n) === sel;
            if (sel instanceof RegExp) return sel.test(label(n));
            if (sel.id && n.id !== sel.id) return false;
            if (sel.text && !(sel.text instanceof RegExp ? sel.text.test(n.text) : n.text === sel.text)) return false;
            if (sel.desc && !(sel.desc instanceof RegExp ? sel.desc.test(n.desc) : n.desc === sel.desc)) return false;
            return true;
        };
        return nodes.find(match) || null;
    }
    findAll(sel, nodes = this.dump()) {
        const out = [];
        for (const n of nodes) if (this.find(sel, [n])) out.push(n);
        return out;
    }

    async waitFor(sel, { timeout = 20000, interval = 1000 } = {}) {
        const end = Date.now() + timeout;
        while (Date.now() < end) {
            const n = this.find(sel);
            if (n) return n;
            await this.sleep(interval);
        }
        return null;
    }

    async tap(selOrX, y) {
        if (typeof selOrX === 'number') { this.sh(`input tap ${selOrX} ${y}`); await this.sleep(800); return true; }
        const n = await this.waitFor(selOrX, { timeout: 10000 });
        if (!n) throw new Error(`Android: not found ${String(selOrX instanceof RegExp ? selOrX : JSON.stringify(selOrX))}`);
        this.sh(`input tap ${n.cx} ${n.cy}`);
        await this.sleep(800);
        return n;
    }

    async type(text) {
        // adb input text: spaces as %s, escape shell specials
        const safe = text.replace(/[\\'"`$&|;<>()]/g, '').replace(/ /g, '%s');
        this.sh(`input text '${safe}'`);
        await this.sleep(500);
    }
    async key(code) { this.sh(`input keyevent ${code}`); await this.sleep(600); }
    async back() { return this.key(4); }
    async swipe(x1, y1, x2, y2, ms = 300) { this.sh(`input swipe ${x1} ${y1} ${x2} ${y2} ${ms}`); await this.sleep(700); }

    screenshot(name) {
        const file = path.join(this.outDir, `${name}.png`);
        fs.writeFileSync(file, execFileSync('adb', ['-s', this.serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 }));
        return file;
    }

    /** Text of every node on screen, for quick contains-checks. */
    screenText(nodes = this.dump()) { return nodes.map((n) => n.text || n.desc).filter(Boolean).join('\n'); }

    /** Close exit dialog / ads that can cover the app, then return to Home tab. */
    async toHome() {
        for (let i = 0; i < 4; i++) {
            const nodes = this.dump();
            const close = this.find({ id: 'btnClose' }, nodes);
            if (close && this.find({ desc: 'Close menu' }, nodes)) { this.sh(`input tap ${close.cx} ${close.cy}`); await this.sleep(700); continue; }
            if (this.find({ id: 'tvHomeText' }, nodes) && this.find({ id: 'imgSideMenu' }, nodes)) return true;
            const cancel = this.find(/^(Cancel|No|CANCEL|NO)$/, nodes);
            if (cancel) { this.sh(`input tap ${cancel.cx} ${cancel.cy}`); await this.sleep(700); continue; }
            await this.back();
        }
        await this.launch();
        return Boolean(this.find({ id: 'tvHomeText' }));
    }
}

function decode(s) {
    return s.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
