import { randomUUID } from 'node:crypto';
import type { Case, Category, Identifier, Mail } from '../../shared/types.ts';
import type { Store } from '../store.ts';

export const normalizeIdentifier = (id: Identifier) =>
  `${id.type.toLowerCase().trim()}:${id.issuer.toLowerCase().trim()}:${id.value.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
export function findMatch(cases: Case[], identifiers: Identifier[]): Case | undefined {
  const keys = new Set(identifiers.filter((i) => i.type && i.issuer && i.value).map(normalizeIdentifier));
  const matches = cases.filter((item) => item.identifiers.some((id) => keys.has(normalizeIdentifier(id))));
  return matches.length === 1 ? matches[0] : undefined;
}
export function statusOnArrival(category: Category, outgoing: boolean, uncertain: boolean): Case['status'] {
  if (uncertain) return 'uncertain';
  if (category === 'updates') return 'unseen';
  if (category === 'conversations') return outgoing ? 'waiting' : 'open';
  return 'open';
}
export type Extraction = Pick<
  Case,
  | 'category'
  | 'title'
  | 'summary'
  | 'kind'
  | 'details'
  | 'source'
  | 'context'
  | 'identifiers'
  | 'entities'
  | 'topics'
  | 'draft'
> &
  Pick<Partial<Case>, 'dueAt' | 'action' | 'tracking' | 'nextAction'> & {
    confidence: number;
    uncertain: boolean;
  };
export function resolveCaseArrival(store: Store, mail: Mail, extraction: Extraction) {
  const known = store.caseForThread(mail.accountId, mail.threadId);
  const matched = known || findMatch(store.cases(mail.accountId), extraction.identifiers);
  if (matched && new Date(mail.receivedAt).getTime() < new Date(matched.updatedAt).getTime()) {
    return { matched, keepExisting: true as const, category: matched.category, status: matched.status };
  }
  const category = matched?.manualCategory ? matched.category : extraction.category;
  const status = statusOnArrival(category, mail.outgoing, extraction.uncertain && !matched?.manualCategory);
  return { matched, keepExisting: false as const, category, status };
}
export function ingest(store: Store, mail: Mail, extraction: Extraction): Case {
  const { matched, keepExisting, category, status } = resolveCaseArrival(store, mail, extraction);
  if (keepExisting) {
    store.transaction(() => {
      store.saveMessage(mail);
      store.associate(mail.accountId, mail.threadId, matched.id);
      store.queueLabels(matched);
    });
    return matched;
  }
  const { uncertain: _, ...fields } = extraction;
  const item: Case = {
    id: matched?.id || randomUUID(),
    accountId: mail.accountId,
    who: mail.outgoing ? mail.to.replace(/<[^>]+>/, '').trim() || mail.to : mail.from,
    email: mail.outgoing ? mail.to.match(/<([^>]+)>/)?.[1] || mail.to : mail.fromEmail,
    ...matched,
    ...fields,
    category,
    status,
    // Incoming mail reopens the case and clears a previous snooze, but preserves user context.
    updatedAt: mail.receivedAt,
    snoozedUntil: undefined,
    manualCategory: matched?.manualCategory,
    draft: category === 'conversations' ? matched?.draft || fields.draft : '',
    notes: matched?.notes || [],
    documents: matched?.documents || [],
    identifiers: [
      ...new Map(
        [...(matched?.identifiers || []), ...extraction.identifiers].map((i) => [normalizeIdentifier(i), i]),
      ).values(),
    ],
    entities: [...new Set([...(matched?.entities || []), ...extraction.entities])],
    topics: [...new Set([...(matched?.topics || []), ...extraction.topics])],
  };
  store.transaction(() => {
    store.saveCase(item);
    store.saveMessage(mail);
    store.associate(mail.accountId, mail.threadId, item.id);
    store.queueLabels(item);
  });
  return item;
}
export function relatedCases(store: Store, item: Case) {
  const words = new Set([...item.entities, ...item.topics].map((w) => w.toLowerCase()));
  return store
    .cases(item.accountId)
    .filter((c) => c.id !== item.id && [...c.entities, ...c.topics].some((w) => words.has(w.toLowerCase())));
}
