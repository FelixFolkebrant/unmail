import { useMemo } from 'react';
import type { Bootstrap, Case, Mail } from '../../../shared/types';
import { conversationParticipants } from './participants';

export function useConversationPreviews(data: Bootstrap | null) {
  const messagesByCase = useMemo(() => {
    const grouped = new Map<string, Mail[]>();
    const caseByThread = new Map(data?.associations.map(({ threadId, caseId }) => [threadId, caseId]));
    for (const message of data?.messages ?? []) {
      const caseId = caseByThread.get(message.threadId);
      if (!caseId) continue;
      const messages = grouped.get(caseId);
      if (messages) messages.push(message);
      else grouped.set(caseId, [message]);
    }
    for (const messages of grouped.values()) {
      messages.sort((a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt));
    }
    return grouped;
  }, [data?.associations, data?.messages]);

  return (item: Case) => {
    const messages = messagesByCase.get(item.id) ?? [];
    const participants = conversationParticipants(messages, item, data?.account.email ?? '');
    const contactName = participants.length === 1 ? participants[0].name : undefined;
    const latest = messages.at(-1);
    const excerpt = (latest?.body?.trim() || latest?.snippet?.trim() || '').slice(0, 240);
    return { item, messages, participants, contactName, excerpt };
  };
}
