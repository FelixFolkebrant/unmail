import { MailPlus, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { conversationCorrespondence } from '../../../shared/conversationCorrespondence';
import type { Bootstrap, ContactDirectory } from '../../../shared/types';
import { SenderAvatar } from '../../components/SenderAvatar';
import { ButtonLink, Empty } from '../../components/ui';
import { api } from '../../lib/api';
import { useStore } from '../../lib/store';
import { ContactDialog } from './ContactDialog';
import { conversationContacts } from './contactDirectory';

const emptyDirectory: ContactDirectory = { saved: [], photos: {} };
const searchText = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

export default function Contacts({
  data,
  openConversation,
}: {
  data: Bootstrap;
  openConversation: (caseId: string) => void;
}) {
  const { senderPhotos } = useStore();
  const [query, setQuery] = useState('');
  const [selectedEmail, setSelectedEmail] = useState<string>();
  const [directory, setDirectory] = useState(emptyDirectory);
  const [detailsError, setDetailsError] = useState('');
  const { id, email: mailbox, demo, senderPhotoSources } = data.account;
  const canLoadDetails = !demo && Boolean(senderPhotoSources?.length);
  const correspondence = useMemo(() => [...conversationCorrespondence(data)], [data]);
  const addresses = useMemo(() => {
    const emails = new Set(correspondence.flatMap(({ people }) => people.map(({ email }) => email)));
    return [...emails].sort().join('\n');
  }, [correspondence]);

  useEffect(() => {
    if (!canLoadDetails || !addresses) return;
    let active = true;
    void api<ContactDirectory>(`/accounts/${encodeURIComponent(id)}/contact-directory`).then(
      (result) => {
        if (!active) return;
        setDirectory(result);
        setDetailsError('');
      },
      (error: Error) => {
        if (active) setDetailsError(error.message);
      },
    );
    return () => {
      active = false;
    };
  }, [canLoadDetails, id, addresses]);

  const currentDirectory = canLoadDetails ? directory : emptyDirectory;
  const contacts = useMemo(
    () => conversationContacts(correspondence, mailbox, currentDirectory.saved, data.contactNames),
    [correspondence, mailbox, currentDirectory, data.contactNames],
  );
  const terms = searchText(query.trim()).split(/\s+/).filter(Boolean);
  const matching = terms.length
    ? contacts.filter((contact) => {
        const fields = [contact.name, ...contact.names, ...contact.emails].map(searchText);
        return terms.every((term) => fields.some((field) => field.includes(term)));
      })
    : contacts;
  const selected = contacts.find(({ emails }) => selectedEmail && emails.includes(selectedEmail));
  const photoFor = (emails: string[]) =>
    emails.map((email) => currentDirectory.photos[email] ?? senderPhotos[email]).find(Boolean);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-3 pt-3 pb-2">
        <label className="relative block">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            aria-label="Search contacts"
            placeholder="Search contacts…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="contact-search w-full"
          />
        </label>
        {canLoadDetails && detailsError && (
          <p role="status" className="mt-2 text-caption text-muted">
            Couldn’t load Google Contacts. {detailsError}
          </p>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        {matching.length ? (
          <ul aria-label="Contacts" className="px-3 pb-3">
            {matching.map((contact) => {
              const params = new URLSearchParams({ view: 'cm', fs: '1', to: contact.email });
              if (!demo) params.set('authuser', mailbox);
              return (
                <li key={contact.email} className="flex min-h-13 items-stretch border-b border-line">
                  <button
                    type="button"
                    onClick={() => setSelectedEmail(contact.email)}
                    aria-label={`View contact for ${contact.name}`}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-control px-2 py-2 text-left hover:bg-soft focus-visible:-outline-offset-2"
                  >
                    <SenderAvatar
                      name={contact.name}
                      email={contact.email}
                      photoUrl={photoFor(contact.emails)}
                    />
                    <span className="grid min-w-0">
                      <span className="truncate font-semibold" title={contact.name}>
                        {contact.name}
                      </span>
                      {contact.name !== contact.email && (
                        <span className="truncate text-control text-muted" title={contact.email}>
                          {contact.email}
                        </span>
                      )}
                    </span>
                  </button>
                  <ButtonLink
                    variant="ghost"
                    href={`https://mail.google.com/mail/u/?${params}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Write new mail to ${contact.name}`}
                    title="Write new mail"
                    className="w-10 shrink-0 justify-center p-0 text-muted hover:text-ink focus-visible:-outline-offset-2"
                  >
                    <MailPlus size={17} aria-hidden="true" />
                  </ButtonLink>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title={query.trim() ? 'No matching contacts' : 'No contacts yet'} />
        )}
      </div>
      {selected && (
        <ContactDialog
          contact={selected}
          accountId={id}
          photoUrl={photoFor(selected.emails)}
          onClose={() => setSelectedEmail(undefined)}
          openConversation={openConversation}
        />
      )}
    </div>
  );
}
