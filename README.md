# ChatApp E2E Test Suite

End-to-end, regression and real-time (WebRTC) tests for a chat and live-streaming web app, built with **Playwright** and the **Page Object Model**. The essentials suite also drives the Android app over **adb** and checks the same flows across web and mobile.

> The app under test is a client project, so its name, URLs, accounts and codes have been replaced with placeholders (`chatapp.example.com`, `AliceOwner`, ...). The code is the working suite. To run it you need a deployment and test accounts in `.env`.

## What it covers

| Suite | Project | Tests | What |
|---|---|---|---|
| Smoke | `smoke` | 27 | Deploy health, public pages, translation coverage across 10 locales, no login |
| API guards | `smoke` | — | Protected endpoints refuse anonymous calls |
| Regression | `regression` | 16 | Room chat reply/edit, dashboard and games, weekly tournament, classroom mode |
| UI | `ui` | 21 | Login, dashboard, rooms, room features (admin join, filters, stickers/SVGA, cams) |
| Multi-user E2E | `e2e` | 50 | 4 browsers at once: room mic modes, audio reception, video streaming, Live Games, stream quality |
| Private messages | `pm` | 9 | PM chat, voice and video calls between two users |
| Essentials | `essentials` | 24 | Daily production checks, web + Android together |

In total, 147 tests in 23 spec files.

## Highlights
- **Real media checks.** Chromium gets fake audio/video files (`--use-file-for-fake-*-capture`). Tests then check that each receiver actually gets the stream, not just that an icon is shown.
- **Stream quality metrics** (`utils/streamMetrics.js`). These read WebRTC `getStats()` and `getVideoPlaybackQuality()` to assert startup time, resolution, FPS, bitrate, packet loss, dropped frames and freezes against set thresholds.
- **Environment switch** (`config/env.js`). `ENV=dev|prod` picks the base URL, API URL, locales and saved sessions. Room and user data are overridden per environment.
- **Saved sessions** (`scripts/save-auth.js`, `utils/auth.js`). Log in once by hand and reuse the storage state. The API client reads the app token from it, so regression runs never type passwords.
- **Known bugs as `test.fail`.** Open bugs are kept as expected failures. When a fix ships, Playwright reports "unexpectedly passed", which shows the bug can be closed.
- **Android without Appium** (`utils/android.js`). A small adb + `uiautomator dump` driver taps by text or resource-id and reads app state through `dumpsys`.
- **CI** (`.github/workflows/playwright.yml`). Runs on push, PRs and weekdays on a schedule. Accounts come from GitHub secrets, and an Allure report with trend history is published to GitHub Pages.

## Structure
```
config/      environments (dev, prod)
data/        test users (from .env), room data, fake audio
pages/       page objects: Login, Dashboard, Groups, Room, PM, Navbar
tests/       smoke/, api/, regression/ and the UI suite
e2e/         multi-user room mic, streaming, Live Games, stream quality
pm-tests/    private message chat and calls
essentials/  daily production checks, web + Android
utils/       auth/API client, adb driver, WebRTC metrics
scripts/     save-auth (manual login, saves session)
plans/       test stabilization plan
```

## Setup and run
```bash
npm ci
npx playwright install chromium
cp .env.example .env            # fill in accounts and URLs
npm run auth -- User1           # log in once by hand, saves .auth/<env>/User1.json

npm test                        # smoke + regression
npm run test:e2e                # multi-user WebRTC suites
npm run test:pm                 # private messages and calls
ENV=prod npm run test:essentials
npm run allure:report           # Allure report
```
`SLOWMO=0` turns off slow motion. `RUN_MUTATING=1` also runs the checks that create server data.
