import { ChevronDown, FileText, MoreHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Mail } from '../../../shared/types';
import { FullMailDialog, gmailThreadUrl } from '../../components/CaseActions';
import { MailBody } from '../../components/MailBody';
import { SenderAvatar } from '../../components/SenderAvatar';
import { IconButton, Popover } from '../../components/ui';
import { fullTime, senderName, time } from '../../lib/format';
import type { indexMailPreviews } from '../../lib/mailPreview';
import { useStore } from '../../lib/store';

export function ThreadMessage({
  message,
  latest,
  previewFor,
}: {
  message: Mail;
  latest: boolean;
  previewFor: ReturnType<typeof indexMailPreviews>;
}) {
  const sender = message.outgoing ? 'You' : senderName(message);
  const { data } = useStore();
  const [fullMailOpen, setFullMailOpen] = useState(false);
  const preview = useMemo(() => previewFor(message), [message, previewFor]);
  return (
    <article
      id={`thread-message-${message.id}`}
      className={`thread-message ${message.outgoing ? 'outgoing' : 'incoming'}`}
      tabIndex={-1}
    >
      {!message.outgoing && (
        <SenderAvatar name={sender} email={message.fromEmail} className="message-avatar" />
      )}
      <div className="thread-message-card">
        <header className="thread-message-meta">
          <strong>{sender}</strong>
          <details className="thread-message-details">
            <summary title="Email details" aria-label={`Email details, ${fullTime(message.receivedAt)}`}>
              <time dateTime={message.receivedAt}>{time(message.receivedAt)}</time>
              <ChevronDown size={12} aria-hidden="true" />
            </summary>
            <dl>
              <dt>From</dt>
              <dd>{message.fromEmail || sender}</dd>
              <dt>To</dt>
              <dd>{message.to || '—'}</dd>
              <dt>Subject</dt>
              <dd>{message.subject || '—'}</dd>
            </dl>
          </details>
        </header>
        <div
          className={`thread-bubble ${message.bodyFormat === 'text' || (!message.bodyFormat && message.accountId === 'demo') ? '' : 'formatted'}`}
        >
          <MailBody message={message} preview={preview} defer={!latest} />
          {message.attachments.length > 0 && (
            <div className="email-attachments">
              {message.attachments.map((file) => (
                <a
                  className="file-link"
                  key={file.id}
                  href={`/api/accounts/${encodeURIComponent(message.accountId)}/messages/${message.id}/attachments/${file.id}`}
                  download
                >
                  <FileText size={16} />
                  {file.name}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
      <Popover
        className="message-actions"
        trigger={(toggle, open) => (
          <IconButton
            label="Message actions"
            className="min-h-[26px] w-[25px]"
            aria-expanded={open}
            onClick={toggle}
          >
            <MoreHorizontal size={17} />
          </IconButton>
        )}
      >
        <div className="menu">
          <button
            type="button"
            data-close
            onClick={(event) => {
              event.currentTarget.closest('.message-actions')?.querySelector('button')?.focus();
              setFullMailOpen(true);
            }}
          >
            Show full mail
          </button>
          {!data?.account.demo && (
            <a
              href={gmailThreadUrl(message.threadId, data?.account.email)}
              target="_blank"
              rel="noreferrer"
              data-close
            >
              <img src="/icons/gmail.svg" width="16" height="12" alt="" />
              Open in Gmail
            </a>
          )}
        </div>
      </Popover>
      {fullMailOpen && <FullMailDialog message={message} onClose={() => setFullMailOpen(false)} />}
    </article>
  );
}
