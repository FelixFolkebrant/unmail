import { Building2, ChevronRight, Folder, Globe, Mail, Paperclip, Pencil, Phone } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { type Case, isClosed } from '../../../shared/types';
import { SenderAvatar } from '../../components/SenderAvatar';
import { Button, ButtonLink, Modal } from '../../components/ui';
import { api } from '../../lib/api';
import { useStore } from '../../lib/store';
import type { Contact } from './contactDirectory';

const date = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeZone: 'Europe/Stockholm',
});

function ContactSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h3 className="text-control font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function ContactField({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <dt className="mt-0.5 shrink-0 text-muted">
        {icon}
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function Website({ value }: { value: string }) {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  return url && ['https:', 'http:'].includes(url.protocol) ? (
    <a className="text-accent hover:underline" href={url.href} target="_blank" rel="noopener noreferrer">
      {value}
    </a>
  ) : (
    value
  );
}

export function ContactDialog({
  contact,
  accountId,
  photoUrl,
  onClose,
  openConversation,
}: {
  contact: Contact;
  accountId: string;
  photoUrl?: string;
  onClose: () => void;
  openConversation: (caseId: string) => void;
}) {
  const { projectsForCase, refresh } = useStore();
  const [nameDraft, setNameDraft] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [renameError, setRenameError] = useState('');
  const open = contact.conversations.filter((item) => !isClosed(item));
  const past = contact.conversations.filter(isClosed);
  const projects = new Set(contact.conversations.flatMap(({ id }) => projectsForCase.get(id) ?? []));
  const attachments = contact.messages.flatMap((message) =>
    message.attachments.map((file) => ({ message, file })),
  );
  const [latest] = contact.messages;
  const first = contact.messages.at(-1);
  const { phones = [], websites = [] } = contact.saved ?? {};
  const organizations = new Set(
    contact.saved?.organizations.map(({ company, title }) => [title, company].filter(Boolean).join(' · ')),
  );

  const saveName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = nameDraft?.trim();
    if (!name || saving) return;
    setSaving(true);
    setRenameError('');
    try {
      await api(
        `/accounts/${encodeURIComponent(accountId)}/contact-name`,
        { emails: contact.emails, name },
        'PATCH',
      );
      await refresh();
      setNameDraft(undefined);
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : 'Couldn’t save contact name.');
    } finally {
      setSaving(false);
    }
  };

  const conversationList = (items: Case[], showStatus: boolean) => (
    <ul className="divide-y divide-line rounded-control border border-line">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className="flex min-h-10 w-full items-center gap-2 rounded-control px-3 py-2 text-left text-control hover:bg-soft focus-visible:-outline-offset-2"
            onClick={() => openConversation(item.id)}
          >
            <span className="min-w-0 flex-1 font-medium">{item.title}</span>
            {showStatus && (
              <span className="shrink-0 rounded-full bg-conversation-soft px-2 py-0.5 text-caption text-ink">
                {item.status === 'waiting' ? 'Waiting for reply' : 'To reply'}
              </span>
            )}
            <ChevronRight size={15} className="shrink-0 text-muted" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <Modal
      title={
        <span className="flex items-center gap-row">
          <SenderAvatar
            name={contact.name}
            email={contact.email}
            photoUrl={photoUrl}
            className="size-[48px] text-[16px]"
          />
          <span className="min-w-0 wrap-anywhere">{contact.name}</span>
        </span>
      }
      onClose={onClose}
      className="contact-dialog"
    >
      <div className="grid gap-5 px-5 py-4 wrap-anywhere">
        <div className="grid gap-3">
          <div className="flex items-start justify-between gap-3">
            <dl className="grid min-w-0 gap-2 text-control">
              <ContactField label="Email" icon={<Mail size={15} aria-hidden="true" />}>
                <ul aria-label="Email addresses" className="grid gap-0.5">
                  {contact.emails.map((email) => (
                    <li key={email}>{email}</li>
                  ))}
                </ul>
              </ContactField>
              {organizations.size > 0 && (
                <ContactField label="Work" icon={<Building2 size={15} aria-hidden="true" />}>
                  {[...organizations].map((organization) => (
                    <div key={organization}>{organization}</div>
                  ))}
                </ContactField>
              )}
              {phones.length > 0 && (
                <ContactField label="Phone" icon={<Phone size={15} aria-hidden="true" />}>
                  {phones.map((phone) => (
                    <div key={phone}>{phone}</div>
                  ))}
                </ContactField>
              )}
              {websites.length > 0 && (
                <ContactField label="Website" icon={<Globe size={15} aria-hidden="true" />}>
                  {websites.map((website) => (
                    <div key={website}>
                      <Website value={website} />
                    </div>
                  ))}
                </ContactField>
              )}
            </dl>
            {nameDraft === undefined && (
              <Button variant="ghost" className="shrink-0" onClick={() => setNameDraft(contact.name)}>
                <Pencil size={14} aria-hidden="true" /> Rename
              </Button>
            )}
          </div>
          {nameDraft !== undefined && (
            <form className="grid gap-2 rounded-control border border-line bg-subtle p-3" onSubmit={saveName}>
              <label>
                Contact name
                <input
                  autoFocus
                  required
                  maxLength={100}
                  value={nameDraft}
                  onChange={(event) => setNameDraft(event.target.value)}
                />
              </label>
              {renameError && (
                <p role="alert" className="text-control text-danger">
                  {renameError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  disabled={saving}
                  onClick={() => {
                    setNameDraft(undefined);
                    setRenameError('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  busy={saving}
                  disabled={!nameDraft.trim() || nameDraft.trim() === contact.name}
                >
                  Save name
                </Button>
              </div>
            </form>
          )}
        </div>
        {latest && first && (
          <ContactSection title="Email history">
            <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] rounded-control bg-subtle text-control">
              <div className="grid content-start gap-0.5 px-3 py-2.5">
                <dt className="text-caption text-muted">Last exchanged email</dt>
                <dd className="font-medium">{latest.subject || '(No subject)'}</dd>
                <dd className="text-caption text-muted">
                  {latest.outgoing ? 'Sent by you' : `From ${contact.name}`} ·{' '}
                  <time dateTime={latest.receivedAt}>{date.format(new Date(latest.receivedAt))}</time>
                </dd>
              </div>
              <div className="grid content-start gap-0.5 border-l border-line px-3 py-2.5">
                <dt className="text-caption text-muted">First seen</dt>
                <dd>
                  <time dateTime={first.receivedAt}>{date.format(new Date(first.receivedAt))}</time>
                </dd>
              </div>
            </dl>
          </ContactSection>
        )}
        {open.length > 0 && (
          <ContactSection title="Open conversations">{conversationList(open, true)}</ContactSection>
        )}
        {past.length > 0 && (
          <ContactSection title="Past conversations">{conversationList(past, false)}</ContactSection>
        )}
        {projects.size > 0 && (
          <ContactSection title="Shared projects">
            <ul className="grid gap-1">
              {[...projects].map((project) => (
                <li key={project.id}>
                  <ButtonLink
                    variant="ghost"
                    href={`#projects/${encodeURIComponent(project.id)}/overview`}
                    className="w-full bg-subtle whitespace-normal"
                  >
                    <Folder size={15} className="shrink-0 text-muted" aria-hidden="true" /> {project.name}
                  </ButtonLink>
                </li>
              ))}
            </ul>
          </ContactSection>
        )}
        {attachments.length > 0 && (
          <ContactSection title="Shared files">
            <ul className="grid gap-1">
              {attachments.map(({ message, file }) => (
                <li key={`${message.id}/${file.id}`}>
                  <ButtonLink
                    variant="ghost"
                    href={`/api/accounts/${encodeURIComponent(message.accountId)}/messages/${encodeURIComponent(message.id)}/attachments/${encodeURIComponent(file.id)}`}
                    download={file.name}
                    className="w-full bg-subtle whitespace-normal"
                  >
                    <Paperclip size={15} className="shrink-0 text-muted" aria-hidden="true" /> {file.name}
                  </ButtonLink>
                </li>
              ))}
            </ul>
          </ContactSection>
        )}
      </div>
    </Modal>
  );
}
