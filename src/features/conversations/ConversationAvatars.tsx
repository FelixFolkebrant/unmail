import { SenderAvatar } from '../../components/SenderAvatar';
import type { Participant } from './participants';

export function ConversationAvatars({ participants }: { participants: Participant[] }) {
  if (!participants.length) return null;
  const avatars = participants
    .toSorted(
      (a, b) =>
        Date.parse(b.messages.at(-1)?.receivedAt ?? '') - Date.parse(a.messages.at(-1)?.receivedAt ?? ''),
    )
    .slice(0, 2);
  return (
    <span className="conversation-avatars">
      {avatars.map(({ id, name, email }) => (
        <SenderAvatar key={id} name={name} email={email} />
      ))}
    </span>
  );
}
