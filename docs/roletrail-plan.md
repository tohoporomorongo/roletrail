# Roletrail — product and architecture proposal

**Promise** — Tell the assistant what happened. See the timeline, CV and next step for every application.

[Interactive concept](http://127.0.0.1:4317/?demo) · [Visual reference](https://demo.nellavio.com/analytics)

Run `npm run dev:roletrail` from the repository root. Build the standalone preview with `npm run build:roletrail`. The [React and Material UI concept](../web/src/roletrail) has a `?demo` mode with illustrative English data, a scripted chat and in-memory updates. The demo explores layout and interaction only. For dictation, the browser may send audio to its recognition service. Roletrail only receives the text and never stores audio. The demo does not read links, store files, authenticate, bill or call a model. The working name needs domain and trademark checks.

The [original static mockup](./roletrail.html) is retained for comparison. Use the React preview for current interactions.

## Customer journey and requirements

1. A job seeker signs up, verifies their email, sets time zone and chooses weekly, monthly or yearly renewal. Start with one feature set, three billing intervals. Show full recurring price, renewal date and cancellation terms before checkout. Set prices after measuring AI and transcription costs.
2. The first screen invites the user to add a job link, paste a description or fill a short form. The shared sample catalog stays separate from personal records. Never import the 30 sample jobs, bookmarks or shared resume into new accounts automatically.
3. A message such as “Applied to Kite Labs yesterday with Backend v3, waiting for HR” creates a dated application. Store the original link and a snapshot of available fields. Ask for company and role if extraction fails. A job board login, deleted link or missing CV must not block manual entry. A repeated URL suggests the existing application and allows a distinct reapplication.
4. Attach a PDF or select a saved CV version. A new upload creates a new immutable version. The application opens the exact submitted PDF even after a newer version is uploaded. Allow explicit correction with history.
5. User selects a row, pastes a URL or names a company and role. Resolve only within the signed-in account. If two rows match, present both and wait. A bare “this one” needs a selected row. Never choose silently from ambiguous candidates.
6. For voice, show a recording indicator, stop, discard and editable transcript. Use the same command flow as text. Discard raw audio after transcription. For ambiguous, destructive or bulk changes require explicit confirmation. Keep single, unambiguous reversible updates immediate with a before/after receipt and Undo.
7. A user can manually correct the record and dates during an AI outage. Deleting an account removes access and initiates removal of stored files and messages. Define retention and export rules before launch.

## UI and React structure

Use a graphite canvas, restrained mint accent, blue activity bars and labeled stage colors. Compact top navigation keeps space for a persistent right-hand chat. The selected company and role remain visible above the composer. On narrow screens, use a chat sheet and return to the same selected card and scroll position.

| Screen | User action |
| --- | --- |
| Overview | Select period, inspect counts, upcoming interviews and recent applications. Select a KPI to open the filtered list. |
| Applications | Search by company or role, filter by stage, outcome, CV and date. Add manually. Show company, linked title, applied date, CV, stage, outcome and next action. |
| Application detail | Open external posting, stored description and CV. Edit fields, add an interview or note and inspect the timeline. |
| Resumes | Upload, preview, download and archive versions. Show linked applications and outcome counts per version. |
| Analytics | Switch between monthly activity and application cohorts. Drill into the rows behind any count. |
| Settings → AI connection | Select OpenAI or Anthropic, connect a personal account, choose a supported model and disconnect. |
| Account | Sign in, choose interval, manage subscription, see usage, export data and request deletion. |

Keep the React shell and chat mounted across authenticated routes. Use React Router for navigation, URL search params for filters, TanStack Query for server state and Recharts for charts. Extend web/src/features with settings, auth, applications, resumes, analytics and billing. Retain chat and jobs. Keep HTTP, accessible UI primitives and design tokens in shared. Replace the global resume integration with authenticated versions. Render loading, empty, error and stale states. Never display sample data in a real empty account.

## Settings and user-funded AI

[Open the interactive settings concept](http://127.0.0.1:4317/?demo#settings). It accepts synthetic credentials only. Reset or refresh clears all demo state.

**Commercial rule.** Weekly, monthly and yearly plans pay for Roletrail features. Model usage is billed to the connected provider account. AI is optional. No platform key, shared client, implicit provider switch or automatic paid fallback is allowed for any user operation, including retries, tool loops, CV comparison and voice. Manual tracking and SQL analytics remain available without a connection.

**Connection flow**

1. Choose OpenAI (GPT) or Anthropic (Claude). Offer only models on the server's tested capability list that the account can use. Use medium effort for supported models. Keep it read-only. Refresh the catalog independently of the UI. Examples in the prototype are illustrative.
2. Connect through a provider-approved method. Show the account, model and billing responsibility before any test that costs money. Validate access without submitting user content. Keep the current connection intact until its replacement succeeds. Cancel discards drafts. Settings reads return masked metadata only.
3. Show the active provider and model in chat. Pin each turn to one owner and connection version. Switch providers in a new conversation, without forwarding previous history or attachments. Keep earlier chats accessible under the original provider. Disclose which provider receives CV content.
4. On missing or revoked access, incompatible model, quota exhaustion or outage, explain the issue and link to Settings. Do not retry authorization or billing errors. Disconnect blocks new calls, cancels pending work, invalidates cached references and deletes the saved credential. Tell users separately how to revoke it at their provider.
5. Use browser speech recognition or keyboard dictation by default. A future paid transcription integration requires explicit opt-in. Never route Claude users' recordings to OpenAI automatically.

**Deployment decision.** For a self-hosted installation, configure the user's own credential in their own backend secret store. For hosted SaaS, verify each provider's terms and approved delegated or user-controlled connection options before enabling it. Do not collect raw third-party keys by default. [OpenAI Services Agreement](https://openai.com/policies/services-agreement/) restricts third-party API key transfers. If no authorized connection is available, leave the provider disabled in hosted mode. No browser storage, client bundle, telemetry or chat history may contain secrets.

**Boundaries.** The authenticated API owns the settings and connection lifecycle. Store user ID, provider, model ID, opaque credential reference, status, revision and validation time. Enforce one active connection per owner. Pass a short-lived, scoped reference over authenticated internal transport. AI resolves the approved credential per request and routes through OpenAI or Anthropic adapters. Replace the current global OpenAI client and MODEL default before onboarding users. Normalize SSE, tool calls, structured results, cancellation and errors. Validate model compatibility with [OpenAI's model catalog](https://developers.openai.com/api/docs/models) and [Anthropic's effort guide](https://platform.claude.com/docs/en/build-with-claude/effort).

**Proposed routes.** GET /api/ai/models, GET /api/me/ai-connection, POST /api/me/ai-connection/verify, PUT /api/me/ai-connection and DELETE /api/me/ai-connection. Never trust a client-supplied owner, credential reference or provider endpoint.

**Release checks.** Two simultaneous users must never share credentials or limits. Test provider changes mid-stream, canceled replacement, invalid keys, deleted credentials, unsupported models, duplicate actions and isolation of past transcripts. Assert zero platform-funded calls for every failure path.

## Two-service architecture

- **NestJS API** owns identity, sessions, authorization, plans, quotas, application records, timeline, files, conversations and analytics. Serve React and preserve the existing public chat endpoint. Derive the owner from the authenticated session on every read and write. Maintain a secure HTTP-only session cookie, CSRF protection and server-side session revocation. Keep the existing Redis cache for public job cards. Never cache private records under public keys.
- **NestJS AI** runs transcription, extraction, existing vacancy search, CV comparison and structured intent parsing. It receives only the relevant context through the API. It has no database credentials, payment access or direct write tools. The API validates the plan and executes authorized commands using the same application service as manual changes. Use authenticated service traffic and per-request deadlines.
- **Storage** — PostgreSQL for business records, private S3-compatible storage for PDF files, Redis for short-lived sessions, throttling and existing cache. Use migrations, backup and restore tests. Keep existing Compose, Nginx, Kubernetes and CI. Add a private object store for local development. No additional business microservice required.
- **Payments** — hosted checkout and customer portal with a provider supporting the chosen intervals. Process signed webhook events once, reconcile subscription state, support cancellation at period end and payment recovery. After expiry preserve read/export access and gate new AI use. Never unlock access on a browser redirect alone.
- **URL and file safety** — store the link immediately. Restrict optional server retrieval to supported public HTTPS sources with destination validation, redirect checks, network isolation, size and time limits. Treat fetched text as untrusted data. Never send cookies to job boards. Validate PDF content, scan uploads, use private keys and short-lived owner-checked preview links. Keep CV text, audio and sensitive URLs out of logs.

## Data model

| Entity | Essential fields |
| --- | --- |
| users, sessions | user ID, verified identity, time zone, active sessions |
| subscriptions, billing_events, usage | owner, provider IDs, interval, status, paid-through date, unique provider event ID, usage period |
| resumes, resume_versions | owner, label, version number, private object key, checksum, created time |
| applications | owner, optional catalog ID, original and normalized URL, company, role, description snapshot, applied time, resume version, stage, outcome, next action, version |
| application_events | owner, application, event type, previous and new values, occurred time, recorded time, source, message ID, command ID, corrected event ID |
| conversations, messages | owner, selected application, role, content, attachments, request ID, timestamp |

Keep stage and outcome independent. Stages include Applied, HR, Technical, Final and Offer. Outcomes include Active, Rejected, Withdrawn, Accepted and Declined. An unanswered application remains active until explicitly closed. Track interview scheduling, completion and pass/fail separately. “Waiting for HR” is not a completed HR interview. Allow skipped or repeated interviews. Record offer receipt independently of later acceptance or refusal.

Use owner-scoped foreign keys, indexes on (owner, applied_at), (owner, outcome, stage), (owner, normalized_url) and (application_id, occurred_at). Enforce uniqueness on (owner, command_id). Store UTC timestamps and report in the account time zone. Keep application and event writes in one transaction using the existing optimistic version pattern. A stale edit returns 409 and asks for a refresh. Undo appends a compensating event and checks the current version. Corrections must supersede erroneous events in reports.

## API and assistant flow

| Endpoint | Responsibility |
| --- | --- |
| POST /api/auth/register, /login, /logout | Account and session lifecycle under /api/auth |
| GET, POST /api/applications | Owner-scoped filters, pagination and creation |
| GET, PATCH /api/applications/{id} | Detail, manual changes and expected version |
| GET, POST /api/applications/{id}/events | History and dated changes |
| POST /api/applications/{id}/events/{eventId}/undo | Version-checked correction |
| GET, POST /api/resumes and GET /api/resumes/{id}/versions/{version}/preview | Private CV library |
| POST /api/transcriptions, POST /api/chat | Editable text, message ID, selected application, uploaded version IDs |
| GET /api/analytics | Period, time zone, grouping and filters |
| POST /api/billing/checkout, /portal, /webhook | Subscription lifecycle under /api/billing |

Example — selected application Kite Labs, version 4. “I failed the technical interview yesterday.” The model returns a proposed rejection at Technical with the effective date. The API validates ownership, date, transition, expected version and message identity. It commits version 5 and its event, then emits application.updated over SSE. React invalidates the detail, list and analytics queries and offers Undo. A network retry returns the same receipt. If the stream disconnects after commit, reload by request ID. Never announce a successful change before commit.

## Metric definitions

- **Cohort view** selects distinct applications by application date. The prototype shows current outcomes for that group. Count active, rejected, withdrawn, accepted and declined separately. Offer received is a milestone and may overlap with outcomes. Provide counts and denominators.
- **Activity view** groups actual events by occurrence date. A February application rejected in March belongs to February’s cohort and March’s rejection activity. Backdated events use the reported time. Corrected events must not double count.
- **Stage losses** count distinct applications rejected at each stage. Exclude withdrawals, open cases and silence. For pass rates use passed / (passed + failed) for decided interviews at that stage. Label repeat attempts and pending decisions separately. Display a dash for a zero denominator.
- **CV comparison** shows applications, responses, interviews and offers per submitted version with sample sizes. Avoid causal claims from low-volume comparisons. PostgreSQL computes metrics. AI can summarize validated aggregates.

## Delivery order and acceptance

**Status, 29 December 2026.**

- Step 1 is done: accounts, sessions, PDF resumes, manual applications.
- Step 2 is done for self-hosted use: versioned changes, Undo, repeated links, provider adapters, settings and the text assistant. Users connect their own Anthropic key, stored encrypted. OpenAI keys from users stay disabled because its Services Agreement forbids transferring keys to third parties. Server keys work only for the account in `AI_OWNER_EMAIL`. Before launch, confirm the setup with both providers and look into Anthropic's linked billing beta, which needs no key. Replies are plain JSON, not SSE. PDFs can be attached in chat, and a shared token authenticates the API to the AI service. Still open: live checks with real provider keys.
- Step 3 is done: the overview, filters, resume comparison, interview schedule and pass rates read real data. Counts link to the rows behind them.
- Step 4 has browser dictation, cancellation and editable drafts. Simulated speech tests cover permission denial, closing the sheet, late transcripts and corrections. Check real microphones on target browsers before launch.
- Step 5: email confirmation, password reset, S3-compatible storage, data export and account deletion are done. Email and storage need production credentials. The [subscription sandbox](roletrail-billing.md) has local tests with a simulated Paddle API. Dedicated mode isolates legacy routes and limits registration. PDF scanning has a simulated clamd test. A synthetic PostgreSQL dump and restore drill passes. On-demand and scheduled reconciliation are covered locally. Real sandbox verification, production billing, real scanner checks and production backup rehearsals remain.

Sessions are in PostgreSQL because the existing Redis evicts keys and keeps nothing after a restart.


1. **Vertical slice** — register two test accounts, upload a PDF, create an application manually and reload it. Ensure account B cannot access A’s rows, events or file previews. Use a test entitlement.
2. **Settings and text assistant** — implement user-funded connections and provider adapters before enabling AI. Support a link plus CV, clarification, stage updates and Undo. Test duplicate delivery, ambiguous employers, stale writes and unavailable AI.
3. **Dashboard** — replace demo data with API queries. Verify that counts reconcile with filtered rows, including an application crossing a month boundary and a corrected rejection.
4. **Voice** — record, transcribe, edit, confirm and reuse the same commands. Test microphone denial, cancellation and a misheard company.
5. **Paid beta** — add checkout after registration, all three intervals, signed webhook processing, quotas, cancellation and recovery. Test duplicate events, failed payment and read-only expiry in sandbox before accepting money.

Defer automatic job submissions, inbox synchronization, calendar integrations and advanced recommendations. Validate adoption by measuring time to first tracked application, weekly return rate, correction rate and model cost per active account.
