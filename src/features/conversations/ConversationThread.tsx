import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Folder,
  PanelRight,
  Paperclip,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import { type ChangeEvent, Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Case, DriveDraftFile, Mail } from '../../../shared/types';
import { isClosed } from '../../../shared/types';
import { CaseMenu, OriginalEmails } from '../../components/CaseActions';
import { ProjectTags } from '../../components/ProjectTags';
import { Button, IconButton, Modal, Popover } from '../../components/ui';
import { conversationDay, dayKey } from '../../lib/format';
import { indexMailPreviews } from '../../lib/mailPreview';
import { ignoreError, useStore } from '../../lib/store';

import { ContextPanel } from './ContextPanel';
import { ProjectFilePicker } from './ProjectFilePicker';
import type { Participant } from './participants';
import { ThreadMessage } from './ThreadMessage';

export function ConversationThread({
  item,
  messages,
  participants,
  contextOpen,
  contextPresent,
  setContextOpen,
}: {
  item: Case;
  messages: Mail[];
  participants: Participant[];
  contextOpen: boolean;
  contextPresent: boolean;
  setContextOpen: (v: boolean) => void;
}) {
  const { data, navigate, patch, mutate, notify, selectedId } = useStore();
  const [draft, setDraft] = useState(item.draft);
  const [savedDraft, setSavedDraft] = useState(item.draft);
  const [busy, setBusy] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [filePicker, setFilePicker] = useState(false);
  const [refine, setRefine] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [original, setOriginal] = useState(false);
  const [textSize, setTextSize] = useState('normal');
  const [contextMotion, setContextMotion] = useState(false);
  useEffect(() => setContextMotion(true), []);
  const fileInput = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const previewFor = useMemo(() => indexMailPreviews(messages), [messages]);
  const contactNames = participants.map((person) => person.name).join(', ');
  const driveFiles = item.draftDriveFiles || [];
  const hasProjectFiles =
    data?.account.driveConnected &&
    data.projects?.some(({ folders, files }) => folders.length || files?.length);
  const hasIncomingMail = messages.some(({ outgoing }) => !outgoing);
  const updateDriveFiles = async (files: DriveDraftFile[]) => {
    setDriveBusy(true);
    try {
      await patch(item, { draftDriveFiles: files });
    } finally {
      setDriveBusy(false);
    }
  };

  const showMessage = (id: string) => {
    const message = document.getElementById(`thread-message-${id}`);
    if (!message) return;
    if (window.matchMedia('(max-width: 1250px)').matches) setContextOpen(false);
    message.focus({ preventScroll: true });
    message.scrollIntoView({ block: 'start' });
  };

  // HTML mail can change height after it loads. Keep the opening position tied
  // to the latest message until the reader interacts with the timeline.
  useLayoutEffect(() => {
    const viewport = scrollRef.current;
    const content = contentRef.current;
    if (!viewport || !content || (!selectedId && !viewport.clientHeight)) return;
    let alignedTop = viewport.scrollTop;
    const align = () => {
      const latest = content.querySelector('.thread-message:last-child');
      if (!latest || !viewport.clientHeight) return;
      viewport.scrollTop += latest.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 18;
      alignedTop = viewport.scrollTop;
    };
    const observer = new ResizeObserver(align);
    const stop = () => {
      observer.disconnect();
      delete viewport.dataset.aligning;
      viewport.removeEventListener('scroll', onScroll);
      viewport.removeEventListener('pointerdown', stop);
      viewport.removeEventListener('wheel', stop);
      viewport.removeEventListener('keydown', stop);
    };
    const onScroll = () => {
      if (Math.abs(viewport.scrollTop - alignedTop) > 1) stop();
    };
    viewport.dataset.aligning = 'true';
    align();
    observer.observe(viewport);
    observer.observe(content);
    viewport.addEventListener('scroll', onScroll, { passive: true });
    viewport.addEventListener('pointerdown', stop);
    viewport.addEventListener('wheel', stop, { passive: true });
    viewport.addEventListener('keydown', stop);
    return stop;
  }, [selectedId]);
  const saveDraft = async () => {
    if (draft !== savedDraft) {
      await patch(item, { draft });
      setSavedDraft(draft);
    }
  };
  const refineDraft = async (prompt: string) => {
    setBusy(true);
    try {
      const result = await mutate<{ text: string }>(`/cases/${item.id}/ai`, { instruction: prompt, draft });
      setDraft(result.text);
      await patch(item, { draft: result.text });
      setSavedDraft(result.text);
      setRefine(false);
    } finally {
      setBusy(false);
    }
  };
  const openGmail = async () => {
    if (data?.account.demo) {
      await saveDraft();
      setOriginal(true);
      return;
    }
    if (!draft.trim() && !driveFiles.length) {
      const thread = messages.at(-1)?.threadId;
      window.open(
        `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(data?.account.email || '')}#all/${thread}`,
        '_blank',
        'noopener,noreferrer',
      );
      return;
    }
    const windowRef = window.open('about:blank', '_blank');
    if (windowRef) windowRef.opener = null;
    setBusy(true);
    try {
      const result = await mutate<{ url: string }>(`/cases/${item.id}/gmail-draft`, { draft });
      setSavedDraft(draft);
      if (windowRef) windowRef.location.href = result.url;
      else notify('Draft saved in Gmail. Open Gmail to review it.');
    } catch (e) {
      windowRef?.close();
      throw e;
    } finally {
      setBusy(false);
    }
  };
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 5 * 1024 * 1024) {
      notify('Files must be 5 MB or smaller.', true);
      return;
    }
    const buffer = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (const byte of buffer) binary += String.fromCharCode(byte);
    await mutate(`/cases/${item.id}/documents`, {
      name: file.name,
      mimeType: file.type,
      base64: btoa(binary),
    });
    notify('Document added');
    setContextOpen(true);
  };
  const done = isClosed(item);
  return (
    <>
      <section className="conversation-thread" aria-labelledby="thread-subject">
        <header className="thread-header">
          <IconButton
            label="Back to conversations"
            className="hidden mobile:inline-flex mobile:w-[27px]"
            onClick={() => navigate('conversations')}
          >
            <ArrowLeft size={19} />
          </IconButton>
          <div className="thread-heading">
            <h1 id="thread-subject">{item.title}</h1>
            <p className="thread-participants" title={contactNames}>
              {contactNames}
            </p>
            <ProjectTags caseId={item.id} />
          </div>
          <div className="thread-actions">
            <Button
              variant="ghost"
              className="thread-done"
              aria-label={done ? 'Reopen' : 'Mark done'}
              title={done ? 'Reopen' : 'Mark done'}
              onClick={() =>
                void patch(
                  item,
                  { status: done ? 'open' : 'resolved' },
                  done ? 'Conversation reopened' : 'Conversation closed',
                ).catch(ignoreError)
              }
            >
              <Check size={16} />
              <span>{done ? 'Reopen' : 'Mark done'}</span>
            </Button>
            <CaseMenu item={item} />
            <IconButton
              label="Toggle context"
              className="context-toggle"
              aria-pressed={contextOpen}
              onClick={() => setContextOpen(!contextOpen)}
            >
              <PanelRight size={18} />
            </IconButton>
          </div>
        </header>
        <div className="thread-scroll" ref={scrollRef}>
          <div className="thread-content" ref={contentRef}>
            <div className="thread-timeline">
              {messages.map((message, index) => (
                <Fragment key={message.id}>
                  {(index === 0 || dayKey(message.receivedAt) !== dayKey(messages[index - 1].receivedAt)) && (
                    <p className="thread-date">{conversationDay(message.receivedAt)}</p>
                  )}
                  <ThreadMessage
                    message={message}
                    latest={index === messages.length - 1}
                    previewFor={previewFor}
                  />
                </Fragment>
              ))}
            </div>
            <div className="reply-area">
              <div className="reply-composer">
                <div className="reply-heading flex items-center justify-between gap-row">
                  <span>Reply to {item.who.split(' ')[0]}</span>
                  <span className="text-caption font-normal text-muted">
                    {draft !== savedDraft ? 'Unsaved draft' : 'Draft · Not sent'}
                  </span>
                </div>
                <textarea
                  className={`draft-input ${textSize}`}
                  aria-label={`Reply to ${item.who}`}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => void saveDraft().catch(ignoreError)}
                  placeholder="Write a reply…"
                  rows={2}
                />
                {driveFiles.length > 0 && (
                  <ul aria-label="Draft attachments" className="mt-2 flex flex-wrap gap-1">
                    {driveFiles.map(({ fileId, name }) => (
                      <li
                        key={fileId}
                        className="flex min-w-0 items-center gap-1 rounded-control border border-line pl-2"
                      >
                        <Paperclip size={13} className="shrink-0" aria-hidden="true" />
                        <span className="truncate" title={name}>
                          {name}
                        </span>
                        <IconButton
                          label={`Remove ${name} from draft`}
                          disabled={driveBusy || busy}
                          onClick={() =>
                            void updateDriveFiles(driveFiles.filter((file) => file.fileId !== fileId)).catch(
                              ignoreError,
                            )
                          }
                        >
                          <X size={14} />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="composer-toolbar">
                  <div className="composer-tools">
                    <IconButton
                      label="Attach document to case"
                      className="w-[25px]"
                      onClick={() => fileInput.current?.click()}
                    >
                      <Paperclip size={19} />
                    </IconButton>
                    {hasProjectFiles && hasIncomingMail && (
                      <IconButton
                        label="Attach from project files"
                        disabled={driveBusy || busy}
                        onClick={() => setFilePicker(true)}
                      >
                        <Folder size={18} />
                      </IconButton>
                    )}
                    <Popover
                      trigger={(toggle) => (
                        <IconButton label="Text size" onClick={toggle}>
                          <Type size={18} />
                        </IconButton>
                      )}
                    >
                      <div className="menu">
                        {['small', 'normal', 'large'].map((size) => (
                          <button type="button" key={size} data-close onClick={() => setTextSize(size)}>
                            {size === 'normal' ? 'Default' : size[0].toUpperCase() + size.slice(1)}
                            {textSize === size && <Check size={14} />}
                          </button>
                        ))}
                      </div>
                    </Popover>
                    <Popover
                      trigger={(toggle) => (
                        <Button variant="ghost" onClick={toggle} disabled={busy}>
                          <Sparkles size={18} />
                          <span>Refine with AI</span>
                        </Button>
                      )}
                    >
                      <div className="menu">
                        <button
                          type="button"
                          data-close
                          onClick={() =>
                            void refineDraft('Make the reply shorter and more concise.').catch(ignoreError)
                          }
                        >
                          Make shorter
                        </button>
                        <button
                          type="button"
                          data-close
                          onClick={() => void refineDraft('Use a more professional tone.').catch(ignoreError)}
                        >
                          More professional
                        </button>
                        <button
                          type="button"
                          data-close
                          onClick={() =>
                            void refineDraft('Write a warm, natural reply based on the conversation.').catch(
                              ignoreError,
                            )
                          }
                        >
                          Draft a reply
                        </button>
                        <button type="button" data-close onClick={() => setRefine(true)}>
                          Custom instruction…
                        </button>
                      </div>
                    </Popover>
                  </div>
                  <Button
                    variant="primary"
                    busy={busy}
                    disabled={driveBusy}
                    onClick={() => void openGmail().catch(ignoreError)}
                  >
                    Open in Gmail
                    <ArrowUpRight size={16} />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <input
          ref={fileInput}
          type="file"
          className="sr-only"
          aria-label="Upload document"
          onChange={(e) => void upload(e).catch(ignoreError)}
        />
      </section>
      {contextPresent && (
        <ContextPanel
          open={contextOpen}
          animate={contextMotion}
          item={item}
          messages={messages}
          participants={participants}
          uploadRef={fileInput}
          onShowMessage={showMessage}
          onClose={() => setContextOpen(false)}
        />
      )}
      {filePicker && (
        <ProjectFilePicker
          caseId={item.id}
          selectedFiles={driveFiles}
          busy={driveBusy}
          onChoose={(file) => void updateDriveFiles([...driveFiles, file]).catch(ignoreError)}
          onClose={() => setFilePicker(false)}
        />
      )}
      {refine && (
        <Modal title="Refine reply" onClose={() => setRefine(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void refineDraft(instruction).catch(ignoreError);
            }}
          >
            <label>
              Instruction
              <textarea
                autoFocus
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="How should the reply change?"
                rows={4}
                required
              />
            </label>
            <Button type="submit" variant="primary" disabled={!instruction.trim()} busy={busy}>
              <Sparkles size={16} />
              Refine draft
            </Button>
          </form>
        </Modal>
      )}
      {original && <OriginalEmails item={item} onClose={() => setOriginal(false)} />}
    </>
  );
}
