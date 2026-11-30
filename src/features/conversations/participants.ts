import type { Case, Mail } from '../../../shared/types';
import { senderName } from '../../lib/format';

export interface Participant {
  id: string;
  name: string;
  email: string;
  messages: Mail[];
}

export function conversationParticipants(messages: Mail[], item: Case, accountEmail: string) {
  const participants = new Map<string, Participant>();
  const ownAddress = accountEmail.trim().toLowerCase();
  for (const message of messages) {
    const email = message.fromEmail.trim();
    if (message.outgoing || (ownAddress && email.toLowerCase() === ownAddress)) continue;
    const name = senderName(message);
    const id = email ? `email:${email.toLowerCase()}` : `name:${name}`;
    let participant = participants.get(id);
    if (!participant) {
      participant = { id, name, email, messages: [] };
      participants.set(id, participant);
    }
    participant.messages.push(message);
  }
  if (
    !participants.size &&
    (item.who || item.email) &&
    (!ownAddress || item.email.trim().toLowerCase() !== ownAddress)
  ) {
    return [{ id: 'contact', name: item.who || item.email, email: item.email, messages: [] }];
  }
  return [...participants.values()];
}
