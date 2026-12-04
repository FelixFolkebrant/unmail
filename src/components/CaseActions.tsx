import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  FlaskConical,
  Folder,
  FolderInput,
  Link2,
  Mail as MailIcon,
  MoreHorizontal,
  RotateCcw,
} from 'lucide-react';
import { Fragment, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { type Case, type Category, categoryLabels, isClosed, type Mail } from '../../shared/types';
import { api } from '../lib/api';
import { fullTime, shortDate } from '../lib/format';
import { ignoreError, useStore } from '../lib/store';
import { ClassificationPreviewDialog } from './ClassificationPreviewDialog';
import { MailBody } from './MailBody';
import { ProjectMembershipDialog, ProjectTags } from './ProjectTags';
import { SenderAvatar } from './SenderAvatar';
import { Button, ButtonLink, IconButton, Modal } from './ui';

export function gmailThreadUrl(thread: string, email = '') {
  return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(email)}#all/${thread}`;
}

export function OriginalEmails({ item, onClose }: { item: Case; onClose: () => void }) {
  const { data } = useStore();
  const [previewId, setPreviewId] = useState<string>();
  const [projectsOpen, setProjectsOpen] = useState(false);
  const threads = new Set(data?.associations.filter((a) => a.caseId === item.id).map((a) => a.threadId));
  const messages = data?.messages.filter((m) => threads.has(m.threadId)) || [];
  return (
    <>
      <Modal title="Original emails" onClose={onClose} className="email-modal">
        <div className="flex flex-wrap items-center gap-row">
          <ProjectTags caseId={item.id} />
          <Button variant="ghost" onClick={() => setProjectsOpen(true)}>
            <Folder size={15} /> Manage projects
          </Button>
        </div>
        {messages.map((m) => (
          <OriginalMail message={m} key={m.id} onTry={() => setPreviewId(m.id)} />
        ))}
      </Modal>
      {projectsOpen && <ProjectMembershipDialog caseId={item.id} onClose={() => setProjectsOpen(false)} />}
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
  originalHtml,
  attachmentPath,
  photoUrl,
  children,
  onClose,
  wide = false,
}: {
  message?: Mail;
  originalHtml?: string | null;
  attachmentPath?: string;
  photoUrl?: string;
  children?: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <Modal
      title="Full mail"
      onClose={onClose}
      className={wide ? 'email-modal wide-email-modal' : 'email-modal'}
    >
      {message ? (
        <OriginalMail
          message={message}
          originalHtml={originalHtml}
          attachmentPath={attachmentPath}
          photoUrl={photoUrl}
        />
      ) : (
        children
      )}
    </Modal>
  );
}

function OriginalMail({
  message,
  originalHtml,
  attachmentPath = `/accounts/${encodeURIComponent(message.accountId)}/messages/${encodeURIComponent(message.id)}/attachments`,
  photoUrl,
  onTry,
}: {
  message: Mail;
  originalHtml?: string | null;
  attachmentPath?: string;
  photoUrl?: string;
  onTry?: () => void;
}) {
  const { data } = useStore();
  return (
    <article className="original-mail">
      <div className="flex items-center justify-between gap-row">
        <div className="original-sender">
          <SenderAvatar name={message.from} email={message.fromEmail} photoUrl={photoUrl} />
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
      <MailBody message={message} originalHtml={originalHtml} />
      {message.attachments.map((file) => (
        <a
          className="file-link"
          key={file.id}
          href={`/api${attachmentPath}/${encodeURIComponent(file.id)}`}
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
const moveDestinations = ['conversations', 'tasks', 'tracking', 'updates', 'unimportant'] as const;

function MoveCaseMenu({
  category,
  inline,
  onMove,
}: {
  category: Category;
  inline: boolean;
  onMove: (destination: Category) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const destinationsId = useId();
  const triggerLabel = (
    <>
      <FolderInput size={16} aria-hidden="true" />
      Move to
      <ChevronRight className="case-menu-chevron" size={14} aria-hidden="true" />
    </>
  );
  const destinations = (
    <DropdownMenu.RadioGroup
      aria-label="Move to"
      className={inline ? 'case-menu-inline-destinations' : undefined}
      id={destinationsId}
      value={category}
    >
      {moveDestinations.map((destination) => (
        <Fragment key={destination}>
          {destination === 'unimportant' && <DropdownMenu.Separator className="case-menu-divider" />}
          <DropdownMenu.RadioItem
            className="case-menu-item"
            value={destination}
            textValue={categoryLabels[destination]}
            onSelect={() => {
              if (destination !== category) onMove(destination);
            }}
          >
            {destination === 'unimportant' ? (
              <span className="interface-icon icon-archive" aria-hidden="true" />
            ) : (
              <span
                className="interface-icon"
                style={{ maskImage: `url(/icons/pantheon/${destination}.svg)` }}
                aria-hidden="true"
              />
            )}
            <span className="case-menu-destination-label">
              {categoryLabels[destination]}
              {destination === 'unimportant' && <small>Remove from inbox</small>}
            </span>
            <DropdownMenu.ItemIndicator asChild>
              <Check className="case-menu-check" size={15} aria-hidden="true" />
            </DropdownMenu.ItemIndicator>
          </DropdownMenu.RadioItem>
        </Fragment>
      ))}
    </DropdownMenu.RadioGroup>
  );

  if (inline) {
    return (
      <>
        <DropdownMenu.Item
          className="case-menu-item"
          aria-expanded={expanded}
          aria-controls={expanded ? destinationsId : undefined}
          onSelect={(event) => {
            event.preventDefault();
            setExpanded(!expanded);
          }}
        >
          {triggerLabel}
        </DropdownMenu.Item>
        {expanded && destinations}
      </>
    );
  }
  return (
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger className="case-menu-item">{triggerLabel}</DropdownMenu.SubTrigger>
      <DropdownMenu.Portal>
        <DropdownMenu.SubContent
          className="case-menu-panel case-menu-destinations"
          sideOffset={11}
          collisionPadding={8}
          onFocusOutside={(event) => {
            // Radix can focus the parent surface while the pointer crosses the gap.
            if (event.target instanceof HTMLElement && event.target.matches('.case-menu-actions')) {
              event.preventDefault();
            }
          }}
        >
          {destinations}
        </DropdownMenu.SubContent>
      </DropdownMenu.Portal>
    </DropdownMenu.Sub>
  );
}

type CaseDialog = 'merge' | 'projects' | 'original' | 'preview';

export function CaseMenu({ item }: { item: Case }) {
  const { patch, mutate, data, notify } = useStore();
  const [inline, setInline] = useState(false);
  const [dialog, setDialog] = useState<CaseDialog>();
  const pendingDialog = useRef<CaseDialog>(undefined);
  const actionsButton = useRef<HTMLButtonElement>(null);
  const originalThread =
    item.category === 'updates' ? data?.associations.find((a) => a.caseId === item.id)?.threadId : undefined;
  const closeDialog = () => setDialog(undefined);

  return (
    <>
      <DropdownMenu.Root
        modal={false}
        onOpenChange={(open) => {
          if (open) setInline(window.matchMedia('(max-width: 680px), (pointer: coarse)').matches);
        }}
      >
        <DropdownMenu.Trigger asChild>
          <IconButton ref={actionsButton} label="Case actions">
            <MoreHorizontal size={23} aria-hidden="true" />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="case-menu-panel case-menu-actions"
            data-inline={inline}
            align="end"
            sideOffset={6}
            collisionPadding={8}
            onCloseAutoFocus={(event) => {
              if (!pendingDialog.current) return;
              event.preventDefault();
              actionsButton.current?.focus({ preventScroll: true });
              setDialog(pendingDialog.current);
              pendingDialog.current = undefined;
            }}
          >
            {originalThread && (
              <>
                {data?.account.demo ? (
                  <DropdownMenu.Item
                    className="case-menu-item"
                    onSelect={() => {
                      pendingDialog.current = 'original';
                    }}
                  >
                    <MailIcon size={16} aria-hidden="true" />
                    View original email
                  </DropdownMenu.Item>
                ) : (
                  <DropdownMenu.Item className="case-menu-item" asChild>
                    <a
                      href={gmailThreadUrl(originalThread, data?.account.email)}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="View original email in Gmail"
                    >
                      <img src="/icons/gmail.svg" width="16" height="12" alt="" />
                      View original email
                      <ArrowUpRight className="case-menu-chevron" size={14} aria-hidden="true" />
                    </a>
                  </DropdownMenu.Item>
                )}
                <DropdownMenu.Separator className="case-menu-divider" />
              </>
            )}
            <MoveCaseMenu
              category={item.category}
              inline={inline}
              onMove={(category) =>
                void patch(item, { category }, `Moved to ${categoryLabels[category]}`).catch(ignoreError)
              }
            />
            <DropdownMenu.Item
              className="case-menu-item"
              onSelect={() => {
                pendingDialog.current = 'projects';
              }}
            >
              <Folder size={16} aria-hidden="true" />
              Manage projects
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="case-menu-divider" />
            <DropdownMenu.Item
              className="case-menu-item"
              onSelect={() => {
                pendingDialog.current = 'merge';
              }}
            >
              <Link2 size={16} aria-hidden="true" />
              Merge with another case
            </DropdownMenu.Item>
            {!data?.account.demo && (
              <DropdownMenu.Item
                className="case-menu-item"
                onSelect={() =>
                  void mutate(`/cases/${item.id}/reclassify`, {})
                    .then(() => notify('Case reclassified'))
                    .catch(ignoreError)
                }
              >
                <RotateCcw size={16} aria-hidden="true" />
                Reclassify with AI
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Item
              className="case-menu-item"
              onSelect={() => {
                pendingDialog.current = 'preview';
              }}
            >
              <FlaskConical size={16} aria-hidden="true" />
              Try classification
            </DropdownMenu.Item>
            {isClosed(item) && (
              <DropdownMenu.Item
                className="case-menu-item"
                onSelect={() =>
                  void patch(
                    item,
                    { status: item.category === 'updates' ? 'unseen' : 'open' },
                    item.category === 'tasks' || item.category === 'tracking' ? undefined : 'Case reopened',
                  ).catch(ignoreError)
                }
              >
                <RotateCcw size={16} aria-hidden="true" />
                Reopen case
              </DropdownMenu.Item>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {dialog === 'merge' && <MergeDialog item={item} onClose={closeDialog} />}
      {dialog === 'projects' && <ProjectMembershipDialog caseId={item.id} onClose={closeDialog} />}
      {dialog === 'original' && <OriginalEmails item={item} onClose={closeDialog} />}
      {dialog === 'preview' && <ClassificationPreviewDialog caseId={item.id} onClose={closeDialog} />}
    </>
  );
}
