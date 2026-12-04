export const categories = ['updates', 'tasks', 'tracking', 'conversations', 'unimportant'] as const;
export type Category = (typeof categories)[number];
export type CaseStatus = 'unseen' | 'seen' | 'open' | 'waiting' | 'completed' | 'resolved' | 'uncertain';
export interface ClassificationPreview {
  subject: string;
  firstPass: {
    category: Category;
    categoryProbability: number;
    categoryScores: Partial<Record<Category, number>>;
    reply: number;
    action: number;
    information: number;
  };
  usedExtractionModel: boolean;
  suggestedCategory: Category;
  confidence: number;
  resultingCategory: Category;
  needsReview: boolean;
  wouldArchive: boolean;
}
export type Page =
  | 'overview'
  | 'updates'
  | 'tasks'
  | 'tracking'
  | 'conversations'
  | 'mail'
  | 'projects'
  | 'settings';
export interface DriveFolder {
  id: string;
  name: string;
}
export interface DriveEntry extends DriveFolder {
  folder: boolean;
  attachable: boolean;
}
export interface DriveListing {
  entries: DriveEntry[];
  nextPageToken?: string;
}
export interface DriveDraftFile {
  projectId: string;
  folderId?: string;
  path: string[];
  fileId: string;
  name: string;
}
export interface Project {
  id: string;
  accountId: string;
  name: string;
  folders: DriveFolder[];
  files?: Omit<DriveEntry, 'folder'>[];
  outreachEnabled?: boolean;
  threadIds: string[];
}
export interface Identifier {
  type: string;
  issuer: string;
  value: string;
}
export interface Note {
  id: string;
  text: string;
  createdAt: string;
}
export interface Document {
  id: string;
  name: string;
  size: number;
  mimeType: string;
}
export interface Mail {
  id: string;
  accountId: string;
  threadId: string;
  subject: string;
  from: string;
  fromEmail: string;
  to: string;
  body: string;
  bodyFormat?: 'html' | 'text';
  snippet: string;
  receivedAt: string;
  outgoing: boolean;
  inInbox: boolean;
  archivedByUnmail?: boolean;
  labels: string[];
  messageId?: string;
  attachments: (Document & { gmailAttachmentId?: string })[];
  attachmentsChecked?: true;
  contextOnly?: true;
}
export type MailImportCandidate = Pick<Mail, 'id' | 'from' | 'fromEmail' | 'subject' | 'receivedAt'> & {
  photoUrl?: string;
};
export interface MailImportPreview {
  message: Mail;
  html: string | null;
}
export interface MailImportListing {
  messages: MailImportCandidate[];
  nextPageToken?: string;
}
export type MailImportProgress = {
  total: number;
  processed: number;
  imported: number;
} & ({ status: 'running' | 'completed' } | { status: 'failed'; error: string });
export interface SavedContact {
  emails: string[];
  name?: string;
  organizations: { company?: string; title?: string }[];
  phones: string[];
  websites: string[];
}
export interface ContactDirectory {
  saved: SavedContact[];
  photos: Record<string, string>;
}
export interface Tracking {
  stage: string;
  stages: string[];
  deadline?: string;
  location?: string;
  address?: string;
  event: string;
  carrier?: string;
}
export interface Case {
  id: string;
  accountId: string;
  category: Category;
  status: CaseStatus;
  title: string;
  summary: string;
  who: string;
  email: string;
  source: string;
  context: string;
  updatedAt: string;
  dueAt?: string;
  kind: string;
  details: string;
  identifiers: Identifier[];
  entities: string[];
  topics: string[];
  notes: Note[];
  documents: Document[];
  draft: string;
  action?: { label: string; url: string };
  tracking?: Tracking;
  nextAction?: { label: string; title: string; description: string };
  snoozedUntil?: string;
  manualCategory?: boolean;
  gmailDraftId?: string;
  draftDriveFiles?: DriveDraftFile[];
  confidence?: number;
}
export interface Account {
  id: string;
  email: string;
  name: string;
  demo: boolean;
  connected: boolean;
  driveConnected?: boolean;
  senderPhotoSources?: ('contacts' | 'otherContacts')[];
  lastSync?: string;
  syncError?: string;
  syncErrorId?: number;
}
export interface MailboxFailure {
  operation: string;
  summary: string;
  detail: string;
  status?: number;
  request?: string;
  reference?: string;
}
export interface MailboxError extends MailboxFailure {
  id: number;
  firstSeenAt?: string;
  lastSeenAt?: string;
  attempts: number;
}
export interface Merge {
  id: string;
  targetId: string;
  sourceTitle: string;
  createdAt: string;
  undone: boolean;
}
export interface Bootstrap {
  accounts: Account[];
  account: Account;
  cases: Case[];
  messages: Mail[];
  associations: { threadId: string; caseId: string }[];
  merges: Merge[];
  projects: Project[];
  contactNames?: Record<string, string>;
  mailboxError?: Pick<MailboxError, 'id' | 'summary' | 'lastSeenAt' | 'attempts'>;
  config: { google: boolean; openrouter: boolean; development: boolean };
}
export const categoryLabels: Record<Category, string> = {
  updates: 'Updates',
  tasks: 'Tasks',
  tracking: 'Tracking',
  conversations: 'Conversations',
  unimportant: 'Unimportant',
};
export function isClosed(item: Case) {
  return ['completed', 'resolved'].includes(item.status);
}
export function isSnoozed(item: Case, now = Date.now()) {
  return Boolean(item.snoozedUntil && new Date(item.snoozedUntil).getTime() > now);
}
