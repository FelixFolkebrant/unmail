import { ArrowUp, ChevronDown, FileText, MessagesSquare, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { type Case, isClosed, type Mail } from '../../../shared/types';
import { SenderAvatar } from '../../components/SenderAvatar';
import { Button, IconButton, Tabs } from '../../components/ui';
import { fullTime } from '../../lib/format';
import { ignoreError, useStore } from '../../lib/store';
import type { Participant } from './participants';

function ContextSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="context-section" open>
      <summary className="flex items-center justify-between gap-row">
        {title}
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="context-section-content">{children}</div>
    </details>
  );
}

export function ContextPanel({
  open,
  animate,
  item,
  messages,
  participants,
  onClose,
  onShowMessage,
  uploadRef,
}: {
  open: boolean;
  animate: boolean;
  item: Case;
  messages: Mail[];
  participants: Participant[];
  onClose: () => void;
  onShowMessage: (id: string) => void;
  uploadRef: React.RefObject<HTMLInputElement | null>;
}) {
  const { mutate } = useStore();
  const [tab, setTab] = useState('context');
  const [participantId, setParticipantId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState('');
  const [chat, setChat] = useState<{ id: string; role: string; text: string }[]>([]);
  const participant = participants.find((person) => person.id === participantId);
  const attachments = messages.flatMap((message) => message.attachments.map((file) => ({ message, file })));
  const done = isClosed(item);
  const addNote = async () => {
    if (!note.trim()) return;
    setBusy(true);
    try {
      await mutate(`/cases/${item.id}/notes`, { text: note });
      setNote('');
      setAdding(false);
    } finally {
      setBusy(false);
    }
  };
  const ask = async () => {
    if (!question.trim()) return;
    const text = question;
    setQuestion('');
    setChat((c) => [...c, { id: crypto.randomUUID(), role: 'you', text }]);
    setBusy(true);
    try {
      const result = await mutate<{ text: string }>(`/cases/${item.id}/ai`, {
        instruction: text,
        question: true,
      });
      setChat((c) => [...c, { id: crypto.randomUUID(), role: 'ai', text: result.text }]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <aside
      className="conversation-context"
      aria-label="Conversation context"
      data-open={open}
      data-animate={animate}
      inert={!open}
      aria-hidden={!open || undefined}
    >
      <div className="context-tabs">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'context', label: 'Context' },
            { id: 'ai', label: '✧  AI chat' },
          ]}
        />
        <IconButton label="Close context" className="context-close" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </div>
      <div className="context-body" hidden={tab !== 'context'}>
        <button
          type="button"
          className="context-scope"
          aria-pressed={!participant}
          onClick={() => setParticipantId(undefined)}
        >
          <span className="context-conversation-icon" aria-hidden="true">
            <MessagesSquare size={16} />
          </span>
          Conversation
        </button>
        {participants.length > 0 && (
          <section className="context-participants" aria-labelledby="context-participants-label">
            <h2 id="context-participants-label">Participants</h2>
            {participants.map((person) => (
              <button
                type="button"
                className="context-scope"
                key={person.id}
                title={person.email || undefined}
                aria-pressed={person === participant}
                onClick={() => setParticipantId(person === participant ? undefined : person.id)}
              >
                <SenderAvatar name={person.name} email={person.email} />
                <span>{person.name}</span>
              </button>
            ))}
          </section>
        )}
        {participant && (
          <section className="participant-context" aria-label={`${participant.name}’s context`}>
            {participant.email && <p className="text-muted participant-email">{participant.email}</p>}
            <ContextSection key={participant.id} title="Messages in this conversation">
              {participant.messages.length ? (
                [...participant.messages].reverse().map((message) => (
                  <button
                    type="button"
                    className="participant-message"
                    key={message.id}
                    onClick={() => onShowMessage(message.id)}
                  >
                    <span>{message.snippet || message.subject || 'Open message'}</span>
                    <time dateTime={message.receivedAt}>{fullTime(message.receivedAt)}</time>
                  </button>
                ))
              ) : (
                <p className="text-muted context-empty">No messages from this participant yet</p>
              )}
            </ContextSection>
          </section>
        )}
        <div hidden={Boolean(participant)}>
          {!done && (
            <ContextSection title="Related context">
              <div className="next-action">
                <p className="next-action-label">
                  {item.nextAction?.label ||
                    (item.status === 'waiting' ? 'Waiting for a reply' : 'Your next reply')}
                </p>
                <h3>{item.nextAction?.title || item.summary || item.title}</h3>
                {item.nextAction?.description && (
                  <p className="next-action-description">{item.nextAction.description}</p>
                )}
              </div>
            </ContextSection>
          )}
          <ContextSection title="My notes">
            <div className="notes-section">
              {item.notes.map((n) => (
                <div className="note" key={n.id}>
                  <p>{n.text}</p>
                  <IconButton
                    label="Delete note"
                    onClick={() =>
                      void mutate(`/cases/${item.id}/notes/${n.id}`, undefined, 'DELETE').catch(ignoreError)
                    }
                  >
                    <Trash2 size={13} />
                  </IconButton>
                </div>
              ))}
              {adding ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void addNote().catch(ignoreError);
                  }}
                >
                  <textarea
                    autoFocus
                    aria-label="Note"
                    placeholder="Add a note…"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={2}
                  />
                  <div className="flex items-center justify-between gap-row">
                    <Button variant="ghost" onClick={() => setAdding(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" busy={busy} disabled={!note.trim()}>
                      Save
                    </Button>
                  </div>
                </form>
              ) : (
                <Button variant="link" onClick={() => setAdding(true)}>
                  <Plus size={13} />
                  Add
                </Button>
              )}
            </div>
          </ContextSection>
          <ContextSection title="Files & documents">
            {attachments.map(({ message, file }) => (
              <div className="document" key={`${message.id}:${file.id}`}>
                <a
                  href={`/api/accounts/${encodeURIComponent(message.accountId)}/messages/${encodeURIComponent(message.id)}/attachments/${encodeURIComponent(file.id)}`}
                  download
                >
                  <FileText size={16} />
                  <span>{file.name}</span>
                </a>
              </div>
            ))}
            {item.documents.map((doc) => (
              <div className="document" key={doc.id}>
                <a href={`/api/cases/${item.id}/documents/${doc.id}`} download>
                  <FileText size={16} />
                  <span>{doc.name}</span>
                </a>
                <IconButton
                  label={`Remove ${doc.name}`}
                  onClick={() =>
                    void mutate(`/cases/${item.id}/documents/${doc.id}`, undefined, 'DELETE').catch(
                      ignoreError,
                    )
                  }
                >
                  <X size={13} />
                </IconButton>
              </div>
            ))}
            <Button variant="link" onClick={() => uploadRef.current?.click()}>
              <Plus size={13} />
              Upload document
            </Button>
          </ContextSection>
        </div>
      </div>
      {tab === 'ai' && (
        <div className="chat-panel">
          <div className="chat-messages">
            {chat.length ? (
              chat.map((m) => (
                <div key={m.id} className={`chat-message ${m.role}`}>
                  <small>{m.role === 'you' ? 'You' : 'Unmail'}</small>
                  <p>{m.text}</p>
                </div>
              ))
            ) : (
              <div className="chat-start">
                <Sparkles size={23} />
                <Button onClick={() => setQuestion('What do I need to do next?')}>
                  What do I need to do next?
                </Button>
                <Button onClick={() => setQuestion('Summarize this conversation.')}>
                  Summarize this conversation
                </Button>
              </div>
            )}
          </div>
          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              void ask().catch(ignoreError);
            }}
          >
            <textarea
              aria-label="Ask about this conversation"
              placeholder="Ask about this conversation…"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              rows={2}
            />
            <IconButton
              label="Ask AI"
              disabled={busy || !question.trim()}
              onClick={() => void ask().catch(ignoreError)}
            >
              <ArrowUp size={18} />
            </IconButton>
          </form>
        </div>
      )}
    </aside>
  );
}
