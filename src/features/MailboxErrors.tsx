import { useEffect, useState } from 'react';
import type { MailboxError } from '../../shared/types';
import { Button, Empty } from '../components/ui';
import { api } from '../lib/api';
import { useStore } from '../lib/store';

const dateTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'Europe/Stockholm',
});

function LogTime({ value }: { value: string }) {
  return <time dateTime={value}>{dateTime.format(new Date(value))}</time>;
}

export function MailboxErrors({ accountId, email }: { accountId: string; email: string }) {
  const { data } = useStore();
  const { id, attempts } = data?.mailboxError ?? {};
  const [entries, setEntries] = useState<MailboxError[]>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: New failures, repeated attempts, and Retry refresh the log.
  useEffect(() => {
    let cancelled = false;
    setError(false);
    void api<MailboxError[]>(`/accounts/${encodeURIComponent(accountId)}/errors`)
      .then((next) => {
        if (!cancelled) setEntries(next);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, attempts, id, retry]);

  return (
    <>
      <h2>Error log</h2>
      <p className="text-caption text-muted">{email}</p>
      {error ? (
        <Empty title="Couldn’t load the mailbox error log.">
          <Button onClick={() => setRetry((value) => value + 1)}>Retry</Button>
        </Empty>
      ) : entries === undefined ? (
        <p role="status" className="text-caption text-muted">
          Loading error log…
        </p>
      ) : entries.length === 0 ? (
        <Empty title="No mailbox errors recorded." />
      ) : (
        <div className="mailbox-error-list">
          {entries.map((entry, index) => (
            <details className="mailbox-error-entry" key={entry.id} open={index === 0}>
              <summary>
                <strong>{entry.summary}</strong>
                <span className="text-caption text-muted">
                  {entry.lastSeenAt ? <LogTime value={entry.lastSeenAt} /> : 'Time unavailable'}
                  {entry.attempts > 1 && ` · ${entry.attempts} failed attempts`}
                </span>
              </summary>
              <dl>
                <dt>Operation</dt>
                <dd>{entry.operation}</dd>
                {entry.attempts > 1 && entry.firstSeenAt && (
                  <>
                    <dt>First failure</dt>
                    <dd>
                      <LogTime value={entry.firstSeenAt} />
                    </dd>
                  </>
                )}
                {entry.reference && (
                  <>
                    <dt>Reference</dt>
                    <dd>
                      <code>{entry.reference}</code>
                    </dd>
                  </>
                )}
                {entry.request && (
                  <>
                    <dt>Request</dt>
                    <dd>
                      <code>{entry.request}</code>
                    </dd>
                  </>
                )}
                {entry.status !== undefined && (
                  <>
                    <dt>HTTP status</dt>
                    <dd>
                      <code>{entry.status}</code>
                    </dd>
                  </>
                )}
                <dt>Original error</dt>
                <dd className="mailbox-error-detail">{entry.detail}</dd>
              </dl>
            </details>
          ))}
        </div>
      )}
    </>
  );
}
