import {
  ChevronRight,
  File,
  Folder,
  LayoutGrid,
  Link2,
  Mail,
  Pencil,
  Plus,
  Send,
  Unlink,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { type Case, categoryLabels, type Project } from '../../shared/types';
import { CaseMenu, OriginalEmails } from '../components/CaseActions';
import { DriveFolderBrowser } from '../components/DriveFolderBrowser';
import { ProjectNameDialog } from '../components/ProjectNameDialog';
import { projectPath } from '../components/ProjectTags';
import { Button, ButtonLink, IconButton, Modal } from '../components/ui';
import { relative } from '../lib/format';
import { ignoreError, useStore } from '../lib/store';

const projectPage = (id: string, page = 'overview') => `#projects/${encodeURIComponent(id)}/${page}`;
const sectionLink =
  'inline-flex min-h-[36px] items-center gap-2 border-b-2 border-transparent px-1 text-control text-muted hover:text-ink aria-[current=page]:border-accent aria-[current=page]:font-medium aria-[current=page]:text-ink';

export function ProjectPage({ project }: { project: Project }) {
  const { section } = useStore();
  const outreach = project.outreachEnabled && section === 'outreach';
  return (
    <main className="workspace">
      <div className="panel workspace-surface overflow-auto">
        <header className="border-b border-line bg-soft/45">
          <nav aria-label="Project pages" className="mx-auto flex max-w-[1120px] gap-5 px-7 pt-1 mobile:px-3">
            <a
              className={sectionLink}
              href={projectPage(project.id)}
              aria-current={outreach ? undefined : 'page'}
            >
              <LayoutGrid size={14} aria-hidden="true" /> Overview
            </a>
            {project.outreachEnabled && (
              <a
                className={sectionLink}
                href={projectPage(project.id, 'outreach')}
                aria-current={outreach ? 'page' : undefined}
              >
                <Send size={14} aria-hidden="true" /> Outreach
              </a>
            )}
          </nav>
        </header>
        <div className="mx-auto max-w-[1120px] px-7 pt-7 pb-7 mobile:px-3 mobile:pt-4">
          {outreach ? (
            <h1 className="text-[26px] font-semibold">Outreach</h1>
          ) : (
            <ProjectOverview project={project} />
          )}
        </div>
      </div>
    </main>
  );
}

function ProjectOverview({ project }: { project: Project }) {
  const { data, mutate, navigate, projectsForCase } = useStore();
  const [rename, setRename] = useState(false);
  const [addMail, setAddMail] = useState(false);
  const [original, setOriginal] = useState<Case>();
  const [savingOutreach, setSavingOutreach] = useState(false);
  const cases = (data?.cases || []).filter(({ id }) => projectsForCase.get(id)?.includes(project));
  cases.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const open = (item: Case) => {
    if (item.status === 'uncertain' || item.category === 'unimportant') setOriginal(item);
    else navigate(item.category, item.id);
  };
  const toggleOutreach = async () => {
    setSavingOutreach(true);
    try {
      await mutate(
        projectPath(project.accountId, project.id),
        { outreachEnabled: !project.outreachEnabled },
        'PATCH',
      );
    } finally {
      setSavingOutreach(false);
    }
  };
  return (
    <>
      <div className="mb-7 flex items-center gap-row mobile:mb-5">
        <span className="grid size-[44px] shrink-0 place-items-center rounded-panel bg-selected text-brand mobile:size-8">
          <Folder size={23} aria-hidden="true" />
        </span>
        <h1 className="min-w-0 text-[27px] leading-tight font-semibold wrap-anywhere mobile:text-[22px]">
          {project.name}
        </h1>
        <IconButton label="Rename project" onClick={() => setRename(true)}>
          <Pencil size={15} />
        </IconButton>
      </div>
      <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <OverviewSection
          title="Mail"
          icon={<Mail size={17} aria-hidden="true" />}
          action={
            <Button variant="ghost" onClick={() => setAddMail(true)}>
              <Plus size={15} /> Add mail
            </Button>
          }
        >
          {cases.length ? (
            <ul className="divide-y divide-line">
              {cases.map((item) => (
                <li className="flex items-center gap-1 px-2 py-1" key={item.id}>
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-control px-2 py-2 text-left hover:bg-soft"
                    onClick={() => open(item)}
                  >
                    <span className="grid min-w-0 gap-0.5">
                      <strong className="truncate" title={item.title}>
                        {item.title}
                      </strong>
                      <small className="truncate text-muted">
                        {item.who} · {categoryLabels[item.category]} · {relative(item.updatedAt)}
                      </small>
                    </span>
                    <ChevronRight className="shrink-0 text-muted" size={15} aria-hidden="true" />
                  </button>
                  <CaseMenu item={item} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-4 text-muted">No mail in this project.</p>
          )}
        </OverviewSection>
        <div className="grid min-w-0 gap-4">
          <ProjectFiles project={project} />
          <OverviewSection title="Outreach" icon={<Send size={17} aria-hidden="true" />}>
            <div className="flex flex-wrap items-center justify-between gap-row px-4 py-3">
              <p className="text-muted">
                {project.outreachEnabled
                  ? 'Outreach is enabled for this project.'
                  : 'Enable a separate Outreach page.'}
              </p>
              <Button busy={savingOutreach} onClick={() => void toggleOutreach().catch(ignoreError)}>
                {project.outreachEnabled ? 'Disable Outreach' : 'Enable Outreach'}
              </Button>
            </div>
          </OverviewSection>
        </div>
      </div>
      {rename && (
        <ProjectNameDialog accountId={project.accountId} project={project} onClose={() => setRename(false)} />
      )}
      {addMail && <AddProjectMail project={project} onClose={() => setAddMail(false)} />}
      {original && <OriginalEmails item={original} onClose={() => setOriginal(undefined)} />}
    </>
  );
}

function OverviewSection({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-panel border border-line" aria-label={title}>
      <div className="flex min-h-[47px] flex-wrap items-center justify-between gap-1 rounded-t-panel border-b border-line bg-soft/65 px-3 py-1">
        <h2 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
          <span className="text-muted">{icon}</span>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function AddProjectMail({ project, onClose }: { project: Project; onClose: () => void }) {
  const { data, projectsForCase, mutate } = useStore();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const term = query.trim().toLowerCase();
  const cases = (data?.cases || [])
    .filter((item) => !projectsForCase.get(item.id)?.some(({ id }) => id === project.id))
    .filter((item) => `${item.title} ${item.who} ${item.email}`.toLowerCase().includes(term))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const include = async (item: Case) => {
    setBusy(true);
    try {
      await mutate(
        `${projectPath(project.accountId, project.id)}/membership`,
        { caseId: item.id, included: true },
        'PUT',
      );
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Add mail to project" onClose={onClose}>
      <label className="grid gap-1">
        Search mail
        <input value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <ul className="mt-3 max-h-[45vh] divide-y divide-line overflow-auto">
        {cases.slice(0, 50).map((item) => (
          <li key={item.id}>
            <button
              type="button"
              disabled={busy}
              className="grid w-full gap-1 rounded-control px-2 py-2 text-left hover:bg-soft"
              onClick={() => void include(item).catch(ignoreError)}
            >
              <strong className="wrap-anywhere">{item.title}</strong>
              <small className="text-muted">
                {item.who} · {categoryLabels[item.category]}
              </small>
            </button>
          </li>
        ))}
      </ul>
      {cases.length > 50 && (
        <p className="text-muted">Showing the 50 newest matches. Search to narrow the list.</p>
      )}
      {!cases.length && <p className="text-muted">No matching mail.</p>}
    </Modal>
  );
}

function ProjectFiles({ project }: { project: Project }) {
  const { data, mutate } = useStore();
  const [folderId, setFolderId] = useState('');
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const endpoint = projectPath(project.accountId, project.id);
  const folder = project.folders.find(({ id }) => id === folderId);
  const files = project.files || [];
  const connectParams = new URLSearchParams({ driveAccount: project.accountId, project: project.id });
  const account = data?.account;
  const linkItem = async () => {
    setBusy(true);
    try {
      await mutate(`${endpoint}/drive-links`, { link });
      setAdding(false);
      setLink('');
    } finally {
      setBusy(false);
    }
  };
  const unlink = async (collection: 'files' | 'folders', id: string) => {
    setBusy(true);
    try {
      await mutate(`${endpoint}/${collection}/${id}`, undefined, 'DELETE');
      if (id === folderId) setFolderId('');
    } finally {
      setBusy(false);
    }
  };
  return (
    <OverviewSection
      title="Drive files"
      icon={<Folder size={17} aria-hidden="true" />}
      action={
        account?.driveConnected && (
          <Button variant="ghost" onClick={() => setAdding(true)}>
            <Plus size={15} /> Add Drive link
          </Button>
        )
      }
    >
      {account?.driveConnected ? (
        <>
          {project.folders.length || files.length ? (
            <ul className="divide-y divide-line">
              {project.folders.map(({ id, name }) => (
                <li className="flex items-center justify-between gap-1 px-2 py-1" key={id}>
                  <Button
                    variant="ghost"
                    className="min-w-0 flex-1 justify-start text-left aria-expanded:bg-selected"
                    aria-expanded={folderId === id}
                    onClick={() => setFolderId(folderId === id ? '' : id)}
                  >
                    <Folder size={16} className="shrink-0" aria-hidden="true" />
                    <span className="truncate" title={name}>
                      {name}
                    </span>
                  </Button>
                  <IconButton
                    label={`Unlink ${name}`}
                    disabled={busy}
                    onClick={() => void unlink('folders', id).catch(ignoreError)}
                  >
                    <Unlink size={15} />
                  </IconButton>
                </li>
              ))}
              {files.map(({ id, name }) => (
                <li className="flex items-center justify-between gap-1 px-2 py-1" key={id}>
                  <ButtonLink
                    variant="ghost"
                    className="min-w-0 flex-1 justify-start text-left"
                    href={`https://drive.google.com/open?id=${encodeURIComponent(id)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <File size={16} className="shrink-0" aria-hidden="true" />
                    <span className="truncate" title={name}>
                      {name}
                    </span>
                  </ButtonLink>
                  <IconButton
                    label={`Unlink ${name}`}
                    disabled={busy}
                    onClick={() => void unlink('files', id).catch(ignoreError)}
                  >
                    <Unlink size={15} />
                  </IconButton>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-4 text-muted">No Drive files or folders linked.</p>
          )}
          {folder && (
            <div className="border-t border-line px-3 py-3">
              <DriveFolderBrowser key={folder.id} project={project} folder={folder} />
            </div>
          )}
        </>
      ) : (
        <div className="grid justify-items-start gap-3 px-4 py-3">
          <p className="text-muted">Connect Google Drive with read-only access to link files and folders.</p>
          <ButtonLink href={account?.demo ? '/api/auth/google' : `/api/auth/google?${connectParams}`}>
            <Link2 size={15} /> {account?.demo ? 'Connect Gmail to use Drive' : 'Connect Google Drive'}
          </ButtonLink>
        </div>
      )}
      {adding && (
        <Modal title="Add a Drive link" onClose={() => setAdding(false)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void linkItem().catch(ignoreError);
            }}
          >
            <label className="grid gap-1">
              Google Drive file or folder link
              <input
                required
                maxLength={2048}
                value={link}
                onChange={(event) => setLink(event.target.value)}
              />
            </label>
            <Button
              type="submit"
              className="justify-self-start"
              variant="primary"
              busy={busy}
              disabled={!link.trim()}
            >
              Add link
            </Button>
          </form>
        </Modal>
      )}
    </OverviewSection>
  );
}
