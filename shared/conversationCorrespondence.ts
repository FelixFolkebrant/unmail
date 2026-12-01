import emailAddresses from 'email-addresses';
import type { Bootstrap, Case, Mail } from './types.ts';

export interface Correspondence {
  item: Case;
  message: Mail;
  people: { email: string; name: string }[];
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

function correspondents(message: Mail) {
  if (!message.outgoing) return [{ email: normalizeEmail(message.fromEmail), name: message.from.trim() }];

  const recipients = emailAddresses.parseAddressList(message.to) ?? [];
  return recipients
    .flatMap((recipient) => (recipient.type === 'group' ? recipient.addresses : [recipient]))
    .map(({ address, name }) => ({ email: normalizeEmail(address), name: name ?? '' }));
}

export function* conversationCorrespondence({
  account,
  cases,
  messages,
  associations,
}: Pick<Bootstrap, 'account' | 'cases' | 'messages' | 'associations'>): Generator<Correspondence> {
  const ownEmail = normalizeEmail(account.email);
  const conversations = new Map(
    cases
      .filter((item) => item.category === 'conversations' && item.status !== 'uncertain')
      .map((item) => [item.id, item]),
  );
  const caseByThread = new Map(associations.map(({ threadId, caseId }) => [threadId, caseId]));
  for (const message of messages) {
    const item = conversations.get(caseByThread.get(message.threadId) ?? '');
    if (!item) continue;
    const people = correspondents(message).filter(({ email }) => email.includes('@') && email !== ownEmail);
    if (people.length) yield { item, message, people };
  }
}
