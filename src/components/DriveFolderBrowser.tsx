import { ArrowLeft, ArrowUpRight, File, Folder, Paperclip } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { DriveDraftFile, DriveFolder, DriveListing, Project } from '../../shared/types';
import { api } from '../lib/api';
import { projectPath } from './ProjectTags';
import { Button, ButtonLink } from './ui';

export function DriveFolderBrowser({
  project,
  folder,
  onChoose,
  selectedFileIds,
  busy,
}: {
  project: Project;
  folder: DriveFolder;
  onChoose?: (file: DriveDraftFile) => void;
  selectedFileIds?: ReadonlySet<string>;
  busy?: boolean;
}) {
  const [path, setPath] = useState<DriveFolder[]>([]);
  const [listing, setListing] = useState<DriveListing>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const pathIds = path.map(({ id }) => id);
  const params = new URLSearchParams();
  if (pathIds.length) params.set('path', pathIds.join('/'));
  const endpoint = `${projectPath(project.accountId, project.id)}/folders/${folder.id}/files`;
  const url = `${endpoint}?${params}`;
  const loadFolder = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      setListing(undefined);
      setError('');
      setLoading(true);
      try {
        const result = await api<DriveListing>(url);
        if (isCurrent()) setListing(result);
      } catch (cause) {
        if (isCurrent()) setError(cause instanceof Error ? cause.message : 'Could not load Drive files.');
      } finally {
        if (isCurrent()) setLoading(false);
      }
    },
    [url],
  );
  useEffect(() => {
    let active = true;
    void loadFolder(() => active);
    return () => {
      active = false;
    };
  }, [loadFolder]);
  const loadMore = async () => {
    if (!listing?.nextPageToken) return;
    params.set('pageToken', listing.nextPageToken);
    setLoading(true);
    setError('');
    try {
      const next = await api<DriveListing>(`${endpoint}?${params}`);
      setListing((current) =>
        current === listing
          ? { entries: [...current.entries, ...next.entries], nextPageToken: next.nextPageToken }
          : current,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load Drive files.');
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-2 text-secondary wrap-anywhere">
        {path.length > 0 && (
          <Button variant="ghost" disabled={loading} onClick={() => setPath(path.slice(0, -1))}>
            <ArrowLeft size={15} /> Up
          </Button>
        )}
        <strong>{[folder, ...path].map(({ name }) => name).join(' / ')}</strong>
      </div>
      {listing?.entries.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {listing.entries.map((entry) => (
            <li className="flex items-center justify-between gap-row py-2" key={entry.id}>
              {entry.folder ? (
                <Button
                  variant="ghost"
                  className="min-w-0 justify-start text-left wrap-anywhere"
                  disabled={loading}
                  onClick={() => setPath([...path, entry])}
                >
                  <Folder size={16} className="shrink-0" />
                  {entry.name}
                </Button>
              ) : (
                <>
                  <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
                    <File size={16} className="shrink-0 text-muted" aria-hidden="true" />
                    {entry.name}
                  </span>
                  {onChoose ? (
                    <Button
                      variant="ghost"
                      disabled={!entry.attachable || selectedFileIds?.has(entry.id) || busy}
                      aria-label={`Attach ${entry.name}`}
                      onClick={() =>
                        onChoose({
                          projectId: project.id,
                          folderId: folder.id,
                          path: pathIds,
                          fileId: entry.id,
                          name: entry.name,
                        })
                      }
                    >
                      <Paperclip size={15} />
                      {selectedFileIds?.has(entry.id)
                        ? 'Attached'
                        : entry.attachable
                          ? 'Attach'
                          : 'Unavailable'}
                    </Button>
                  ) : (
                    <ButtonLink
                      variant="ghost"
                      href={`https://drive.google.com/open?id=${encodeURIComponent(entry.id)}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${entry.name} in Drive`}
                    >
                      <ArrowUpRight size={16} />
                    </ButtonLink>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        listing && <p className="text-muted">This folder is empty.</p>
      )}
      {loading && (
        <p role="status" className="text-muted">
          Loading Drive files…
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger wrap-anywhere">
          {error}
        </p>
      )}
      {error && !listing && (
        <Button className="justify-self-start" onClick={() => void loadFolder()}>
          Retry
        </Button>
      )}
      {listing?.nextPageToken && (
        <Button className="justify-self-start" disabled={loading} onClick={() => void loadMore()}>
          Load more
        </Button>
      )}
    </div>
  );
}
