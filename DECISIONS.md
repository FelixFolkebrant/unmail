# Prototype decisions

These interpretations fill gaps in IDEA.md and the reference images. Decisions explicitly confirmed at the start: build a local prototype, implement real Gmail and OpenRouter connections, and use locally supplied `.env` credentials.

## 1. TypeScript backend and local SQLite

**Decision:** Use Express with TypeScript and Node's built-in SQLite. Keep provider adapters, business services, persistence, routes, and React features separate. Account/case records are typed JSON with indexed thread associations and message IDs.

**Pros:** One language throughout; no database service or native SQLite package to install; persistent, transactional changes; easy local development.

**Cons:** One backend process is the intended deployment. JSON fields offer fewer database-enforced constraints than fully normalized tables.

**Alternatives:** Fastify, PostgreSQL, or an ORM. These add setup and migrations without a current prototype requirement. The provider and store boundaries allow later replacement.

## 2. Incremental polling for local event ingestion

**Decision:** Discover new messages using Gmail History every 60 seconds and on explicit sync. The resulting message events enter an idempotent classification/ingestion pipeline. OAuth connection records a baseline cursor without importing history. Backfill is explicit and capped at 500 requested messages per run. Thread context may cache additional earlier messages. Expired Gmail cursors require a user-triggered backfill.

**Pros:** Runs entirely on the local machine without a public webhook, Google Cloud Pub/Sub deployment, or watch-renewal infrastructure. New mail reopens existing cases and sync failures remain visible.

**Cons:** Up to one polling interval of latency. The backend must be running. This prototype does not implement Gmail push/watch delivery, and backfill scans can be slow on large already-classified mailboxes.

**Alternatives:** Gmail watch → Pub/Sub → authenticated webhook with durable delivery. Prefer this for a hosted or continuously running version.

## 3. Existing Gmail locations are preserved

**Decision:** Apply category labels to classified messages, but preserve already-archived mail and Sent. Remove `INBOX` only for confident or manually chosen Unimportant mail. Record archive intent before the network call and restore mail Unmail previously archived when its category is corrected. Maintain retryable label jobs.

**Pros:** Respects the beta instruction to leave the existing mailbox as it is; supports corrections after failures; avoids moving Sent into the inbox. Important incoming messages remain in the inbox after completion or resolution.

**Cons:** The local mailbox is a classified cache, not a full Gmail mirror. External read/archive/deletion changes are not continuously reconciled. Disconnecting removes the local account cache and revokes access; labels already written in Gmail remain.

**Alternatives:** Force every important historical message into INBOX, or synchronize every Gmail label/read state. The first changes existing organization; the second belongs to full client support.

## 4. Conservative case grouping and reversible merges

**Decision:** Match existing Gmail threads first. Across threads, require an exact normalized identifier with the same type and issuer, and exactly one matching case. Shared entities/topics generate related suggestions only. Otherwise create a separate case. Grouping course notifications, receipts, or repository activity without a strong identifier is manual in this prototype. The demo includes the grouped digests in the reference designs.

**Pros:** Avoids merging unrelated orders or topics. Associations persist. Merge/undo never changes Gmail's original thread structure. Source notes/documents and identifier metadata are restored on undo.

**Cons:** Some live digest groups require manual merging. Merges retain the target's title/category and do not perform another LLM rewrite. Undo runs newest-first to keep nested merges consistent. A restored case retains its pre-merge summary; messages received while merged remain available through their original thread associations.

**Alternatives:** Group all mail from the same sender; fuzzy subject matching; LLM shortlist verification; vector search. Sender/topic similarity is too weak for automatic case association and the latter approaches are deferred in IDEA.md.

## 5. Manual category corrections persist

**Decision:** A manually selected category is sticky for that case on future arrivals. Normal automatically classified cases can change category as new mail changes the next action. New arrivals clear snoozes and reopen completed/resolved/seen cases. Backfilled older messages do not rewind the latest case state.

**Pros:** Preserves explicit corrections and reduces repeated classification mistakes.

**Cons:** A later genuine category transition in a manually corrected case requires another user correction. AI reclassification refreshes extracted information while preserving this manual category.

**Alternatives:** Override manual corrections on each arrival, or add a separate category-lock control. The former loses user intent; the latter adds settings to the prototype.

## 6. Classification thresholds and failure behavior

**Decision:** Ask Jev for category, reply, action, and information probabilities through OpenRouter. Skip generative extraction only when Unimportant has probability ≥0.97 and all three importance indicators are below 0.05. Use the configurable classification model for other mail. LLM confidence below 0.75 or explicit uncertainty creates a review item. Missing credentials and provider/schema failures stop the action with an error; no fallback classification or message is saved. Sync/backfill keep their prior cursor on failure so the failed message can be retried. Required credentials are checked before provider calls and local ingestion. Validate structured responses and accept action URLs only if present in the source email.

**Pros:** Implements the inexpensive first pass, limits automatic archiving, and leaves uncertain mail available for user classification. No separate TypeSafe credentials are necessary.

**Cons:** These thresholds are prototype defaults, not calibrated on this user's inbox. Provider/schema errors require fixing the underlying problem and retrying. Earlier successful imports in a failed batch remain stored. Context is bounded to the latest 12 supplied messages and 10,000 characters per message.

**Alternatives:** Classify everything with the larger model; always trust Jev; silently use keyword rules when providers fail. These either increase cost or obscure uncertainty.

## 7. Drafts stay under user control

**Decision:** Save local editable drafts and use a configurable writing model on request. Open in Gmail creates or updates an unsent Gmail draft for final review. No send or auto-send route exists. New classification preserves an existing user draft while the case remains a conversation.

**Pros:** Supports the designed reply workflow without building the full mail client deferred in IDEA.md. Repeated opens update the existing Gmail draft rather than creating duplicates.

**Cons:** Gmail is required for sending, forwarding, recipients, and draft attachments. Uploads in the context panel are case documents only. The text-size control changes editor display, not outgoing formatting.

**Alternatives:** Send from the prototype or use only a Gmail link without draft creation. The former is outside the agreed scope; the latter discards the drafted response workflow.

## 8. Design extensions and small navigation interpretations

**Decision:** Preserve the reference's narrow rail, muted green palette, spacious white panels, split list/detail category views, and three-pane conversation reader. Extend that visual language to Overview, All mail, account management, and dialogs. Settings has a Mailbox tab for sync and import, plus a development-only DEV tab for local reset. Label the first Tracking tab “All tracking” because the reference includes deliveries, applications, and refunds in that list; include a Resolved tab for retrieval. Completed/seen/done items remain searchable. On phones, conversation reading uses a separate pane; other details stack and scroll into view after selection.

**Pros:** Consistent with the images while giving every basic action a usable destination. No marketing copy or explanatory taglines are added to the product.

**Cons:** Responsive layouts necessarily differ from the desktop-only references. Some controls and history tabs are additions needed to make the state changes reversible and discoverable.

**Alternatives:** Keep the reference's “Deliveries” label for a mixed list, omit resolved history, or force desktop widths on mobile. Each would make the underlying functionality harder to understand or use.

## 9. Local account and document boundaries

**Decision:** Support multiple Gmail accounts for one local owner. Keep `.env` server-side, encrypt OAuth tokens at rest with a local AES-GCM key, bind to loopback, and reject cross-origin API requests. Persist notes and uploaded documents per case. Uploaded files are capped at 5 MB, kept outside the static web root, and served as downloads. Removing a document hides its association but keeps its bytes for reversible merge snapshots. Uploaded documents are not parsed or sent to AI.

**Pros:** Low setup cost; real account switching; no credentials in client bundles; private case context works offline.

**Cons:** This is not multi-user authentication or a public deployment configuration. Local database/message/file contents are not encrypted; token encryption protects tokens only. File cleanup and document indexing are later work. AI context chat currently answers each question from the case's cached messages, rather than maintaining a persistent conversational memory.

**Alternatives:** OS keychain token storage, a hosted secret store, separate user sessions, object storage, and document retrieval. These become relevant beyond the local prototype.

## 10. Demo and verification boundary

**Decision:** Seed an isolated demo account from the supplied screens so local browsing and editing can be exercised without importing real mail. AI actions always use OpenRouter, including in the demo, and require its API key. A development-only, per-account reset clears cached mail and case state while retaining the account and tokens; incremental polling pauses until a fresh backfill establishes a cursor. Automated browser tests run against a separate temporary database with provider credentials disabled.

**Pros:** The design and stateful prototype are immediately reviewable. Tests cannot accidentally touch Gmail.

**Cons:** Passing mocked provider contracts and demo workflows does not establish that the user's OAuth project, OpenRouter account, model access, or real mailbox extraction works. Those require configured credentials and a completed Gmail consent flow.

**Alternatives:** Require credentials before displaying any UI, or mock the same providers for live accounts. Both would hinder an honest, testable prototype.
