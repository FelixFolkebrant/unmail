import { Mail, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MailImportProgress } from '../../shared/types';
import { MailImportDialog } from '../components/MailImportDialog';
import { Button, Empty, Tabs, ViewHeader } from '../components/ui';
import { api } from '../lib/api';
import { fullTime } from '../lib/format';
import { ignoreError, useStore } from '../lib/store';
import { MailboxErrors } from './MailboxErrors';

type MailboxAction = 'sync' | 'reset';

export function Settings() {
  const { data, selectedId, navigate, mutate, notify, refresh } = useStore();
  const [busy, setBusy] = useState<MailboxAction>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [progress, setProgress] = useState<MailImportProgress | null>();
  const [progressError, setProgressError] = useState('');
  const liveAccountId = data?.account.demo === false ? data.account.id : undefined;
  const importing = progress?.status === 'running';
  const needsProgress = importing || progress === undefined;
  useEffect(() => {
    if (!liveAccountId || !needsProgress) return;
    let active = true;
    let timer: number | undefined;
    const check = async () => {
      try {
        const next = await api<MailImportProgress | null>(
          `/accounts/${encodeURIComponent(liveAccountId)}/import`,
        );
        if (!active) return;
        setProgress(next);
        setProgressError('');
        if (next?.status === 'running') timer = window.setTimeout(check, 1000);
        else if (next) void refresh();
      } catch (error) {
        if (!active) return;
        setProgressError(error instanceof Error ? error.message : 'Could not check import progress.');
        timer = window.setTimeout(check, 3000);
      }
    };
    void check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [liveAccountId, needsProgress, refresh]);
  if (!data) return null;
  const { account, config } = data;
  const accountPath = `/accounts/${encodeURIComponent(account.id)}`;
  const controlsDisabled = Boolean(busy || importing || (!account.demo && progress === undefined));
  const tabs = [
    { id: 'mailbox', label: 'Mailbox' },
    { id: 'errors', label: 'Errors' },
  ];
  if (config.development) tabs.push({ id: 'dev', label: 'DEV' });
  const tab = tabs.find(({ id }) => id === selectedId) ?? tabs[0];

  const run = async (action: MailboxAction) => {
    setBusy(action);
    try {
      const path = `${accountPath}/${action}`;
      if (action === 'reset') {
        await mutate(path, {});
        setProgress(null);
        notify('Local mail and classifications cleared.');
      } else {
        const { imported } = await mutate<{ imported: number }>(path, {});
        notify(`Synced · ${imported} new messages`);
      }
    } finally {
      setBusy(undefined);
    }
  };
  const startImport = async (messageIds: string[]) => {
    const next = await api<MailImportProgress>(`${accountPath}/import`, { messageIds });
    setProgress(next);
    setPickerOpen(false);
  };

  return (
    <main className="workspace">
      <ViewHeader title="Settings" />
      <div className="panel workspace-surface settings-surface">
        <div className="workspace-tabs">
          <Tabs
            tabs={tabs}
            value={tab.id}
            onChange={(value) => navigate('settings', value === 'mailbox' ? '' : value)}
          />
        </div>
        <div className="settings-panel" role="tabpanel" aria-label={tab.label}>
          {tab.id === 'errors' ? (
            <MailboxErrors accountId={account.id} email={account.email} />
          ) : tab.id === 'dev' ? (
            <>
              <h2>Local mailbox</h2>
              <p className="configuration-note">
                Clear cached mail, classifications, notes, document links, drafts, and merge history for{' '}
                {account.email}.{!account.demo && ' Automatic sync pauses until you import messages again.'}
              </p>
              <Button
                className="reset-mailbox"
                busy={busy === 'reset'}
                disabled={controlsDisabled}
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
              <div className="settings-mailbox-header flex items-center justify-between gap-row">
                <div>
                  <h2>{account.email}</h2>
                  {account.lastSync && (
                    <p className="mt-[5px] text-caption text-muted">
                      Last synced {fullTime(account.lastSync)}
                    </p>
                  )}
                </div>
                <Button
                  busy={busy === 'sync'}
                  disabled={controlsDisabled}
                  onClick={() => void run('sync').catch(ignoreError)}
                >
                  <RefreshCw size={14} />
                  Sync now
                </Button>
              </div>
              <section
                className="mt-6 grid gap-3 border-t border-line pt-5"
                aria-labelledby="mail-import-title"
              >
                <div className="flex flex-wrap items-center justify-between gap-row">
                  <div>
                    <h2 id="mail-import-title">Import mail</h2>
                    <p className="mt-1 text-control text-muted">Choose which Gmail messages to classify.</p>
                  </div>
                  <Button variant="primary" disabled={controlsDisabled} onClick={() => setPickerOpen(true)}>
                    <Mail size={15} />
                    Choose emails
                  </Button>
                </div>
                {progress && <ImportProgress progress={progress} />}
                {progressError && (
                  <p role="alert" className="text-danger">
                    {progressError}
                  </p>
                )}
              </section>
              {pickerOpen && (
                <MailImportDialog
                  accountPath={accountPath}
                  onClose={() => setPickerOpen(false)}
                  onImport={startImport}
                />
              )}
              {!config.openrouter && (
                <p className="configuration-note">
                  Add <code>OPENROUTER_API_KEY</code> and restart the server to sync and import messages.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function ImportProgress({ progress }: { progress: MailImportProgress }) {
  const { status, processed, total, imported } = progress;
  const title =
    status === 'failed'
      ? 'Import failed'
      : status === 'completed'
        ? 'Import complete'
        : processed === total
          ? 'Finishing import…'
          : 'Importing emails…';
  return (
    <div className="grid gap-2 rounded-control border border-line bg-subtle p-3 text-control">
      <div className="flex flex-wrap items-center justify-between gap-x-row gap-y-1">
        <strong className="font-medium" role="status">
          {title}
        </strong>
        <span className="text-muted tabular-nums">
          {status === 'completed'
            ? `${imported} ${imported === 1 ? 'email' : 'emails'} imported`
            : `${processed} of ${total} processed`}
        </span>
      </div>
      <progress
        aria-label="Mail import progress"
        className="mail-import-progress"
        data-status={status}
        value={processed}
        max={total}
      />
      {status === 'failed' && (
        <p className="text-danger" role="alert">
          {progress.error}
        </p>
      )}
    </div>
  );
}
