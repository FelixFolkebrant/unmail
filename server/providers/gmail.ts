import { randomUUID } from 'node:crypto';
import { compile } from 'html-to-text';
import { categories, type Mail, type MailImportCandidate } from '../../shared/types.ts';
import { config, requireCredentials } from '../config.ts';
import type { Store, Tokens } from '../store.ts';
import { ProviderError, requestJson } from './http.ts';

export interface GmailPayload {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: GmailPayload[];
}
export interface GmailMessage {
  id: string;
  threadId: string;
  snippet: string;
  internalDate: string;
  labelIds?: string[];
  payload: GmailPayload;
}
export interface GmailHistory {
  historyId: string;
  nextPageToken?: string;
  history?: { messagesAdded?: { message: { id: string; threadId: string; labelIds?: string[] } }[] }[];
}
export function shouldArchive(category: string, uncertain: boolean) {
  return category === 'unimportant' && !uncertain;
}

interface DraftAttachment {
  name: string;
  mimeType: string;
  bytes: Buffer;
}

function mimeBase64(bytes: Buffer) {
  return (
    bytes
      .toString('base64')
      .match(/.{1,76}/g)
      ?.join('\r\n') || ''
  );
}

function attachmentDisposition(name: string) {
  const filename = name.replace(/[\r\n]/g, ' ');
  const header = 'Content-Disposition: attachment';
  if (/^[\w. -]{1,40}$/.test(filename)) return `${header}; filename="${filename}"`;
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const segments = encoded.match(/(?:%[0-9A-F]{2}|[^%]){1,18}/g) || ['attachment'];
  const parameters = segments.map((segment, index) => {
    const key = segments.length === 1 ? 'filename*' : `filename*${index}*`;
    return `${key}=${index === 0 ? "UTF-8''" : ''}${segment}`;
  });
  return [header, ...parameters].join(';\r\n ');
}

function draftMime(text: string, attachments: DraftAttachment[]) {
  const body = [
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    mimeBase64(Buffer.from(text)),
  ];
  if (!attachments.length) return body;
  const boundary = `unmail_${randomUUID()}`;
  return [
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    ...body,
    ...attachments.flatMap(({ name, mimeType, bytes }) => {
      const type = /^[\w.+-]+\/[\w.+-]+$/.test(mimeType) ? mimeType : 'application/octet-stream';
      return [
        `--${boundary}`,
        `Content-Type: ${type}`,
        'Content-Transfer-Encoding: base64',
        attachmentDisposition(name),
        '',
        mimeBase64(bytes),
      ];
    }),
    `--${boundary}--`,
  ];
}

export class Gmail {
  private refreshes = new Map<string, Promise<Tokens>>();
  constructor(private store: Store) {}
  async token(accountId: string) {
    requireCredentials('google');
    const tokens = this.store.tokens(accountId);
    if (tokens.expires_at > Date.now() + 60_000) return tokens.access_token;
    let pending = this.refreshes.get(accountId);
    if (!pending) {
      pending = requestJson<{ access_token: string; expires_in: number }>(
        'https://oauth2.googleapis.com/token',
        {
          method: 'POST',
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: tokens.refresh_token,
            client_id: config.googleId,
            client_secret: config.googleSecret,
          }),
        },
      )
        .then((result) => {
          const next = {
            ...tokens,
            access_token: result.access_token,
            expires_at: Date.now() + result.expires_in * 1000,
          };
          const account = this.store.account(accountId);
          if (!account) throw new Error('Account disconnected.');
          const current = this.store.tokens(accountId);
          if (current.access_token !== tokens.access_token) return current;
          this.store.saveAccount(account, next);
          return next;
        })
        .finally(() => this.refreshes.delete(accountId));
      this.refreshes.set(accountId, pending);
    }
    return (await pending).access_token;
  }
  async call<T>(accountId: string, path: string, body?: unknown, method?: string) {
    return requestJson<T>(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
      method: method || (body ? 'POST' : 'GET'),
      headers: { Authorization: `Bearer ${await this.token(accountId)}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }
  message(accountId: string, id: string) {
    return this.call<GmailMessage>(accountId, `messages/${encodeURIComponent(id)}?format=full`);
  }
  async messageMetadata(accountId: string, id: string): Promise<MailImportCandidate> {
    const query = 'format=metadata&metadataHeaders=From&metadataHeaders=Subject';
    const raw = await this.call<GmailMessage>(accountId, `messages/${encodeURIComponent(id)}?${query}`);
    return parseMessageMetadata(raw);
  }
  async messageHtml(accountId: string, id: string, message?: GmailMessage) {
    const raw = message ?? (await this.message(accountId, id));
    const [part] = messageBodyParts(raw.payload, 'text/html');
    if (!part) return '';
    if (part.body?.data) return decodeBody(part, part.body.data).trim();
    const attachmentId = part.body?.attachmentId;
    if (!attachmentId) return '';
    const attachment = await this.call<{ data: string }>(
      accountId,
      `messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`,
    );
    return decodeBody(part, attachment.data).trim();
  }
  async attachmentData(
    accountId: string,
    id: string,
    file: Mail['attachments'][number],
    message?: GmailMessage,
  ) {
    if (file.gmailAttachmentId) {
      const { data } = await this.call<{ data: string }>(
        accountId,
        `messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(file.gmailAttachmentId)}`,
      );
      return Buffer.from(data, 'base64url');
    }
    const raw = message ?? (await this.message(accountId, id));
    const data = messageAttachments(raw).find(({ file: candidate }) => candidate.id === file.id)?.part.body
      ?.data;
    return data === undefined ? undefined : Buffer.from(data, 'base64url');
  }
  async labels(accountId: string) {
    return (await this.call<{ labels: { id: string; name: string }[] }>(accountId, 'labels')).labels;
  }
  async applyCategory(accountId: string, messages: Mail[], category: string, uncertain = false) {
    if (!messages.length) return;
    const labels = await this.labels(accountId);
    const name = uncertain ? 'Unmail/Review' : `Unmail/${category[0].toUpperCase()}${category.slice(1)}`;
    let label = labels.find((l) => l.name === name);
    if (!label)
      label = await this.call(accountId, 'labels', {
        name,
        labelListVisibility: 'labelShow',
        messageListVisibility: 'show',
      });
    const managed = new Set([
      'Unmail/Review',
      ...categories.map((c) => `Unmail/${c[0].toUpperCase()}${c.slice(1)}`),
    ]);
    const removeLabelIds = labels.filter((l) => managed.has(l.name) && l.id !== label?.id).map((l) => l.id);
    // Preserve existing archives and Sent. Only restore mail this app archived.
    const archive = shouldArchive(category, uncertain);
    if (archive) {
      removeLabelIds.push('INBOX');
      // Persist archive intent before the network call, including ambiguous timeouts.
      for (const message of messages)
        if (message.inInbox) this.store.saveMessage({ ...message, archivedByUnmail: true });
    }
    if (!label) throw new Error('Gmail label could not be created.');
    const addLabelIds = [label.id];
    await this.call(accountId, 'messages/batchModify', {
      ids: messages.map((m) => m.id),
      addLabelIds,
      removeLabelIds,
    });
    const restoreIds = messages.filter((m) => m.archivedByUnmail && !archive).map((m) => m.id);
    if (restoreIds.length)
      await this.call(accountId, 'messages/batchModify', {
        ids: restoreIds,
        addLabelIds: ['INBOX'],
        removeLabelIds: [],
      });
    for (const message of messages) {
      const restore = restoreIds.includes(message.id);
      this.store.saveMessage({
        ...message,
        inInbox: archive ? false : restore || message.inInbox,
        archivedByUnmail: archive ? message.archivedByUnmail || message.inInbox : false,
        labels: [
          ...new Set([
            ...message.labels.filter((id) => !removeLabelIds.includes(id)),
            ...addLabelIds,
            ...(restore ? ['INBOX'] : []),
          ]),
        ],
      });
    }
  }

  async createDraft(
    accountId: string,
    mail: Mail,
    text: string,
    existingId?: string,
    attachments: DraftAttachment[] = [],
  ) {
    // No send endpoint is exposed by this application.
    const clean = (s: string) => s.replace(/[\r\n]/g, ' ');
    const subject = /^re:/i.test(mail.subject) ? mail.subject : `Re: ${mail.subject}`;
    const raw = [
      `To: ${clean(mail.fromEmail)}`,
      `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`,
      'MIME-Version: 1.0',
      ...(mail.messageId
        ? [`In-Reply-To: ${clean(mail.messageId)}`, `References: ${clean(mail.messageId)}`]
        : []),
      ...draftMime(text, attachments),
    ].join('\r\n');
    const body = { message: { threadId: mail.threadId, raw: Buffer.from(raw).toString('base64url') } };
    if (existingId) {
      try {
        return await this.call<{ id: string }>(
          accountId,
          `drafts/${encodeURIComponent(existingId)}`,
          body,
          'PUT',
        );
      } catch (error) {
        if (!(error instanceof ProviderError) || error.status !== 404) throw error;
      }
    }
    return this.call<{ id: string }>(accountId, 'drafts', body);
  }
}
const header = (payload: GmailPayload, name: string) =>
  payload.headers?.find((h) => h.name.toLowerCase() === name)?.value || '';
const disposition = (part: GmailPayload) =>
  header(part, 'content-disposition').split(';', 1)[0].trim().toLowerCase();

function relatedRoot(payload: GmailPayload) {
  const parts = payload.parts || [];
  const start = header(payload, 'content-type').match(/;\s*start\s*=\s*"?([^";\s]+)/i)?.[1];
  return (start && parts.find((part) => header(part, 'content-id').trim() === start)) || parts[0];
}

function decodeBody(part: GmailPayload, data: string) {
  const bytes = Buffer.from(data, 'base64url');
  const charset = header(part, 'content-type').match(/;\s*charset\s*=\s*"?([^";\s]+)/i)?.[1];
  if (charset) {
    try {
      return new TextDecoder(charset).decode(bytes);
    } catch {
      // Fall back to UTF-8 when the MIME charset is unknown.
    }
  }
  return bytes.toString('utf8');
}

function messageBodyParts(payload: GmailPayload, type: string): GmailPayload[] {
  const mimeType = payload.mimeType?.toLowerCase();
  if (payload.filename || disposition(payload) === 'attachment') return [];
  if (mimeType === type && (payload.body?.data || payload.body?.attachmentId)) return [payload];
  if (mimeType === 'message/rfc822') return [];
  const parts = payload.parts || [];
  if (mimeType === 'multipart/related') {
    const root = relatedRoot(payload);
    return root ? messageBodyParts(root, type) : [];
  }
  const bodies = parts.map((part) => messageBodyParts(part, type)).filter((body) => body.length);
  return mimeType === 'multipart/alternative' ? bodies.at(-1) || [] : bodies.flat();
}

const toText = compile({
  wordwrap: false,
  selectors: ['style', 'script', 'head', 'img'].map((selector) => ({ selector, format: 'skip' })),
});
function attachmentParts(
  part: GmailPayload,
  related = false,
): { part: GmailPayload; related: boolean; disposition: string }[] {
  const kind = disposition(part);
  const root = part.mimeType?.toLowerCase() === 'multipart/related' ? relatedRoot(part) : undefined;
  return [
    ...(part.filename || kind === 'attachment' ? [{ part, related, disposition: kind }] : []),
    ...(part.parts || []).flatMap((child) => attachmentParts(child, related || (!!root && child !== root))),
  ];
}

function messageAttachments(raw: GmailMessage, html?: string) {
  const refs = new Set(
    Array.from(html?.matchAll(/\bcid:([^\s"'<>()]+)/gi) ?? [], ([, id]) => id.toLowerCase()),
  );
  let named = 0;
  return attachmentParts(raw.payload).flatMap(({ part, related, disposition }, index) => {
    // Keep the original attachment IDs for named files when older mail is refreshed.
    const id = `${raw.id}-${part.filename ? named++ : `unnamed-${index}`}`;
    const contentId = header(part, 'content-id').trim().replace(/^<|>$/g, '').toLowerCase();
    if (disposition !== 'attachment' && (disposition === 'inline' || related || refs.has(contentId)))
      return [];
    return [
      {
        part,
        file: {
          id,
          name: part.filename || 'Attachment',
          size: part.body?.size || 0,
          mimeType: part.mimeType || 'application/octet-stream',
          gmailAttachmentId: part.body?.attachmentId,
        },
      },
    ];
  });
}

export function parseGmailAttachments(raw: GmailMessage, html?: string): Mail['attachments'] {
  const [part] = html === undefined ? messageBodyParts(raw.payload, 'text/html') : [];
  const body = part?.body?.data ? decodeBody(part, part.body.data) : html;
  return messageAttachments(raw, body).map(({ file }) => file);
}
function parseMessageMetadata(raw: GmailMessage): MailImportCandidate {
  const fromHeader = header(raw.payload, 'from');
  const fromEmail = fromHeader.match(/<([^>]+)>/)?.[1] || fromHeader.trim();
  const from =
    fromHeader
      .replace(/<[^>]+>/, '')
      .replace(/^"|"$/g, '')
      .trim() || fromEmail;
  return {
    id: raw.id,
    subject: header(raw.payload, 'subject'),
    from,
    fromEmail,
    receivedAt: new Date(Number(raw.internalDate)).toISOString(),
  };
}
export function parseGmailMessage(
  raw: GmailMessage,
  accountId: string,
  accountEmail: string,
): Mail & { htmlBody?: string } {
  const metadata = parseMessageMetadata(raw);
  const plain = messageBodyParts(raw.payload, 'text/plain')
    .map((part) => (part.body?.data ? decodeBody(part, part.body.data) : ''))
    .join('\n');
  const [htmlPart] = messageBodyParts(raw.payload, 'text/html');
  const htmlBody = htmlPart?.body?.data ? decodeBody(htmlPart, htmlPart.body.data).trim() : undefined;
  return {
    ...metadata,
    accountId,
    threadId: raw.threadId,
    to: header(raw.payload, 'to'),
    body: plain.trim() ? plain : (htmlBody && toText(htmlBody)) || raw.snippet,
    bodyFormat: htmlBody || htmlPart?.body?.attachmentId ? 'html' : 'text',
    htmlBody,
    snippet: raw.snippet,
    outgoing:
      metadata.fromEmail.toLowerCase() === accountEmail.toLowerCase() ||
      Boolean(raw.labelIds?.includes('SENT')),
    inInbox: Boolean(raw.labelIds?.includes('INBOX')),
    labels: raw.labelIds || [],
    messageId: header(raw.payload, 'message-id'),
    attachments: parseGmailAttachments(raw, htmlBody),
    attachmentsChecked: true,
  };
}
