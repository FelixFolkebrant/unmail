import { ChevronLeft, ChevronRight, MailOpen } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { MailImportCandidate, MailImportListing, MailImportPreview } from '../../shared/types';
import { api } from '../lib/api';
import { fullTime } from '../lib/format';
import { FullMailDialog } from './CaseActions';
import { SenderAvatar } from './SenderAvatar';
import { Button, IconButton, Modal } from './ui';

const selectionLimit = 500;

export function MailImportDialog({
  accountPath,
  onClose,
  onImport,
}: {
  accountPath: string;
  onClose: () => void;
  onImport: (messageIds: string[]) => Promise<void>;
}) {
  const [pages, setPages] = useState<MailImportListing[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [selected, setSelected] = useState<ReadonlyMap<string, MailImportCandidate>>(() => new Map());
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [preview, setPreview] = useState<MailImportCandidate>();
  const [loadError, setLoadError] = useState('');
  const [startError, setStartError] = useState('');
  const listing = pages[pageIndex];
  const messages = listing?.messages ?? [];
  const selectedOnPage = messages.filter(({ id }) => selected.has(id)).length;
  const pageSelected = messages.length > 0 && selectedOnPage === messages.length;
  const pageExceedsLimit = selected.size + messages.length - selectedOnPage > selectionLimit;

  const load = useCallback(
    async (index: number, pageToken?: string, isCurrent: () => boolean = () => true) => {
      setLoading(true);
      setLoadError('');
      try {
        const query = pageToken ? `?${new URLSearchParams({ pageToken })}` : '';
        const next = await api<MailImportListing>(`${accountPath}/import-candidates${query}`);
        if (isCurrent()) {
          const messages = next.messages.toSorted((a, b) => b.receivedAt.localeCompare(a.receivedAt));
          setPages((previous) => [...previous.slice(0, index), { ...next, messages }]);
          setPageIndex(index);
        }
      } catch (error) {
        if (isCurrent())
          setLoadError(error instanceof Error ? error.message : 'Could not load Gmail messages.');
      } finally {
        if (isCurrent()) setLoading(false);
      }
    },
    [accountPath],
  );
  useEffect(() => {
    let active = true;
    void load(0, undefined, () => active);
    return () => {
      active = false;
    };
  }, [load]);

  const goToPage = (index: number) => {
    if (pages[index]) {
      setLoadError('');
      setPageIndex(index);
    } else if (index === pageIndex + 1 && listing?.nextPageToken) {
      void load(index, listing.nextPageToken);
    }
  };
  const selectMessages = (messages: MailImportCandidate[], checked: boolean) => {
    setSelected((previous) => {
      const next = new Map(previous);
      for (const message of messages) {
        if (!checked) next.delete(message.id);
        else if (next.size < selectionLimit) next.set(message.id, message);
      }
      return next;
    });
  };
  const start = async () => {
    const messageIds = [...selected.values()]
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      .map(({ id }) => id);
    if (!messageIds.length) return;
    setStarting(true);
    setStartError('');
    try {
      await onImport(messageIds);
    } catch (error) {
      setStartError(error instanceof Error ? error.message : 'Could not start the import.');
      setStarting(false);
    }
  };

  return (
    <>
      <Modal title="Choose emails to import" onClose={onClose} className="mail-import-dialog">
        {listing && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              disabled={loading || starting || !messages.length || pageExceedsLimit}
              onClick={() => selectMessages(messages, !pageSelected)}
            >
              {pageSelected ? 'Deselect page' : 'Select all on page'}
            </Button>
            <nav aria-label="Email pages" className="flex items-center gap-1">
              <IconButton
                label="Previous page"
                disabled={loading || starting || pageIndex === 0}
                onClick={() => goToPage(pageIndex - 1)}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </IconButton>
              <span className="px-1 text-control text-muted tabular-nums" role="status">
                Page {pageIndex + 1}
              </span>
              <IconButton
                label="Next page"
                disabled={loading || starting || !listing.nextPageToken}
                onClick={() => goToPage(pageIndex + 1)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </IconButton>
            </nav>
          </div>
        )}
        {messages.length > 0 && (
          <div key={pageIndex} className="max-h-[50dvh] overflow-auto rounded-control border border-line">
            <table className="mail-import-table w-full table-fixed border-collapse text-left text-control">
              <thead className="sticky top-0 z-10 bg-subtle text-muted">
                <tr>
                  <th scope="col" className="w-[36px]">
                    <span className="sr-only">Select</span>
                  </th>
                  <th scope="col" className="w-[28%]">
                    Sender
                  </th>
                  <th scope="col">Subject</th>
                  <th scope="col" className="w-[96px] mobile:w-[64px]">
                    Received
                  </th>
                  <th scope="col" className="w-[124px] mobile:w-[38px]">
                    <span className="sr-only">Preview</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {messages.map((message) => {
                  const checked = selected.has(message.id);
                  const sender = message.from || 'Unknown sender';
                  const subject = message.subject || '(No subject)';
                  const disabled = loading || starting || (!checked && selected.size === selectionLimit);
                  return (
                    <tr
                      key={message.id}
                      className={checked ? 'cursor-pointer bg-accent-soft' : 'cursor-pointer hover:bg-subtle'}
                      onClick={() => {
                        if (!disabled) selectMessages([message], !checked);
                      }}
                    >
                      <td>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => selectMessages([message], event.target.checked)}
                          aria-label={`Select ${subject} from ${sender}`}
                          className="m-0 size-[16px] p-0 align-middle accent-accent"
                        />
                      </td>
                      <td>
                        <div className="flex items-center gap-2 mobile:gap-1">
                          <SenderAvatar
                            name={sender}
                            email={message.fromEmail}
                            photoUrl={message.photoUrl}
                            className="size-[24px] mobile:size-[20px]"
                          />
                          <div className="min-w-0">
                            <span className="block truncate font-medium" title={sender}>
                              {sender}
                            </span>
                            {message.fromEmail && message.fromEmail !== sender && (
                              <span
                                className="block truncate text-caption text-muted"
                                title={message.fromEmail}
                              >
                                {message.fromEmail}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="line-clamp-2 wrap-anywhere" title={subject}>
                          {subject}
                        </span>
                      </td>
                      <td className="text-muted">
                        <time dateTime={message.receivedAt}>{fullTime(message.receivedAt)}</time>
                      </td>
                      <td>
                        <Button
                          variant="ghost"
                          aria-label="Open full mail"
                          aria-haspopup="dialog"
                          title="Open full mail"
                          className="w-full justify-center px-0 whitespace-nowrap"
                          disabled={loading || starting}
                          onClick={(event) => {
                            event.stopPropagation();
                            setPreview(message);
                          }}
                        >
                          <MailOpen size={15} aria-hidden="true" className="shrink-0" />
                          <span className="mobile:hidden">Open full mail</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {loading && (
          <p role="status" className="text-muted">
            Loading Gmail messages…
          </p>
        )}
        {loadError && (
          <p role="alert" className="text-danger wrap-anywhere">
            {loadError}
          </p>
        )}
        {listing && !messages.length && !loading && !loadError && (
          <p className="text-muted">No unclassified emails found.</p>
        )}
        {loadError && (
          <Button
            variant="ghost"
            className="mt-2"
            disabled={loading || starting}
            onClick={() => (listing ? goToPage(pageIndex + 1) : void load(0))}
          >
            Retry
          </Button>
        )}
        {startError && (
          <p role="alert" className="text-danger wrap-anywhere">
            {startError}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-row border-t border-line pt-4">
          <div className="text-control text-muted">
            <p role="status">{selected.size} selected</p>
            {pageExceedsLimit && <p className="text-caption">Up to {selectionLimit} emails per import.</p>}
          </div>
          <Button
            variant="primary"
            busy={starting}
            disabled={loading || !selected.size}
            onClick={() => void start()}
          >
            Import selected
          </Button>
        </div>
      </Modal>
      {preview && (
        <ImportPreview
          path={`${accountPath}/import-candidates/${encodeURIComponent(preview.id)}`}
          photoUrl={preview.photoUrl}
          onClose={() => setPreview(undefined)}
        />
      )}
    </>
  );
}

function ImportPreview({
  path,
  photoUrl,
  onClose,
}: {
  path: string;
  photoUrl?: string;
  onClose: () => void;
}) {
  const [result, setResult] = useState<MailImportPreview>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry fetches the same message again.
  useEffect(() => {
    let active = true;
    setError('');
    void api<MailImportPreview>(path)
      .then((preview) => {
        if (active) setResult(preview);
      })
      .catch((failure) => {
        if (active) setError(failure instanceof Error ? failure.message : 'Could not load the email.');
      });
    return () => {
      active = false;
    };
  }, [path, attempt]);
  return (
    <FullMailDialog
      message={result?.message}
      originalHtml={result?.html}
      photoUrl={photoUrl}
      attachmentPath={`${path}/attachments`}
      onClose={onClose}
    >
      {error ? (
        <>
          <p role="alert" className="text-danger wrap-anywhere">
            {error}
          </p>
          <Button onClick={() => setAttempt((value) => value + 1)}>Retry</Button>
        </>
      ) : (
        <p role="status" className="text-muted">
          Loading email…
        </p>
      )}
    </FullMailDialog>
  );
}
