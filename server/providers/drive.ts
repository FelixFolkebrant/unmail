import { z } from 'zod';
import type { DriveDraftFile, DriveEntry, DriveListing } from '../../shared/types.ts';
import type { Gmail } from './gmail.ts';
import { providerResponse, requestJson } from './http.ts';

export const driveScope = 'https://www.googleapis.com/auth/drive.readonly';
export const driveId = z.string().regex(/^[A-Za-z0-9_-]{1,200}$/, 'Invalid Google Drive ID.');
export const drivePath = z.array(driveId).max(100);
export const draftDriveFiles = z
  .array(
    z
      .object({
        projectId: z.uuid(),
        folderId: driveId.optional(),
        path: drivePath,
        fileId: driveId,
        name: z.string().min(1).max(1024),
      })
      .refine((file) => file.folderId !== undefined || file.path.length === 0, 'Choose a linked folder.'),
  )
  .max(20)
  .refine(
    (files) => new Set(files.map((file) => file.fileId)).size === files.length,
    'Duplicate Drive files.',
  );
export const attachmentBudget = 15 * 1024 * 1024;

const base = 'https://www.googleapis.com/drive/v3/files';
const folderType = 'application/vnd.google-apps.folder';
const exportAsPdf = new Set(
  ['document', 'spreadsheet', 'presentation', 'drawing'].map((type) => `application/vnd.google-apps.${type}`),
);
const fileFields = 'id,name,mimeType,parents,trashed,size,capabilities(canDownload)';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  trashed?: boolean;
  size?: string;
  capabilities?: { canDownload?: boolean };
}

function attachable(file: DriveFile) {
  return (
    !!file.capabilities?.canDownload &&
    (exportAsPdf.has(file.mimeType) ||
      (!file.mimeType.startsWith('application/vnd.google-apps.') && Number(file.size) <= attachmentBudget))
  );
}

export function driveResourceId(input: string) {
  if (driveId.safeParse(input).success) return input;
  const url = URL.parse(input);
  if (url?.protocol === 'https:') {
    const path = url.pathname;
    if (url.hostname === 'drive.google.com') {
      const id =
        /^\/(?:drive\/(?:u\/\d+\/)?)?folders\/([^/]+)\/?$/.exec(path)?.[1] ||
        /^\/file\/(?:u\/\d+\/)?d\/([^/]+)/.exec(path)?.[1] ||
        (path === '/open' ? url.searchParams.get('id') : null);
      if (id) return driveId.parse(id);
    }
    if (url.hostname === 'docs.google.com') {
      const id =
        /^\/(?:document|spreadsheets|presentation|drawings|forms)\/(?:u\/\d+\/)?d\/(?!e\/)([^/]+)/.exec(
          path,
        )?.[1];
      if (id) return driveId.parse(id);
    }
  }
  throw new Error('Enter a Google Drive file or folder link.');
}

function driveEntry(file: DriveFile): DriveEntry {
  return {
    id: file.id,
    name: file.name,
    folder: file.mimeType === folderType,
    attachable: attachable(file),
  };
}

export class Drive {
  constructor(private gmail: Gmail) {}

  private async auth(accountId: string) {
    return { headers: { Authorization: `Bearer ${await this.gmail.token(accountId)}` } };
  }

  private async metadata(accountId: string, id: string) {
    const file = await requestJson<DriveFile>(
      `${base}/${id}?supportsAllDrives=true&fields=${fileFields}`,
      await this.auth(accountId),
    );
    if (file.trashed) throw new Error('This item is in the Google Drive trash.');
    return file;
  }

  async folder(accountId: string, id: string) {
    const file = await this.metadata(accountId, id);
    if (file.mimeType !== folderType) throw new Error('Choose a Google Drive folder.');
    return file;
  }

  async entry(accountId: string, id: string) {
    return driveEntry(await this.metadata(accountId, id));
  }

  private async resolveFolder(accountId: string, rootId: string, path: string[]) {
    await this.folder(accountId, rootId);
    let current = rootId;
    for (const id of path) {
      const file = await this.folder(accountId, id);
      if (!file.parents?.includes(current))
        throw new Error('This folder is outside the linked Drive folder.');
      current = id;
    }
    return current;
  }

  async list(accountId: string, rootId: string, path: string[], pageToken?: string): Promise<DriveListing> {
    const folderId = await this.resolveFolder(accountId, rootId, path);
    const query = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields: `nextPageToken,files(${fileFields})`,
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      orderBy: 'folder,name_natural',
      pageSize: '100',
    });
    if (pageToken) query.set('pageToken', pageToken);
    const page = await requestJson<{ files?: DriveFile[]; nextPageToken?: string }>(
      `${base}?${query}`,
      await this.auth(accountId),
    );
    const entries = (page.files || []).map(driveEntry);
    return { entries, nextPageToken: page.nextPageToken };
  }

  async download(accountId: string, selection: DriveDraftFile, remaining: number) {
    const { folderId, path, fileId } = selection;
    const parent = folderId ? await this.resolveFolder(accountId, folderId, path) : undefined;
    const file = await this.metadata(accountId, fileId);
    if (parent && !file.parents?.includes(parent))
      throw new Error('This file is outside the linked Drive folder.');
    if (!attachable(file)) throw new Error(`“${file.name}” can’t be attached from Drive.`);
    const exportPdf = exportAsPdf.has(file.mimeType);
    if (!exportPdf && Number(file.size) > remaining) throw new Error('Drive attachments exceed 15 MB.');
    const mimeType = exportPdf ? 'application/pdf' : file.mimeType;
    const url = exportPdf
      ? `${base}/${fileId}/export?mimeType=${encodeURIComponent(mimeType)}`
      : `${base}/${fileId}?alt=media&supportsAllDrives=true`;
    const response = await providerResponse(url, await this.auth(accountId));
    const reader = response.body?.getReader();
    if (!reader) throw new Error(`Drive returned no content for “${file.name}”.`);
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > remaining) {
        await reader.cancel();
        throw new Error('Drive attachments exceed 15 MB.');
      }
      chunks.push(value);
    }
    const name = exportPdf && !file.name.toLowerCase().endsWith('.pdf') ? `${file.name}.pdf` : file.name;
    return { name, mimeType, bytes: Buffer.concat(chunks, length) };
  }
}
