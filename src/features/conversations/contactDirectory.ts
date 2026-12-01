import { type Correspondence, normalizeEmail } from '../../../shared/conversationCorrespondence';
import type { Case, Mail, SavedContact } from '../../../shared/types';

export interface Contact {
  name: string;
  email: string;
  emails: string[];
  names: string[];
  saved?: SavedContact;
  messages: Mail[];
  conversations: Case[];
}

export function conversationContacts(
  correspondence: Correspondence[],
  mailbox: string,
  savedContacts: SavedContact[],
  contactNames?: Record<string, string>,
): Contact[] {
  const ownEmail = normalizeEmail(mailbox);
  const savedByEmail = new Map<string, SavedContact | undefined>();
  for (const saved of savedContacts) {
    for (const email of saved.emails) {
      if (email === ownEmail) continue;
      savedByEmail.set(email, savedByEmail.has(email) ? undefined : saved);
    }
  }

  type Group = {
    emails: Set<string>;
    names: Map<string, string>;
    messages: Set<Mail>;
    conversations: Set<Case>;
    saved?: SavedContact;
  };
  const groups = new Map<string | SavedContact, Group>();
  for (const { item, message, people } of correspondence) {
    for (const { email, name } of people) {
      const saved = savedByEmail.get(email);
      const key = saved ?? email;
      let group = groups.get(key);
      if (!group) {
        group = { emails: new Set(), names: new Map(), messages: new Set(), conversations: new Set(), saved };
        groups.set(key, group);
      }
      group.emails.add(email);
      if (name && normalizeEmail(name) !== email && (group.names.get(name) ?? '') < message.receivedAt)
        group.names.set(name, message.receivedAt);
      group.messages.add(message);
      group.conversations.add(item);
    }
  }

  return [...groups.values()]
    .map(({ emails, names, messages, conversations, saved }) => {
      const savedEmails = saved?.emails.filter((email) => savedByEmail.get(email) === saved) ?? [];
      const email = savedEmails.find((email) => emails.has(email)) ?? [...emails][0];
      const addresses = [
        email,
        ...[...new Set([...emails, ...savedEmails])].filter((value) => value !== email),
      ];
      const recentNames = [...names].sort((a, b) => b[1].localeCompare(a[1])).map(([name]) => name);
      const renamed = addresses.map((address) => contactNames?.[address]).find(Boolean);
      return {
        name: renamed || saved?.name || recentNames[0] || email,
        email,
        emails: addresses,
        names: saved?.name ? [saved.name, ...recentNames] : recentNames,
        saved,
        messages: [...messages].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)),
        conversations: [...conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      };
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.email.localeCompare(b.email),
    );
}
