import { randomBytes } from 'node:crypto';
import type { Express } from 'express';
import { z } from 'zod';
import { config, requireCredentials } from '../config.ts';
import { driveScope } from '../providers/drive.ts';
import { requestJson } from '../providers/http.ts';
import { contactPhotoScopes } from '../providers/people.ts';
import type { RouteContext } from './context.ts';

export function registerAuthRoutes(app: Express, context: RouteContext) {
  const { store, selected } = context;
  const pendingOAuth = new Map<
    string,
    {
      verifier: string;
      expires: number;
      driveAccount?: string;
      project?: string;
    }
  >();
  app.get('/api/auth/google', (req, res) => {
    requireCredentials('google');
    const driveAccount = z.string().optional().parse(req.query.driveAccount);
    const project = z.uuid().optional().parse(req.query.project);
    const account = driveAccount ? selected(driveAccount) : undefined;
    if (account?.demo) throw new Error('Connect Gmail before connecting Google Drive.');
    if (project && (!account || !store.project(account.id, project))) throw new Error('Project not found.');
    const state = randomBytes(32).toString('base64url');
    for (const [id, entry] of pendingOAuth) if (entry.expires < Date.now()) pendingOAuth.delete(id);
    const verifier = randomBytes(32).toString('base64url');
    pendingOAuth.set(state, { verifier, expires: Date.now() + 600_000, driveAccount, project });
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
      scope: [
        'https://www.googleapis.com/auth/gmail.modify',
        ...Object.values(contactPhotoScopes),
        ...(account ? [driveScope] : []),
      ].join(' '),
      include_granted_scopes: 'true',
      access_type: 'offline',
      prompt: 'consent',
      state,
      ...(account && { login_hint: account.email }),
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
    const target = new URL(config.origin);
    if (entry?.project) target.hash = `projects/${entry.project}/overview`;
    if (entry?.driveAccount) target.searchParams.set('account', entry.driveAccount);
    try {
      requireCredentials('google');
      if (!entry || entry.expires < Date.now() || entry.verifier !== cookie)
        throw new Error('The Gmail sign-in session expired. Try again.');
      if (req.query.error)
        throw new Error(
          entry.driveAccount ? 'Google Drive connection was cancelled.' : 'Gmail sign-in was cancelled.',
        );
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
      const driveConnected = granted.has(driveScope);
      if (entry.driveAccount && entry.driveAccount !== id)
        throw new Error('Choose the Google account that owns this mailbox.');
      if (entry.driveAccount && !driveConnected) throw new Error('Google Drive access was not granted.');
      if (entry.driveAccount && !old?.driveConnected && !tokens.refresh_token)
        throw new Error('Google did not return offline Drive access. Try connecting Drive again.');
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
          driveConnected,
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
      target.searchParams.set('account', id);
      res.redirect(target.toString());
    } catch (e) {
      target.searchParams.set('error', e instanceof Error ? e.message : 'Google connection failed.');
      res.redirect(target.toString());
    }
  });
}
