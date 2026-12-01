import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  FlaskConical,
  FolderInput,
  Link2,
  Mail as MailIcon,
  MoreHorizontal,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Case, categories, categoryLabels, isClosed, type Mail } from '../../shared/types';
import { api } from '../lib/api';
import { fullTime, shortDate } from '../lib/format';
import { ignoreError, useStore } from '../lib/store';
import { ClassificationPreviewDialog } from './ClassificationPreviewDialog';
import { MailBody } from './MailBody';
import { SenderAvatar } from './SenderAvatar';
import { Button, ButtonLink, IconButton, Modal, Popover } from './ui';

export function gmailThreadUrl(thread: string, email = '') {
  return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(email)}#all/${thread}`;
}

export function OriginalEmails({ item, onClose }: { item: Case; onClose: () => void }) {
  const { data } = useStore();
  const [previewId, setPreviewId] = useState<string>();
  const threads = new Set(data?.associations.filter((a) => a.caseId === item.id).map((a) => a.threadId));
  const messages = data?.messages.filter((m) => threads.has(m.threadId)) || [];
  return (
    <>
      <Modal title="Original emails" onClose={onClose} className="email-modal">
        {messages.map((m) => (
          <OriginalMail message={m} key={m.id} onTry={() => setPreviewId(m.id)} />
        ))}
      </Modal>
      {previewId && (
        <ClassificationPreviewDialog
          caseId={item.id}
          messageId={previewId}
          onClose={() => setPreviewId(undefined)}
        />
      )}
    </>
  );
}
export function FullMailDialog({
  message,
  onClose,
  wide = false,
}: {
  message: Mail;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <Modal
      title="Full mail"
      onClose={onClose}
      className={wide ? 'email-modal wide-email-modal' : 'email-modal'}
    >
      <OriginalMail message={message} />
    </Modal>
  );
}

function OriginalMail({ message, onTry }: { message: Mail; onTry?: () => void }) {
  const { data } = useStore();
  return (
    <article className="original-mail">
      <div className="flex items-center justify-between gap-row">
        <div className="original-sender">
          <SenderAvatar name={message.from} email={message.fromEmail} />
          <strong className="text-[14px] font-semibold">{message.from}</strong>
        </div>
        <span className="text-caption text-muted">{fullTime(message.receivedAt)}</span>
      </div>
      <p className="mt-[8px] mb-[20px] text-caption text-muted wrap-anywhere">
        {message.fromEmail} → {message.to}
      </p>
      <h3>{message.subject}</h3>
      {onTry && (
        <Button variant="ghost" onClick={onTry}>
          <FlaskConical size={15} />
          Try on this email
        </Button>
      )}
      <MailBody message={message} />
      {message.attachments.map((file) => (
        <a
          className="file-link"
          key={file.id}
          href={`/api/accounts/${encodeURIComponent(message.accountId)}/messages/${message.id}/attachments/${file.id}`}
          download
        >
          {file.name}
          <ArrowUpRight size={14} />
        </a>
      ))}
      {!data?.account.demo && (
        <ButtonLink
          variant="link"
          href={gmailThreadUrl(message.threadId, data?.account.email)}
          target="_blank"
          rel="noreferrer"
        >
          Open in Gmail
          <ArrowUpRight size={14} />
        </ButtonLink>
      )}
    </article>
  );
}
export function OriginalButton({
  item,
  label = 'View original email in Gmail',
  primary = false,
}: {
  item: Case;
  label?: string;
  primary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { data } = useStore();
  const thread = data?.associations.find((a) => a.caseId === item.id)?.threadId;
  return (
    <>
      {!data?.account.demo && thread ? (
        <ButtonLink
          variant={primary ? 'primary' : 'link'}
          href={gmailThreadUrl(thread, data?.account.email)}
          target="_blank"
          rel="noreferrer"
        >
          {label}
          <ArrowUpRight size={15} />
        </ButtonLink>
      ) : (
        <Button variant={primary ? 'primary' : 'link'} onClick={() => setOpen(true)}>
          {label.replace(' in Gmail', '')}
          <ArrowUpRight size={15} />
        </Button>
      )}
      {open && <OriginalEmails item={item} onClose={() => setOpen(false)} />}
    </>
  );
}
export function SnoozeDialog({ item, onClose }: { item: Case; onClose: () => void }) {
  const { patch } = useStore();
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const snooze = async (when: string) => {
    setBusy(true);
    try {
      await patch(item, { snoozedUntil: when }, `Snoozed until ${shortDate(when)}`);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  const future = (days: number) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    date.setHours(9, 0, 0, 0);
    return date.toISOString();
  };
  return (
    <Modal title="Snooze task" onClose={onClose}>
      <div className="snooze-options">
        <Button disabled={busy} onClick={() => void snooze(future(1)).catch(ignoreError)}>
          Tomorrow at 09:00
        </Button>
        <Button disabled={busy} onClick={() => void snooze(future(7)).catch(ignoreError)}>
          In one week
        </Button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (date) void snooze(new Date(date).toISOString()).catch(ignoreError);
        }}
      >
        <label>
          Until
          <input
            type="datetime-local"
            value={date}
            min={new Date(Date.now() + 60000).toISOString().slice(0, 16)}
            required
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <Button
          type="submit"
          variant="primary"
          busy={busy}
          disabled={!date || new Date(date).getTime() < Date.now()}
        >
          Snooze
        </Button>
      </form>
    </Modal>
  );
}
export function MergeDialog({ item, onClose }: { item: Case; onClose: () => void }) {
  const { data, mutate, notify } = useStore();
  const [sourceId, setSourceId] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [suggested, setSuggested] = useState<Case[]>([]);
  useEffect(() => {
    void api<Case[]>(`/cases/${item.id}/related`).then(setSuggested).catch(ignoreError);
  }, [item.id]);
  const others =
    data?.cases
      .filter((c) => c.id !== item.id && `${c.title} ${c.who}`.toLowerCase().includes(query.toLowerCase()))
      .sort(
        (a, b) => Number(suggested.some((s) => s.id === b.id)) - Number(suggested.some((s) => s.id === a.id)),
      ) || [];
  const merge = async () => {
    setBusy(true);
    try {
      const result = await mutate<{ id: string }>(`/cases/${item.id}/merge`, { sourceId });
      notify('Cases merged', false, () => {
        void mutate(`/merges/${result.id}/undo`, {}).catch(ignoreError);
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Merge cases" onClose={onClose}>
      <p className="text-muted">Merge into “{item.title}”. You can undo this later.</p>
      <input
        aria-label="Search cases to merge"
        placeholder="Search cases…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="merge-options">
        {others.map((c) => (
          <label className="merge-option" key={c.id}>
            <input
              type="radio"
              name="merge-source"
              checked={sourceId === c.id}
              onChange={() => setSourceId(c.id)}
            />
            <div>
              <strong>{c.title}</strong>
              <small>
                {c.who} · {categoryLabels[c.category]}
                {suggested.some((s) => s.id === c.id) ? ' · Related' : ''}
              </small>
            </div>
          </label>
        ))}
      </div>
      <Button
        variant="primary"
        busy={busy}
        disabled={!sourceId}
        onClick={() => void merge().catch(ignoreError)}
      >
        <Link2 size={16} />
        Merge cases
      </Button>
    </Modal>
  );
}
export function CaseMenu({ item }: { item: Case }) {
  const { patch, mutate, data, notify } = useStore();
  const [menuView, setMenuView] = useState<'actions' | 'move'>();
  const actionsButton = useRef<HTMLButtonElement>(null);
  const viewButton = useRef<HTMLButtonElement>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [originalOpen, setOriginalOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const originalThread =
    item.category === 'updates' ? data?.associations.find((a) => a.caseId === item.id)?.threadId : undefined;
  useLayoutEffect(() => {
    if (menuView) viewButton.current?.focus({ preventScroll: true });
  }, [menuView]);

  return (
    <>
      <Popover
        trigger={(toggle, open) => (
          <IconButton
            ref={actionsButton}
            label="Case actions"
            aria-expanded={open}
            onClick={() => {
              if (!open) setMenuView(undefined);
              toggle();
            }}
          >
            <MoreHorizontal size={23} />
          </IconButton>
        )}
      >
        {menuView === 'move' ? (
          <fieldset
            className="menu"
            aria-label="Move to"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setMenuView('actions');
              }
            }}
          >
            <button
              type="button"
              ref={viewButton}
              aria-label="Move to, back to case actions"
              onClick={() => setMenuView('actions')}
            >
              <ArrowLeft size={15} aria-hidden="true" />
              Move to
            </button>
            <div className="menu-divider" />
            {categories.map((category) => (
              <button
                type="button"
                data-close
                key={category}
                aria-pressed={item.category === category}
                onClick={() => {
                  actionsButton.current?.focus({ preventScroll: true });
                  void patch(item, { category }, `Moved to ${categoryLabels[category]}`).catch(ignoreError);
                }}
              >
                {category === 'unimportant' ? (
                  <span className="interface-icon icon-archive" aria-hidden="true" />
                ) : (
                  <span
                    className="interface-icon"
                    style={{ maskImage: `url(/icons/pantheon/${category}.svg)` }}
                    aria-hidden="true"
                  />
                )}
                {categoryLabels[category]}
                {item.category === category && <Check size={15} aria-hidden="true" />}
              </button>
            ))}
          </fieldset>
        ) : (
          <div className="menu">
            {originalThread && (
              <>
                {data?.account.demo ? (
                  <button
                    type="button"
                    data-close
                    onClick={(event) => {
                      event.currentTarget.closest('.popover-wrap')?.querySelector('button')?.focus();
                      setOriginalOpen(true);
                    }}
                  >
                    <MailIcon size={15} />
                    View original email
                  </button>
                ) : (
                  <a
                    href={gmailThreadUrl(originalThread, data?.account.email)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="View original email in Gmail"
                    data-close
                  >
                    <img src="/icons/gmail.svg" width="16" height="12" alt="" />
                    <span>View original email</span>
                  </a>
                )}
                <div className="menu-divider" />
              </>
            )}
            <button type="button" ref={viewButton} onClick={() => setMenuView('move')}>
              <FolderInput size={15} aria-hidden="true" />
              Move to
              <ChevronRight size={15} aria-hidden="true" />
            </button>
            <div className="menu-divider" />
            <button type="button" data-close onClick={() => setMergeOpen(true)}>
              <Link2 size={15} />
              Merge with another case
            </button>
            {!data?.account.demo && (
              <button
                type="button"
                data-close
                onClick={() =>
                  void mutate(`/cases/${item.id}/reclassify`, {})
                    .then(() => notify('Case reclassified'))
                    .catch(ignoreError)
                }
              >
                <RotateCcw size={15} />
                Reclassify with AI
              </button>
            )}
            <button
              type="button"
              data-close
              onClick={(event) => {
                event.currentTarget.closest('.popover-wrap')?.querySelector('button')?.focus();
                setPreviewOpen(true);
              }}
            >
              <FlaskConical size={15} />
              Try classification
            </button>
            {isClosed(item) && (
              <button
                type="button"
                data-close
                onClick={() =>
                  void patch(
                    item,
                    { status: item.category === 'updates' ? 'unseen' : 'open' },
                    item.category === 'tasks' || item.category === 'tracking' ? undefined : 'Case reopened',
                  ).catch(ignoreError)
                }
              >
                <RotateCcw size={15} />
                Reopen case
              </button>
            )}
          </div>
        )}
      </Popover>
      {mergeOpen && <MergeDialog item={item} onClose={() => setMergeOpen(false)} />}
      {originalOpen && <OriginalEmails item={item} onClose={() => setOriginalOpen(false)} />}
      {previewOpen && <ClassificationPreviewDialog caseId={item.id} onClose={() => setPreviewOpen(false)} />}
    </>
  );
}
