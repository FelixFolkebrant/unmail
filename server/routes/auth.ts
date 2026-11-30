import { randomBytes } from 'node:crypto';
import type { Express } from 'express';
import { z } from 'zod';
import { config, requireCredentials } from '../config.ts';
import { requestJson } from '../providers/http.ts';
import { contactPhotoScopes } from '../providers/people.ts';
import type { RouteContext } from './context.ts';

export function registerAuthRoutes(app: Express, context: RouteContext) {
  const { store } = context;
  const pendingOAuth = new Map<string, { verifier: string; expires: number }>();
  app.get('/api/auth/google', (_req, res) => {
    requireCredentials('google');
    const state = randomBytes(32).toString('base64url');
    for (const [id, entry] of pendingOAuth) if (entry.expires < Date.now()) pendingOAuth.delete(id);
    const verifier = randomBytes(32).toString('base64url');
    pendingOAuth.set(state, { verifier, expires: Date.now() + 600_000 });
    res.cookie('unmail_oauth', verifier, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 600_000,
      path: '/api/auth',
    });
    const params = new URLSearchParams({
      client_id: config.googleId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: ['https://www.googleapis.com/auth/gmail.modify', ...Object.values(contactPhotoScopes)].join(' '),
      include_granted_scopes: 'true',
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  });
  app.get('/api/auth/google/callback', async (req, res) => {
    const state = String(req.query.state || '');
    const entry = pendingOAuth.get(state);
    pendingOAuth.delete(state);
    const cookie = req.headers.cookie
      ?.split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('unmail_oauth='))
      ?.split('=')[1];
    res.clearCookie('unmail_oauth', { path: '/api/auth' });
    try {
      requireCredentials('google');
      if (!entry || entry.expires < Date.now() || entry.verifier !== cookie)
        throw new Error('The Gmail sign-in session expired. Try again.');
      if (req.query.error) throw new Error('Gmail sign-in was cancelled.');
      const code = z.string().min(1).parse(req.query.code);
      const tokens = await requestJson<{
        access_token: string;
        refresh_token?: string;
        expires_in: number;
        scope?: string;
      }>('https://oauth2.googleapis.com/token', {
        method: 'POST',
        body: new URLSearchParams({
          code,
          client_id: config.googleId,
          client_secret: config.googleSecret,
          redirect_uri: config.redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      const profile = await requestJson<{ emailAddress: string; historyId: string }>(
        'https://gmail.googleapis.com/gmail/v1/users/me/profile',
        { headers: { Authorization: `Bearer ${tokens.access_token}` } },
      );
      const id = `gmail:${profile.emailAddress.toLowerCase()}`;
      const old = store.account(id);
      const granted = new Set(tokens.scope?.split(/\s+/));
      const senderPhotoSources = (
        Object.keys(contactPhotoScopes) as (keyof typeof contactPhotoScopes)[]
      ).filter((source) => granted.has(contactPhotoScopes[source]));
      const refreshToken = tokens.refresh_token || (old ? store.tokens(id).refresh_token : '');
      if (!refreshToken)
        throw new Error('Google did not return offline access. Revoke the app grant and connect again.');
      store.saveAccount(
        {
          id,
          email: profile.emailAddress,
          name: profile.emailAddress.split('@')[0],
          demo: false,
          connected: true,
          senderPhotoSources,
          lastSync: old?.lastSync,
        },
        {
          access_token: tokens.access_token,
          refresh_token: refreshToken,
          expires_at: Date.now() + tokens.expires_in * 1000,
        },
        old ? undefined : profile.historyId,
      );
      res.redirect(`${config.origin}/?account=${encodeURIComponent(id)}`);
    } catch (e) {
      res.redirect(
        `${config.origin}/?error=${encodeURIComponent(e instanceof Error ? e.message : 'Gmail connection failed.')}`,
      );
    }
  });
}
