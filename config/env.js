// Single source of truth for which ChatApp environment the suite runs against.
// Select with ENV=dev (default) or ENV=prod, in .env or on the command line.
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export const ENVIRONMENTS = {
    dev: {
        name: 'dev',
        baseURL: 'https://dev.chatapp.example.com',
        apiURL: 'https://api-dev.chatapp.example.com/api/v1/',
        locales: ['en', 'es', 'fr', 'de', 'it', 'pt', 'ar', 'zh', 'ja', 'ko'],
    },
    prod: {
        name: 'prod',
        baseURL: 'https://app.chatapp.example.com',
        apiURL: process.env.PROD_API_URL || '',
        locales: ['en', 'es', 'fr', 'de', 'it', 'pt', 'ar', 'zh', 'ja', 'ko'],
    },
};

export const ENV_NAME = (process.env.ENV || 'dev').toLowerCase();
if (!ENVIRONMENTS[ENV_NAME]) {
    throw new Error(`Unknown ENV "${ENV_NAME}". Use one of: ${Object.keys(ENVIRONMENTS).join(', ')}`);
}

export const env = {
    ...ENVIRONMENTS[ENV_NAME],
    baseURL: process.env.BASE_URL || ENVIRONMENTS[ENV_NAME].baseURL,
    apiURL: process.env.API_URL || ENVIRONMENTS[ENV_NAME].apiURL,
};

/** Path of the saved login session (storage state) for a user key like "User1". */
export function authFile(userKey) {
    return path.resolve(process.cwd(), '.auth', ENV_NAME, `${userKey}.json`);
}

export function hasAuth(userKey) {
    return fs.existsSync(authFile(userKey));
}
