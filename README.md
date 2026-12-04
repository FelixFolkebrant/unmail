# Unmail

A local Gmail inbox prototype based on [IDEA.md](IDEA.md) and the supplied reference designs. React, TypeScript, Vite, Express, SQLite, pnpm, and Biome.

## Run

Requires Node 22.13+ (Node 24+ recommended) and pnpm 12.19+.

```sh
pnpm install --frozen-lockfile
cp -n .env.example .env # preserve an existing .env
pnpm dev
```

Open **http://localhost:5173**. A separate demo account can be browsed and edited without credentials. Its changes persist across reloads. AI actions in every account require OpenRouter; missing credentials return an error.

## Connect Gmail and OpenRouter

1. Enable the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) and [People API](https://console.cloud.google.com/apis/library/people.googleapis.com) in the same Google Cloud project.
2. Configure an OAuth consent screen. In testing mode, add your Gmail address as a test user.
3. Create an OAuth client of type **Web application**. Register this exact authorized redirect URI:
   `http://localhost:5173/api/auth/google/callback`
4. Fill in `.env`:

   ```dotenv
   GOOGLE_CLIENT_ID=your-client-id
   GOOGLE_CLIENT_SECRET=your-client-secret
   OPENROUTER_API_KEY=your-openrouter-key
   ```

5. Restart `pnpm dev` after changing `.env`, and open **http://localhost:5173**. Use `localhost` throughout sign-in so the callback receives the sign-in cookie. Google requires the redirect URI to match exactly, including the hostname, port, and path. Click the avatar at the bottom of the sidebar → **Add Gmail account** and complete Google's consent flow.
6. Select the connected account and open **Settings → Mailbox → Choose emails**. The first page starts with the most recent unclassified messages. Click a row to select it or use **Select all on page**. Your selections carry across pages, and **Open full mail** previews a message before import. Click **Import selected** to classify them. The mailbox shows import progress when you return to Settings. Connection alone does not import historical mail. After connection, newly arriving mail syncs every 60 seconds while the backend runs. **Sync now** triggers it immediately.

Jev also runs through OpenRouter, so no separate TypeSafe key is needed. The model IDs are configurable in `.env` (`JEV_MODEL`, `CLASSIFICATION_MODEL`, `DRAFT_MODEL`). Defaults follow IDEA.md: Jev, GPT-6 Luna, and GPT-6 Terra. Your OpenRouter account must have access and credit for those models. Environment changes require a server restart.

Google may show an unverified-app notice for your own test OAuth application. Use a project you own and the test account you added. Google controls test-mode token expiry; reconnect the account if offline access expires.

Gmail sign-in requests read-only access to Contacts and Other contacts for sender photos. If you connected before these permissions were added, use **Add Gmail account** and sign in again with the same address to grant them. Unmail matches photos by email address and shows initials when a photo is unavailable. Gmail's public API has no sender-logo or verified-badge field.

**Conversations → Contacts** lists people from open and closed conversations in the selected mailbox. Search by name or email to start a new message in Gmail or see your conversation history, shared projects, and attachments. With read-only Google Contacts access, matching saved contacts also show their alternate emails, organization, job title, phone numbers, and websites.

## Use projects and Drive files

Use **New project** in the sidebar to create a project. On the project's **Overview**, use **Add mail** to tag mail and **Enable Outreach** to show the project's Outreach page. You can also tag mail through **Manage projects** on a case. Tagged mail also appears in its usual mailbox views.

To use Drive files, enable the [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) in the same Google Cloud project. In the **Drive files** section of the project **Overview**, choose **Connect Google Drive** for the selected Gmail account and grant read-only Drive access. Use **Add Drive link** to link a file or folder to the project. In a conversation reply, choose **Attach from project files** and select a file. Google Docs, Sheets, Slides, and Drawings attach as PDFs. **Open in Gmail** saves the reply and its selected files as a draft.

## Edit and try prompts

Open the files in [`prompts/`](prompts/) in any text editor:

- [`jev-triage.json`](prompts/jev-triage.json) contains the first-pass questions and the five category descriptions. Edit the text values and keep the JSON keys.
- [`classify-case.md`](prompts/classify-case.md) instructs the second model how to classify a case and extract its details.
- [`draft-reply.md`](prompts/draft-reply.md) and [`answer-thread.md`](prompts/answer-thread.md) control reply drafting and answers about conversations.
- [`shared-email-rules.md`](prompts/shared-email-rules.md) is prepended to all three Markdown prompts.

Save your edits and run AI again. The server reads the prompt files for each run, so prompt edits take effect without restarting. Existing classifications stay in place until the usual classification or reclassification runs. Missing, empty, or invalid prompt files produce an error when used.

In **All mail**, open a message and choose **Try on this email**. The **Case actions → Try classification** shortcut previews the latest message in that case. Select **Run classification** to see Jev's scores, the suggested category, the case outcome, and whether Gmail's inbox label would be removed. The preview uses OpenRouter and leaves the case and Gmail untouched.

## Implemented

- Overview with category summaries and uncertain-mail review.
- Tasks with deadlines, priority sorting, completion, undo, snoozing, and completed history.
- Grouped Updates with explicit seen/unseen actions and original-email access.
- Tracking with stages, pickup details, explicit resolution, and resolved history.
- Conversations with expanded/collapsed messages, reply drafts, AI refinement, contextual questions, private notes, and case documents.
- Search across messages, case summaries, notes, participants, and identifiers, including closed and Unimportant cases.
- Compact All mail view with visible, editable categories.
- Gmail OAuth, multiple account selection, refresh-token rotation, incremental history sync, bounded backfill, and original attachment downloads.
- Two-stage Jev → LLM classification. Only very confidently Unimportant mail skips LLM extraction; ambiguous classifications appear for manual review. Missing credentials and provider/schema failures stop the action with an error; failed classifications are never saved as review items.
- Deterministic case matching by thread and normalized typed/issuer-scoped identifiers; manual cross-thread merging, related suggestions, and persistent merge undo.
- SQLite persistence, encrypted OAuth tokens, and a durable retry queue for Gmail label writes.
- Settings with mailbox sync and import controls and a development-only DEV tab for local reset.

**Open in Gmail** creates or updates an unsent Gmail draft and opens Gmail for review. The application has no send endpoint. Attachments uploaded in the context panel belong to the case; they are not attached to the Gmail draft.

Category labels use `Unmail/Updates`, `Unmail/Tasks`, `Unmail/Tracking`, `Unmail/Conversations`, `Unmail/Unimportant`, and `Unmail/Review`. Only Unimportant mail loses the `INBOX` label. Reclassification restores mail that Unmail itself archived. Existing archives and Sent messages keep their location. Marking a case seen, completed, or resolved changes its local state; it does not mark Gmail messages read, delete them, or archive important mail.

## Development

```sh
pnpm build       # TypeScript check and production frontend build
pnpm test        # Classification, matching, lifecycle, persistence, and Gmail contract tests
pnpm test:e2e    # Browser workflows and desktop/mobile screenshots
pnpm check       # Biome formatting and lint checks
pnpm format      # Apply Biome formatting and safe fixes
```

`pnpm install` installs the Git hooks through Lefthook. Run `pnpm exec lefthook install` if you need to reinstall them. Before your first push, run `pnpm exec playwright install chromium` to install the browser version pinned by Playwright.

Commits run Biome on staged files and TypeScript checks on staged project source files, using the contents in the Git index. Commit titles start with a recognized imperative verb such as `Add`, `Fix`, or `Update` and end with `(#142)` when an issue applies, as in `Add profile editing (#142)`.

Pushes validate branch names in `username/short-description` form, with hyphens between words. The hook installs locked dependencies in a temporary checkout of each revision being pushed, then runs the full lint, build, unit and integration tests, and browser tests.

In **Settings → DEV**, **Reset local mailbox** clears the selected account's cached messages, classifications/cases (including notes, document associations, and local drafts), thread associations, merge history, queued label writes, and sync state. Automatic sync pauses until you import mail again. The tab and endpoint are available in development. As with document removal, uploaded file bytes remain on disk.

Sync and import validate all required credentials before importing mail or writing labels. A failed run records the reason on the account without advancing its sync cursor or successful-sync time. Messages successfully imported before a later failure remain stored. Fix the credentials or provider problem and retry the remaining messages. AI refinement and chat also fail visibly without `OPENROUTER_API_KEY`, including in the demo.

Browser tests use Playwright's Chromium and an isolated mailbox under `test-results/` with provider credentials disabled.

For the built app, run `pnpm build`, set `APP_ORIGIN` and `GOOGLE_REDIRECT_URI` to `http://127.0.0.1:3001` and `http://127.0.0.1:3001/api/auth/google/callback`, register that redirect in Google, then `pnpm start`. Both API and built frontend are served on port 3001. The Vite development proxy uses port 3001 for the API and port 5173 for the frontend.

### Styling

Shared colors, fonts, and sizing tokens live in [the Tailwind theme](src/styles/theme.css). Keep routine layout and states in the owning React component. Use the existing breakpoint variants in [the CSS entry point](src/styles.css) and keep more involved media queries in the same stylesheet as their feature.

Use `clsx` for conditional classes and CVA for named variants on shared controls. `Button` and `ButtonLink` share the same variants. Components that accept utility overrides pass the caller's `className` last to [`cn`](src/lib/classes.ts). Register custom token names there when they change how `tailwind-merge` groups utilities.

## Code map

```text
src/components/                 Shared interface primitives, account and search dialogs
src/features/                   Category pages and conversation components
src/lib/                        Typed API, app state, navigation, date formatting
src/styles/                     Shared tokens and styles separated by feature
shared/types.ts                 Mail, case, account and API contracts
server/routes/                  OAuth, accounts, cases, documents and AI HTTP routes
server/providers/               Gmail and OpenRouter adapters
server/services/cases.ts        Exact matching, transitions and ingestion
server/services/sync.ts         History sync, backfill and retryable label writes
server/store.ts                 SQLite persistence and token encryption
server/seed.ts                  Isolated reference-design demo mailbox
```

Local runtime data is in `data/` (override with `DATA_DIR`). `.env`, Google OAuth client JSON exports, tokens, uploaded files, SQLite files, and test artifacts are excluded from Git. Keep `data/token.key` with the database when moving it. The server binds to loopback and is intended for one local user; it is not configured for public hosting or multiple users.

Prototype interpretations, tradeoffs, and remaining boundaries are recorded in [DECISIONS.md](DECISIONS.md).

## Provider references

- [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)
- [Gmail incremental synchronization](https://developers.google.com/workspace/gmail/api/guides/sync)
- [Gmail labels and messages](https://developers.google.com/workspace/gmail/api/reference/rest)
- [Jev on OpenRouter](https://openrouter.ai/docs/guides/community/jev)
- [Jev typed request/response examples](https://openrouter.ai/docs/guides/community/jev-tutorial)
- [OpenRouter structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs)
