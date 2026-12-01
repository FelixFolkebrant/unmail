import { normalizeEmail } from '../../shared/conversationCorrespondence.ts';
import type { Account, ContactDirectory, SavedContact } from '../../shared/types.ts';
import type { Gmail } from './gmail.ts';
import { requestJson } from './http.ts';

export const contactPhotoScopes = {
  contacts: 'https://www.googleapis.com/auth/contacts.readonly',
  otherContacts: 'https://www.googleapis.com/auth/contacts.other.readonly',
};

type PhotoSource = keyof typeof contactPhotoScopes;
type PeopleIndex = { photos: Map<string, string>; saved: SavedContact[] };
type CachedPeople = { expires: number; people: Promise<PeopleIndex> };
type FieldMetadata = { primary?: boolean; source?: { type: string } };
type ContactField<T> = T & { metadata?: FieldMetadata };
type Person = {
  emailAddresses?: ContactField<{ value: string }>[];
  names?: ContactField<{ displayName?: string }>[];
  organizations?: ContactField<{ name?: string; title?: string }>[];
  phoneNumbers?: ContactField<{ value: string }>[];
  urls?: ContactField<{ value: string }>[];
  photos?: ContactField<{ url: string; default?: boolean }>[];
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

function contactFields<T>(fields: ContactField<T>[] = []) {
  return fields.filter(({ metadata }) => !metadata?.source || metadata.source.type === 'CONTACT');
}

function savedContact(person: Person): SavedContact {
  const emails = contactFields(person.emailAddresses).sort(
    (a, b) => Number(Boolean(b.metadata?.primary)) - Number(Boolean(a.metadata?.primary)),
  );
  const names = contactFields(person.names).filter(({ displayName }) => displayName?.trim());
  return {
    emails: [
      ...new Set(emails.map(({ value }) => normalizeEmail(value)).filter((email) => email.includes('@'))),
    ],
    name: (names.find(({ metadata }) => metadata?.primary) ?? names[0])?.displayName?.trim(),
    organizations: contactFields(person.organizations).flatMap(({ name, title }) =>
      name?.trim() || title?.trim() ? [{ company: name?.trim(), title: title?.trim() }] : [],
    ),
    phones: [
      ...new Set(
        contactFields(person.phoneNumbers)
          .map(({ value }) => value.trim())
          .filter(Boolean),
      ),
    ],
    websites: [
      ...new Set(
        contactFields(person.urls)
          .map(({ value }) => value.trim())
          .filter(Boolean),
      ),
    ],
  };
}

export class PeopleContacts {
  private cache = new Map<string, Map<PhotoSource, CachedPeople>>();

  constructor(private gmail: Gmail) {}

  private async load(accountId: string, source: PhotoSource) {
    const accessToken = await this.gmail.token(accountId);
    const people: PeopleIndex = { photos: new Map(), saved: [] };
    const saved = source === 'contacts';
    const path = saved ? 'people/me/connections' : 'otherContacts';
    const params = new URLSearchParams({
      [saved ? 'personFields' : 'readMask']: saved
        ? 'emailAddresses,names,organizations,phoneNumbers,photos,urls'
        : 'emailAddresses,photos',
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
        if (saved) {
          const contact = savedContact(person);
          if (contact.emails.length) people.saved.push(contact);
        }
        const candidates = (person.photos || []).flatMap((photo) => {
          const url = !photo.default && googlePhotoUrl(photo.url);
          return url ? [{ url, primary: photo.metadata?.primary }] : [];
        });
        const url = (candidates.find((photo) => photo.primary) || candidates[0])?.url;
        if (!url) continue;
        for (const { value } of person.emailAddresses || []) {
          const email = normalizeEmail(value);
          if (email && !people.photos.has(email)) people.photos.set(email, url);
        }
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    return people;
  }

  private forSource(accountId: string, source: PhotoSource) {
    const sources = this.cache.get(accountId) ?? new Map<PhotoSource, CachedPeople>();
    this.cache.set(accountId, sources);
    const cached = sources.get(source);
    if (cached && cached.expires > Date.now()) return cached.people;
    const entry = {
      expires: Infinity,
      people: this.load(accountId, source).then(
        (people) => {
          entry.expires = Date.now() + 60 * 60_000;
          return people;
        },
        (error) => {
          entry.expires = Date.now() + 5 * 60_000;
          throw error;
        },
      ),
    };
    sources.set(source, entry);
    return entry.people;
  }

  async forMailbox(account: Account, emails: Set<string>) {
    if (!emails.size) return {};
    const sources = account.senderPhotoSources || [];
    const [saved, other] = await Promise.all([
      sources.includes('contacts')
        ? this.forSource(account.id, 'contacts').catch(() => undefined)
        : undefined,
      sources.includes('otherContacts')
        ? this.forSource(account.id, 'otherContacts').catch(() => undefined)
        : undefined,
    ]);
    const matches: [string, string][] = [];
    for (const email of emails) {
      const photo = saved?.photos.get(email) || other?.photos.get(email);
      if (photo) matches.push([email, photo]);
    }
    return Object.fromEntries(matches);
  }

  async forDirectory(account: Account, emails: Set<string>): Promise<ContactDirectory> {
    if (!emails.size) return { saved: [], photos: {} };
    const [saved, photos] = await Promise.all([
      account.senderPhotoSources?.includes('contacts') ? this.forSource(account.id, 'contacts') : undefined,
      this.forMailbox(account, emails),
    ]);
    return {
      saved: saved?.saved.filter((contact) => contact.emails.some((email) => emails.has(email))) ?? [],
      photos,
    };
  }

  forget(accountId: string) {
    this.cache.delete(accountId);
  }
}
