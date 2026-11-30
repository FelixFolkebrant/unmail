import { Mail, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Empty, Tabs, ViewHeader } from '../components/ui';
import { fullTime } from '../lib/format';
import { ignoreError, useStore } from '../lib/store';

type MailboxAction = 'sync' | 'backfill' | 'reset';

export function Settings() {
  const { data, selectedId, navigate, mutate, notify } = useStore();
  const [count, setCount] = useState(25);
  const [busy, setBusy] = useState<MailboxAction>();
  if (!data) return null;
  const { account, config } = data;
  const tab = config.development && selectedId === 'dev' ? 'dev' : 'mailbox';
  const tabs = [{ id: 'mailbox', label: 'Mailbox' }];
  if (config.development) tabs.push({ id: 'dev', label: 'DEV' });

  const run = async (action: MailboxAction) => {
    setBusy(action);
    try {
      const path = `/accounts/${encodeURIComponent(account.id)}/${action}`;
      if (action === 'reset') {
        await mutate(path, {});
        notify('Local mail and classifications cleared.');
      } else {
        const { imported } = await mutate<{ imported: number }>(path, action === 'backfill' ? { count } : {});
        notify(action === 'sync' ? `Synced · ${imported} new messages` : `${imported} messages imported`);
      }
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <main className="workspace">
      <ViewHeader title="Settings">
        <Tabs
          tabs={tabs}
          value={tab}
          onChange={(value) => navigate('settings', value === 'dev' ? value : '')}
        />
      </ViewHeader>
      <div className="panel settings-panel" role="tabpanel" aria-label={tab === 'dev' ? 'DEV' : 'Mailbox'}>
        {tab === 'dev' ? (
          <>
            <h2>Local mailbox</h2>
            <p className="configuration-note">
              Clear cached mail, classifications, notes, document links, drafts, and merge history for{' '}
              {account.email}.{!account.demo && ' Automatic sync pauses until you import messages again.'}
            </p>
            <Button
              className="reset-mailbox"
              busy={busy === 'reset'}
              disabled={Boolean(busy)}
              onClick={() => void run('reset').catch(ignoreError)}
            >
              <Trash2 size={15} />
              Reset local mailbox
            </Button>
          </>
        ) : account.demo ? (
          <Empty title="Select a Gmail account to sync or import messages." />
        ) : (
          <>
            <div className="row-between settings-mailbox-header">
              <div>
                <h2>{account.email}</h2>
                {account.lastSync && <p className="small muted">Last synced {fullTime(account.lastSync)}</p>}
              </div>
              <Button
                busy={busy === 'sync'}
                disabled={Boolean(busy)}
                onClick={() => void run('sync').catch(ignoreError)}
              >
                <RefreshCw size={14} />
                Sync now
              </Button>
            </div>
            {account.syncError && <p className="form-error">{account.syncError}</p>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run('backfill').catch(ignoreError);
              }}
            >
              <label htmlFor="backfill-count">Backfill recent unclassified mail</label>
              <div className="backfill-controls">
                <input
                  id="backfill-count"
                  type="number"
                  min="1"
                  max="500"
                  value={count || ''}
                  onChange={(e) => setCount(Number(e.target.value))}
                  required
                />
                <Button
                  type="submit"
                  variant="primary"
                  busy={busy === 'backfill'}
                  disabled={Boolean(busy) || count < 1 || count > 500}
                >
                  <Mail size={15} />
                  Import messages
                </Button>
              </div>
            </form>
            {!config.openrouter && (
              <p className="configuration-note">
                Add <code>OPENROUTER_API_KEY</code> and restart the server to sync and import messages.
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
