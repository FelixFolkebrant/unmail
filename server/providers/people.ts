import type { Account } from '../../shared/types.ts';
import type { Gmail } from './gmail.ts';
import { requestJson } from './http.ts';

export const contactPhotoScopes = {
  contacts: 'https://www.googleapis.com/auth/contacts.readonly',
  otherContacts: 'https://www.googleapis.com/auth/contacts.other.readonly',
};

type PhotoSource = keyof typeof contactPhotoScopes;
type PhotoMap = Map<string, string>;
type Person = {
  emailAddresses?: { value: string }[];
  photos?: { url: string; default?: boolean; metadata?: { primary?: boolean } }[];
};
type PeoplePage = { connections?: Person[]; otherContacts?: Person[]; nextPageToken?: string };

function googlePhotoUrl(value: string) {
  try {
    const url = new URL(value);
    if (
      url.protocol === 'https:' &&
      url.hostname.endsWith('.googleusercontent.com') &&
      !url.port &&
      !url.username &&
      !url.password
    )
      return url.href;
  } catch {
    // A malformed photo URL should leave the initials visible.
  }
}

export class PeoplePhotos {
  private cache = new Map<string, Map<PhotoSource, { expires: number; photos: Promise<PhotoMap> }>>();

  constructor(private gmail: Gmail) {}

  private async load(accountId: string, source: PhotoSource) {
    const accessToken = await this.gmail.token(accountId);
    const photos: PhotoMap = new Map();
    const saved = source === 'contacts';
    const path = saved ? 'people/me/connections' : 'otherContacts';
    const params = new URLSearchParams({
      [saved ? 'personFields' : 'readMask']: 'emailAddresses,photos',
      pageSize: '1000',
    });
    params.append('sources', 'READ_SOURCE_TYPE_CONTACT');
    params.append('sources', 'READ_SOURCE_TYPE_PROFILE');
    let pageToken: string | undefined;
    do {
      if (pageToken) params.set('pageToken', pageToken);
      const page = await requestJson<PeoplePage>(`https://people.googleapis.com/v1/${path}?${params}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      });
      for (const person of page.connections || page.otherContacts || []) {
        const candidates = (person.photos || []).flatMap((photo) => {
          const url = !photo.default && googlePhotoUrl(photo.url);
          return url ? [{ url, primary: photo.metadata?.primary }] : [];
        });
        const url = (candidates.find((photo) => photo.primary) || candidates[0])?.url;
        if (!url) continue;
        for (const { value } of person.emailAddresses || []) {
          const email = value.trim().toLowerCase();
          if (email && !photos.has(email)) photos.set(email, url);
        }
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    return photos;
  }

  private forSource(accountId: string, source: PhotoSource) {
    const sources = this.cache.get(accountId) || new Map();
    this.cache.set(accountId, sources);
    const cached = sources.get(source);
    if (cached && cached.expires > Date.now()) return cached.photos;
    const entry = {
      expires: Infinity,
      photos: this.load(accountId, source).then(
        (photos) => {
          entry.expires = Date.now() + 60 * 60_000;
          return photos;
        },
        () => {
          entry.expires = Date.now() + 5 * 60_000;
          return new Map<string, string>();
        },
      ),
    };
    sources.set(source, entry);
    return entry.photos;
  }

  async forMailbox(account: Account, emails: Set<string>) {
    if (!emails.size) return {};
    const sources = account.senderPhotoSources || [];
    const [saved, other] = await Promise.all([
      sources.includes('contacts') ? this.forSource(account.id, 'contacts') : undefined,
      sources.includes('otherContacts') ? this.forSource(account.id, 'otherContacts') : undefined,
    ]);
    const matches: [string, string][] = [];
    for (const email of emails) {
      const photo = saved?.get(email) || other?.get(email);
      if (photo) matches.push([email, photo]);
    }
    return Object.fromEntries(matches);
  }

  forget(accountId: string) {
    this.cache.delete(accountId);
  }
}
