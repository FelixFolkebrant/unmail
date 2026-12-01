import { clsx } from 'clsx';
import { ProjectTags } from '../../components/ProjectTags';
import { relative } from '../../lib/format';
import { ConversationAvatars } from './ConversationAvatars';
import type { useConversationPreviews } from './useConversationPreviews';

type ConversationPreview = ReturnType<ReturnType<typeof useConversationPreviews>>;

interface ConversationRowProps {
  preview: ConversationPreview;
  selected?: boolean;
  onOpen: () => void;
}

export function ConversationRow({
  preview: { item, participants, contactName, excerpt },
  selected,
  onOpen,
}: ConversationRowProps) {
  return (
    <button
      type="button"
      className={clsx('conversation-row', selected && 'selected')}
      onClick={onOpen}
      aria-pressed={selected}
    >
      <ConversationAvatars participants={participants} />
      <span className="conversation-row-copy">
        <span className="conversation-row-heading flex items-baseline justify-between gap-row">
          {contactName ? (
            <strong className="min-w-0 truncate">{contactName}</strong>
          ) : (
            <span className="conversation-row-subject">{item.title}</span>
          )}
          <time dateTime={item.updatedAt}>{relative(item.updatedAt)}</time>
        </span>
        {contactName && <span className="conversation-row-subject">{item.title}</span>}
        {excerpt && <span className="conversation-row-excerpt">{excerpt}</span>}
        <ProjectTags caseId={item.id} />
      </span>
    </button>
  );
}
