import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';

loadEnv({ quiet: true });
const origin = process.env.APP_ORIGIN || 'http://localhost:5173';
export const config = {
  development: process.env.NODE_ENV !== 'production',
  port: Number(process.env.PORT || 3001),
  origin,
  dataDir: resolve(process.env.DATA_DIR || './data'),
  googleId: process.env.GOOGLE_CLIENT_ID || '',
  googleSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  redirectUri: process.env.GOOGLE_REDIRECT_URI || new URL('/api/auth/google/callback', origin).href,
  openrouterKey: process.env.OPENROUTER_API_KEY || '',
  jevModel: process.env.JEV_MODEL || 'typesafe/jev-1.14',
  classificationModel: process.env.CLASSIFICATION_MODEL || 'openai/gpt-6-luna',
  draftModel: process.env.DRAFT_MODEL || 'openai/gpt-6-terra',
  syncInterval: Math.max(15, Number(process.env.SYNC_INTERVAL_SECONDS || 60)) * 1000,
};

export function requireCredentials(...providers: ('google' | 'openrouter')[]) {
  const required = {
    google: { GOOGLE_CLIENT_ID: config.googleId, GOOGLE_CLIENT_SECRET: config.googleSecret },
    openrouter: { OPENROUTER_API_KEY: config.openrouterKey },
  };
  const missing = providers.flatMap((provider) =>
    Object.entries(required[provider])
      .filter(([, value]) => !value.trim())
      .map(([name]) => name),
  );
  if (missing.length) throw new Error(`Missing ${missing.join(', ')}. Add to .env and restart the server.`);
}
