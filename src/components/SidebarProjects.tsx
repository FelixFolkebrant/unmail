import { clsx } from 'clsx';
import { ChevronRight, Folder, Plus } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '../lib/store';
import { ProjectNameDialog } from './ProjectNameDialog';
import { Button, IconButton, Modal } from './ui';

export function SidebarProjects({ sidebarCollapsed }: { sidebarCollapsed: boolean }) {
  const { data, page, selectedId, navigate } = useStore();
  const [expanded, setExpanded] = useState(true);
  const [browsing, setBrowsing] = useState(false);
  const [creating, setCreating] = useState(false);
  if (!data) return null;
  const projects = data.projects || [];
  const hasProjects = projects.length > 0;
  const openProject = (id: string) => {
    setBrowsing(false);
    navigate('projects', id, 'overview');
  };
  const shortcuts = projects.map(({ id, name }) => (
    <li key={id}>
      <button
        type="button"
        className="flex min-h-[35px] w-full min-w-0 items-center gap-row rounded-control px-2 text-left text-[14px] text-secondary hover:bg-soft aria-[current=location]:bg-selected aria-[current=location]:text-ink"
        aria-current={page === 'projects' && selectedId === id ? 'location' : undefined}
        title={name}
        onClick={() => openProject(id)}
      >
        <Folder size={20} className="shrink-0 text-muted" aria-hidden="true" />
        <span className="truncate">{name}</span>
      </button>
    </li>
  ));
  return (
    <div className="shrink-0">
      {!sidebarCollapsed && (
        <div className="mt-4 compact:hidden">
          <div className="flex items-center gap-1">
            <span className="pl-[5px] text-control text-secondary">Projects</span>
            {hasProjects && (
              <IconButton
                label={expanded ? 'Collapse projects' : 'Expand projects'}
                className="min-h-[28px] w-[26px]"
                aria-controls="sidebar-projects"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                <ChevronRight className={clsx(expanded && 'rotate-90')} size={16} aria-hidden="true" />
              </IconButton>
            )}
            <IconButton
              label="New project"
              className="ml-auto min-h-[28px] w-[28px]"
              aria-haspopup="dialog"
              onClick={() => setCreating(true)}
            >
              <Plus size={16} aria-hidden="true" />
            </IconButton>
          </div>
          {hasProjects && (
            <ul id="sidebar-projects" hidden={!expanded} className="m-0 list-none p-0">
              {shortcuts}
            </ul>
          )}
        </div>
      )}
      <IconButton
        className={clsx(
          'min-h-[34px] w-full mobile:min-h-[40px]',
          !sidebarCollapsed && 'hidden compact:inline-flex',
        )}
        label={hasProjects ? 'Browse projects' : 'New project'}
        aria-haspopup="dialog"
        onClick={hasProjects ? () => setBrowsing(true) : () => setCreating(true)}
      >
        {hasProjects ? <Folder size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
      </IconButton>
      {browsing && (
        <Modal title="Projects" onClose={() => setBrowsing(false)}>
          <ul className="m-0 list-none p-0">{shortcuts}</ul>
          <Button
            variant="ghost"
            className="mt-2"
            onClick={() => {
              setBrowsing(false);
              setCreating(true);
            }}
          >
            <Plus size={16} aria-hidden="true" /> New project
          </Button>
        </Modal>
      )}
      {creating && (
        <ProjectNameDialog
          key={data.account.id}
          accountId={data.account.id}
          onClose={() => setCreating(false)}
          onSaved={(project) => {
            setExpanded(true);
            openProject(project.id);
          }}
        />
      )}
    </div>
  );
}
