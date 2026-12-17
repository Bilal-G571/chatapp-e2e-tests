// Test accounts per environment. Secrets live in .env (gitignored), never in this file.
// Keys stay User1..User4 so every spec keeps working on any environment.
//   User1 = room owner / admin / Live Games admin
//   User2 = second user (watcher, PM partner)
//   User3 = streamer / third user
//   User4 = fourth user
import { ENV_NAME } from '../config/env';

const DEFAULT_NICKS = {
    prod: ['AliceOwner', 'DanTest', 'BellaTest', 'CaraTest'],
    dev: ['AliceOwner', 'DevUser2', 'DevUser3', 'DevUser4'],
};

function user(i) {
    const prefix = `${ENV_NAME.toUpperCase()}_USER${i}`;
    return {
        nickname: process.env[`${prefix}_NICK`] || DEFAULT_NICKS[ENV_NAME][i - 1],
        // Per-user password, else the shared one for the environment (DEV_PASSWORD / PROD_PASSWORD).
        password: process.env[`${prefix}_PASS`] || process.env[`${ENV_NAME.toUpperCase()}_PASSWORD`] || '',
    };
}

export const loginCredentials = {
    User1: user(1),
    User2: user(2),
    User3: user(3),
    User4: user(4),
};

/** True when a password is configured for the user (needed by specs that log in through the form). */
export function hasPassword(userKey) {
    return Boolean(loginCredentials[userKey] && loginCredentials[userKey].password);
}
