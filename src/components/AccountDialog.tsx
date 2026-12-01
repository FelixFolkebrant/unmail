import { clsx } from 'clsx';
import { Check, LogOut, Plus } from 'lucide-react';
import { useState } from 'react';
import { initials } from '../lib/format';
import { ignoreError, useStore } from '../lib/store';
import { ButtonLink, IconButton, Modal } from './ui';

export function AccountDialog({ onClose }: { onClose: () => void }) {
  const { data, selectAccount, mutate, notify } = useStore();
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const account = data.account;
  const disconnect = async (id: string) => {
    setBusy(true);
    try {
      await mutate(`/accounts/${encodeURIComponent(id)}`, undefined, 'DELETE');
      selectAccount('demo');
      notify('Gmail account disconnected');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Accounts" onClose={onClose} className="accounts-modal">
      <div className="account-list">
        {data.accounts.map((a) => (
          <div className={clsx('account-option', { selected: a.id === account.id })} key={a.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => selectAccount(a.id)}
              aria-pressed={a.id === account.id}
            >
              <span className="account-avatar">{initials(a.name)}</span>
              <div>
                <strong>
                  {a.name}
                  {a.demo && <span className="demo-badge">Demo</span>}
                </strong>
                <p>{a.email}</p>
              </div>
              {a.id === account.id && <Check size={17} />}
            </button>
            {!a.demo && (
              <IconButton
                label={`Disconnect ${a.email}`}
                disabled={busy}
                onClick={() => void disconnect(a.id).catch(ignoreError)}
              >
                <LogOut size={17} />
              </IconButton>
            )}
          </div>
        ))}
      </div>
      <ButtonLink className="add-account" href="/api/auth/google">
        <Plus size={16} />
        Add Gmail account
      </ButtonLink>
      {!data.config.google && (
        <p className="configuration-note">
          Add Google OAuth credentials to <code>.env</code>, then restart the server to connect.
        </p>
      )}
    </Modal>
  );
}
