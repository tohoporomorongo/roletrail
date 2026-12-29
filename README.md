# Roletrail

Track job applications, resume versions and interviews. Review your progress and update applications through chat or voice dictation. The React workspace talks to two NestJS services through one public API.

## Personal deployment

Build a source bundle with `bash infra/package-personal.sh` and follow the [single-owner deployment guide](docs/personal.md). The bundle is in `.artifacts/roletrail-personal.tar.gz`. This configuration uses one private server, an SSH tunnel and PostgreSQL for both data and PDFs.

## Monitoring

Run `npm run monitor` for a local health summary. The personal server supports an optional Prometheus and Grafana stack with `bash infra/personal.sh monitor`. See the [monitoring guide](docs/monitoring.md) for setup, alert rules and log correlation.

## Quick start

Use Node.js 22.22+ and Docker Compose. Run commands from the repository root.

```sh
npm ci
cp -n .env.example .env
```

Set `CAREER_DB_PASSWORD` in the root `.env` before starting PostgreSQL. Set `OPENAI_API_KEY` and `MODEL` to use chat and resume comparisons. Choose a model that supports the Responses API, streaming, function calls and structured outputs. Never put server credentials in the web workspace or Vite variables.

```sh
npm run roletrail
```

Use [Roletrail with hot reload](http://127.0.0.1:4317/). To serve compiled assets instead, stop this command and run `npm run dev`. Open [Roletrail](http://127.0.0.1:3000/roletrail/) or the [vacancy explorer](http://127.0.0.1:3000/). The dev command builds React and watches both NestJS services. For React hot reload run `npm run dev:web` in another terminal and use [Vite](http://127.0.0.1:5173). Its dev proxy sends API requests to port 3000.

- `npm start` builds all three workspaces and starts both compiled NestJS servers.
- `npm run build` compiles the services into `services/api/dist` and `services/ai/dist` and bundles the UI in `web/dist`.
- `npm run api` starts the API from TypeScript and serves the last UI build.
- `npm run ai` starts the AI service on loopback port 8000. Run this alongside `npm run api` for chat and comparisons.

For custom local ports, set `PORT` and `API_URL` together for the API, or `AI_PORT` and `AI_URL` together for AI. If you change the API port, update the [Vite proxy](web/vite.config.ts) as well.

## Docker Compose

Set `AI_SERVICE_TOKEN` in .env, for example with `openssl rand -hex 32`. After initializing the database, run

```sh
docker compose up -d --build --wait
docker compose ps
curl http://127.0.0.1:3001/health
```

Open [the containerized app](http://127.0.0.1:3001). The [API image](services/api/Dockerfile) serves the React build. The [AI image](services/ai/Dockerfile) contains the prompts and OpenAI SDK. Both run as the node user. Only the API publishes an application port. Compose mounts the resume read-only and supplies credentials at runtime. The local and containerized servers share PostgreSQL and Redis.

Use `DOCKER_API_PORT` to change the published port. Run `docker compose logs -f api ai` for logs or `docker compose stop api ai` to stop the application while keeping PostgreSQL and Redis running.

## Architecture

```text
Browser (React)  ->  API (NestJS)  ->  PostgreSQL, Redis, resume.md
                         |
                         +----->  AI (NestJS)  ->  OpenAI
                         ^          |
                         +----------+  read job cards or resume via HTTP
```

The API forwards only `POST /api/chat` and `POST /api/vacancies/analyze` to the internal AI service. Chat streams through the API without buffering. Stopping generation cancels the upstream request. AI reads filtered job cards through `GET /api/vacancies` and requests `GET /api/resume` for analysis. Only API receives database credentials in Compose and Kubernetes. Only AI receives the OpenAI key. An AI outage leaves job browsing and resume access available.

| Path | Responsibility |
| --- | --- |
| [app](web/src/app) | Workspace layout and navigation |
| [features](web/src/features) | Jobs, chat and resume components, styles and feature logic |
| [shared](web/src/shared) | Browser HTTP client and resource loading hook |
| [services/api/src/server.ts](services/api/src/server.ts) | NestJS modules, health checks, static assets and HTTP errors |
| [vacancies](services/api/src/vacancies) | Controllers, PostgreSQL queries, optimistic locking, Redis and job cards |
| [auth](services/api/src/auth) | Roletrail accounts, password hashing, sessions and same-origin checks |
| [resumes](services/api/src/resumes) | Private PDF versions of each account |
| [applications](services/api/src/applications) | Private applications, versioned commands, history and undo |
| [interviews](services/api/src/interviews) | Interview schedule and results |
| [storage](services/api/src/storage) | PDF files in S3, cleanup and migration |
| [mail](services/api/src/mail) | SMTP delivery |
| [account](services/api/src/account) | Data export and account deletion |
| [analytics](services/api/src/analytics) | Roletrail reports computed in PostgreSQL |
| [ai](services/api/src/ai) | Roletrail assistant, provider settings and command execution |
| [resume](services/api/src/resume) | Read the shared Markdown resume |
| [assistant](services/api/src/assistant) | HTTP client and streaming gateway to AI |
| [chat](services/ai/src/chat) | Responses API, tool loop, vacancy search and SSE |
| [intents](services/ai/src/intents) | OpenAI and Anthropic adapters that turn a message into one structured command |
| [analysis](services/ai/src/analysis) | Resume comparison and structured output |
| [shared providers](services/ai/src/shared) | OpenAI client and catalog HTTP adapter |
| [infra](infra) | Database schema and local Kubernetes manifests |

### Chat and resume analysis

Filter jobs by text or work format. Saved job IDs stay in local storage on this browser. Select a job to reveal the description and actions. **Discuss in chat** prepares an editable draft. **Compare with resume** sends the posting and the saved resume to OpenAI for a structured assessment. The score, skills, strengths and gaps are displayed on the card.

The browser sends the conversation history to `POST /api/chat` and reads server-sent events of type `text`, `error` and `done`. **Attach resume** includes the resume in the next message and subsequent conversation history sent to the model. **New chat** or a reload clears that history. Prompt cards prepare editable drafts. It sends matching cards back to the model. It has no resume or notes tool.

Try “Find remote Node.js jobs starting at A$130,000 per year.” The agent has five steps with 1,024 output tokens each. The fifth step is reserved for the final answer. Two retries are shared across steps for transient failures opening the stream. The chat deadline is 30 seconds. A partial stream is never replayed.

Edit [chat.md](services/ai/prompts/chat.md) and [analysis.md](services/ai/prompts/analysis.md) to change instructions. Restart the AI service or rebuild its image after editing prompts.

## Development and CI

Use `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` and `npm run build`. Run `TEST_POSTGRES=1 TEST_REDIS=1 npm test` with the local data services to include integration tests. Tests mock the model and require no OpenAI key.

Run `npm run lint:fix` from the repository root to apply ESLint fixes and format the workspaces with Prettier. The [ESLint configuration](eslint.config.mjs) separates control flow, methods and declaration groups with blank lines. It also checks React Hooks and flags unused variables and explicit `any`.

GitHub Actions runs six workflows on pushes to `main`, `feature/**`, `fix/**` and `chore/**` and on pull requests targeting `main`.

- [Lint](.github/workflows/lint.yml) checks ESLint rules without modifying files.
- [Formatting](.github/workflows/format.yml) checks all three workspaces with Prettier.
- [Typecheck](.github/workflows/typecheck.yml) checks backend and frontend TypeScript.
- [Tests](.github/workflows/tests.yml) runs NestJS tests with disposable PostgreSQL and Redis services and React tests with Vitest.
- [Build](.github/workflows/build.yml) compiles all three workspaces.
- [Docker](.github/workflows/docker.yml) builds each service image in its own job without publishing.

## Local Kubernetes with kind

The scripts default to a cluster named `roletrail`. To reuse an existing cluster, set `KIND_CLUSTER` to its name, skip cluster creation and use the corresponding kubectl context. The PostgreSQL database name stays unchanged to preserve existing installations.

On macOS, use Docker Desktop, kind, kubectl and Node.js 22+. Keep the seeded Compose database running. The local and cluster API instances write to the same PostgreSQL instance via port 5432. From the repository root, create the cluster once:

```sh
docker compose up -d --wait db redis
kind create cluster --name roletrail --config infra/k8s/kind.yaml --wait 120s
bash infra/k8s/metrics.sh
```

Build and deploy after code changes:

```sh
docker compose build api ai
bash infra/k8s/deploy.sh
kubectl --context kind-roletrail get pods,services
curl http://127.0.0.1:3002/health
curl 'http://127.0.0.1:3002/api/vacancies?city=Sydney'
```

The script loads both local images into kind, copies the resume into a ConfigMap and creates separate database and OpenAI Secrets. Rerun it after changing the resume or credentials. The cluster retains these values until removed.

The AI service uses a separate ClusterIP and one replica. Its health check verifies the process without calling OpenAI. The API liveness probe calls `/live` to check the HTTP process. Readiness uses `/health` to verify PostgreSQL access before routing traffic. Rebuild the image before applying a manifest that introduces a new probe.

Watch an update with `kubectl --context kind-roletrail get pods -l app=api -w`. Use distinct image tags for releases and keep both images in kind. A rollback restores the previous pod template, so reusing a tag can cause the same code to run again.

### Local Nginx gateway

[localhost:3002](http://127.0.0.1:3002) maps to NodePort 30002 on the `api` Service. Nginx listens on port 8080 and routes browser requests to NestJS. The [Nginx configuration](infra/k8s/nginx.conf) discovers ready Node.js pods through the headless `api-headless` Service and uses round robin. DNS updates take a few seconds. Response buffering is off for streaming chat.

The local Kubernetes deployment sets `POD_NAME` from pod metadata. Inspect the `X-API-Pod` response header in Postman or run the following while multiple replicas are ready:

```sh
for i in {1..12}; do
  curl -fsS -D - -o /dev/null 'http://127.0.0.1:3002/api/vacancies?city=Sydney' | grep -i '^x-api-pod:'
done
```

At idle, one replica is expected. Run the load test below in a second terminal to see more pods. After changing the Nginx configuration, rerun the deploy script to refresh the ConfigMap and reload the proxy.

### CPU autoscaling

The [API autoscaler](infra/k8s/hpa.yaml) manages 1–5 replicas. Its target is 60% of the 50m CPU request, averaging 30m per pod. Scale-down uses a 30-second stabilization window for local testing. Metric sampling and controller checks add time.

Run `kubectl --context kind-roletrail get hpa api -w` in one terminal. In another, run `node infra/k8s/load.mjs` for one minute of local vacancy reads. Watch the replica count after the test ends. Use `kubectl --context kind-roletrail describe hpa api` for scaling events and `kubectl --context kind-roletrail top pods` for current usage.

The Metrics Server setup is specific to this single-node kind cluster. It trusts the local kubelet certificate and connects by node hostname. Rerun `bash infra/k8s/metrics.sh` if the node IP or certificate changes.

To remove this local cluster and its resources, run `kind delete cluster --name roletrail`. Compose and its database volume stay in place.

## Local PostgreSQL

Set CAREER_DB_PASSWORD in the root .env before the first start. With Docker running, run these commands from the repository root.

```sh
docker compose up -d --wait db
docker compose ps
npm run db:seed
```

The seed command creates the table and imports data/vacancies.json only if the table is empty. Run this once for a new database. The API uses PostgreSQL for normal operation.

In DBeaver use PostgreSQL at 127.0.0.1 on port 5432, database career_assistant, user career and the password from CAREER_DB_PASSWORD. The image initializes credentials on first startup. Changing .env alone will not change an existing database password.

Run `docker compose stop db` to stop PostgreSQL and keep the data in the named volume.

## Redis vacancy cache

Start the project cache with `docker compose up -d --wait redis`. Local Node.js uses `redis://127.0.0.1:6380` by default. Compose and kind set `REDIS_URL` to reach the same instance. Redis is limited to 64 MB of cache data and runs without persistence. Use Redis 8.4 or newer for conditional writes.

Only `GET /api/vacancies/:id` uses cache-aside. An uncached row comes from PostgreSQL (`X-Cache: MISS`). Further reads can reuse it for 60 seconds (`HIT`). Successful API updates and deletes invalidate the key. On simultaneous misses, one reader claims a five-second token with `SET NX`. Other readers retry Redis with increasing delays and jitter for roughly 350 ms. The owner fills the cache only if the token still matches. This prevents a slow read from overwriting an invalidation. The owner releases its token on a missing row or query error. If Redis is unavailable or the wait budget expires, readers fall back to PostgreSQL (`BYPASS`). Direct SQL edits or failed invalidation can leave stale data until expiry.

With Compose and kind running, compare these responses and inspect the remaining TTL:

```sh
curl -sS -D - -o /dev/null http://127.0.0.1:3002/api/vacancies/1
curl -sS -D - -o /dev/null http://127.0.0.1:3001/api/vacancies/1
docker compose exec redis redis-cli TTL career:vacancy:1
```

Use `TEST_POSTGRES=1 TEST_REDIS=1 npm test` to check cache hits and invalidation during CRUD.

## Roletrail

Roletrail tracks job applications, resume versions and progress. See the [roadmap](docs/roletrail-plan.md). With Docker running, start everything with one command:

```sh
npm run roletrail
```

It installs packages, adds missing internal secrets to .env, starts PostgreSQL and Redis, updates the tables, then runs the API, the AI service and the UI. Open [Roletrail](http://127.0.0.1:4317) and create an account. The [demo](http://127.0.0.1:4317/?demo) uses sample data only. After `npm run build` the API also serves the UI at [/roletrail/](http://127.0.0.1:3000/roletrail/).

Safari ignores `Secure` cookies on local HTTP. Set `COOKIE_SECURE=false` in the root .env there.

In Overview switch the activity chart between applications by submission date and rejections by event date. Selecting a month opens matching records in the account time zone. Undo removes corrected rejections from the chart and its linked list.

### Subscription sandbox

Local development runs with billing off. The optional [Paddle sandbox](docs/roletrail-billing.md) adds three billing intervals, server-enforced access, an assistant quota and a customer portal in Settings. Only test payments are supported.

### Assistant

The assistant turns messages such as “Failed the technical interview at Kite Labs yesterday” into the same commands as the forms. Each user connects their own provider key under Settings and pays the provider directly. Without a key everything still works manually.

- The API checks a key by reading model metadata, which is free and sends no user content. It then stores the key encrypted with `AI_KEYS_SECRET` (AES-256-GCM, bound to the account and provider). Settings show only the last four characters.
- `AI_USER_KEY_PROVIDERS` lists the providers that accept users' keys. The default is Anthropic. [OpenAI's Services Agreement](https://openai.com/policies/services-agreement/) forbids transferring API keys to third parties, so get its approval before adding OpenAI on a public server.
- Optionally, `AI_OWNER_EMAIL` lets the person who runs the server use `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` from .env in their own account. Nobody else can spend these keys.

When the assistant lacks a role or company, **Complete application** opens a prefilled form. The assistant matches a pasted job link against the original user's own applications without fetching the site. If several applications share that link it asks you to choose. Change a stored URL in Edit.

Attach a PDF in the chat to save it as a resume and link it to the application you describe. The provider receives the message, the selected application (company, role, stage and outcome) and resume names. It never receives PDFs, other applications or earlier messages. There is no fallback to another provider or model. Prompts are in [intent.md](services/ai/prompts/intent.md).

### API

| Method | Path | Result |
| --- | --- | --- |
| POST | /api/auth/register, /login, /logout | Account and session. Ten failed sign-ins pause an email for 15 minutes |
| GET | /api/auth/me | Current account |
| POST | /api/auth/verify, /verify/resend | Confirm the email with a code or request another one |
| POST | /api/auth/reset/request, /reset | Email a code, then set a new password. The first answer never reveals whether an account exists |
| GET, POST | /api/resumes | List or upload a PDF as multipart fields `label` and `file` |
| PATCH | /api/resumes/{id} | Set `archived` to true or false. Existing application links and immutable PDF previews remain available |
| POST | /api/resumes/{id}/versions | Next version. Earlier versions never change |
| GET | /api/resumes/{id}/versions/{version}/preview | The exact PDF |
| GET | /api/applications | Filters include `search`, `stage`, `outcome`, `resumeVersionId`, `from`, `to`, `rejectedIn` (YYYY-MM), `limit` and `offset` |
| POST | /api/applications | 201, or 409 with `existingId` for a repeated link. Send `allowDuplicate` to reapply |
| GET, PATCH | /api/applications/{id} | Read or change. PATCH takes `version`, `changes`, optional `occurredAt` and `commandId` |
| GET | /api/applications/{id}/events | Timeline |
| POST | /api/applications/{id}/events/{eventId}/undo | Restores the previous values with a compensating event |
| GET, POST | /api/applications/{id}/interviews | List or schedule. Takes `stage`, `scheduledAt` and `note` |
| PUT, DELETE | /api/interviews/{id} | Reschedule, record a result or remove. PUT takes `version` |
| GET | /api/interviews/upcoming | Next pending interviews of active applications |
| PATCH | /api/me | Save a named time zone for reports, chat and interviews |
| GET | /api/me/export | Account records in JSON with authenticated PDF links |
| GET | /api/me/export.zip | Portable ZIP with roletrail.json and every PDF version, including archived ones |
| DELETE | /api/me | Deletes the account and all its data. Takes `password` |
| GET | /api/analytics?months=3, 6 or 12 | Cohort, monthly activity, interview pass rates and resume comparison |
| GET | /api/ai/models | Models for this account |
| GET, PUT, DELETE | /api/me/ai-connection | Selected provider, model and optional `key`. Reads return only `keyHint` |
| GET, POST | /api/assistant/messages | History, or run one message |

Every query filters by the account from the session. Records of another account return 404. A stale `version` returns 409. Repeating a `commandId` or assistant `requestId` returns the first result without a second change or model call. Undo refuses to overwrite a newer change of the same field, and undone events no longer count in reports.

Sessions last 30 days in PostgreSQL, which stores only token digests.

Use **Download ZIP with PDFs** before deleting an account. The JSON-only download contains links that require a live session. ZIP streams one checked PDF at a time and uses relative paths based on version IDs. It uses ZIP32, so keep archives below 4 GiB and 65,534 PDFs. Keep downloaded data private.

### Try email locally

With Docker running, dependencies installed and the local database password in `.env`, run `npm run roletrail:mail`. Open [the email demo](http://127.0.0.1:3010/roletrail/) and [the Mailpit inbox](http://127.0.0.1:8025/) in separate tabs. Register with a made-up address such as `alex@example.test`. Copy the eight-digit code from Mailpit, confirm, sign out and try **Forgot password?**. After one minute you can request another code. Only the newest code works.

This command runs the built UI with a separate local API, a dedicated PostgreSQL schema (`roletrail_mail_demo`), a distinct cookie and Redis database 14. Demo accounts persist across restarts. AI, billing and external storage are disabled. The [Mailpit container](https://mailpit.axllent.org/docs/install/docker/) listens locally on ports 1025 and 8025. Anyone with local inbox access can see the test codes. Use only disposable credentials. Never route normal account mail to this inbox or expose it on the network.

Stop the demo with Ctrl+C, then run `docker compose stop mailpit`. The usual app on port 4317 keeps its own accounts and SMTP configuration.

### Try S3 storage locally

Run `npm run roletrail:storage` with the same prerequisites as the email demo. Open [the storage demo](http://127.0.0.1:3020/roletrail/), register a disposable account and get the code from [Mailpit](http://127.0.0.1:8025/). Under Resumes, upload a synthetic PDF and open the preview. This local demo has no antivirus scanner. Do not upload sensitive files or expose these ports.

The [SeaweedFS](https://github.com/seaweedfs/seaweedfs) S3 endpoint on 127.0.0.1:8333 uses a persistent Docker volume and the private bucket `roletrail-local`. Credentials are generated once in the ignored file `.env.storage`. Keep them local. The API uses a separate cookie, Redis database 13 and PostgreSQL schema `roletrail_storage_demo`. The regular app and the email demo keep their own data. To stop only storage after Ctrl+C, run `docker compose -f compose.yaml -f infra/compose.storage.yaml stop storage`.

For an external bucket, back up the database and verify bucket access first. The migration reads each upload back and compares the bytes before removing its database copy. An error leaves the current original intact. Previously transferred versions still require access to the same bucket. Never point an existing workspace at an empty replacement bucket.

### Email, files and service access

All settings go in the root .env. See [.env.example](.env.example).

For an external mail provider, use its authenticated SMTP URL and a verified sender address in `MAIL_FROM`. Run `npm run mail:check` to test connectivity and authentication without sending mail. Restart the API and confirm delivery to a controlled mailbox before enabling public registration. A successful connection alone does not establish sender approval or inbox delivery.

- **Email.** Set `SMTP_URL` and `MAIL_FROM` to require email confirmation and enable password reset. Codes have 8 digits, work for 15 minutes and allow five guesses. A reset ends every session. Existing accounts confirm their email at the next visit. Without `SMTP_URL` accounts work unconfirmed, so do not expose registration publicly.
- **Files.** PDFs are limited to 5 MB. They stay in PostgreSQL unless the `S3_` variables point to a private S3-compatible bucket. Then run `npm run storage:migrate` once to move existing files. Back up the bucket together with the database. The API checks every file against its checksum, and an hourly cleanup removes unfinished uploads and files of deleted accounts.
- **AI service.** `AI_SERVICE_TOKEN` authenticates the API to the AI service. It is optional on localhost. The AI service refuses to start without it in Docker or Kubernetes.

## Vacancy search

`GET /api/vacancies` combines optional query parameters with AND and returns cards ordered by id. Without filters it returns the entire catalog.

- `city` matches a complete city name. `title` matches a literal substring of the title. `keyword` searches the description or company name. These searches ignore case.
- `format` accepts remote, hybrid or on-site. `currency` accepts AUD, USD or EUR.
- `salary_min` and `salary_max` are inclusive nonnegative whole numbers. Either requires currency and `period` (month or year). The period specifies the input units. Results keep their original pay periods.
- `starting_salary=true` checks the lower end of each offer. The default is overlap with the requested range. Invalid filters return HTTP 400.

Example: `GET /api/vacancies?city=Sydney&currency=AUD&period=year&salary_min=150000&starting_salary=true`

## Vacancy CRUD

Use http://127.0.0.1:3000/api/vacancies in Postman. For POST send a JSON object with all fields from one data/vacancies.json entry except id. PostgreSQL generates the id and starts version at 1.

For existing databases, run `npm run db:seed` once to apply the schema changes. Existing rows keep their data. Use `GET /api/vacancies?city=Sydney` to filter cards by city (case insensitive). The index on (lower(city), id) supports lookup and ordering. PostgreSQL may choose a scan for small tables or common cities.

To test optimistic locking, fetch a full vacancy by id, remove id from the body and keep version. Send two PUT requests with different titles and the same version. The first returns the updated posting with an incremented version. The second returns 409. Reload the current posting and resolve the conflict before resubmitting. A missing or invalid version returns 400. A missing record returns 404. Direct SQL edits must also increment version to invalidate earlier copies. DELETE still operates by id alone.

| Method | Path | Result |
| --- | --- | --- |
| POST | /api/vacancies | 201 with the new posting |
| GET | /api/vacancies | 200 with compact cards |
| GET | /api/vacancies/{id} | 200 with the full posting |
| PUT | /api/vacancies/{id} | 200 with the replacement |
| DELETE | /api/vacancies/{id} | 204 with no body |

Run `TEST_POSTGRES=1 npm test` against the local development database to include the integration test. It creates a temporary posting, updates it and deletes it in a separate test schema.

### Dedicated Roletrail deployment

For a test installation set `ROLETRAIL_ONLY=true` on the API. The root redirects to the built Roletrail UI. Legacy chat, public vacancies, the shared resume, resume analysis and the original static UI are omitted. Use HTTPS, secure cookies, SMTP, a unique AI_SERVICE_TOKEN, PostgreSQL and Redis. The server refuses to start in this mode without SMTP, a service token or secure cookies. This mode is independent of billing.

In dedicated mode, Redis budgets per source address over 15 minutes are five registration attempts, ten password reset requests and forty login attempts. Redis failure blocks those operations. For a reverse proxy that overwrites X-Forwarded-For, set TRUSTED_PROXY only to the proxy IP or CIDR. Otherwise leave it empty. Check client address handling on your actual network.

Set CLAMD_HOST and optionally CLAMD_PORT (3310 by default) on a private network to scan new PDFs before storage using the [ClamAV INSTREAM protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html). Allow at least 5 MiB per stream and maintain the scanner and signatures separately. Dedicated deployments reject uploads without a working scanner. Development without CLAMD_HOST skips scanning. Existing PDFs are not rescanned.

### Database checks

The API test runner creates a randomly named PostgreSQL schema per integration run, seeds it and drops only that schema on exit. The test role needs CREATE on its test database. Use npm test so the runner sets an isolated search path and vacancy cache prefix. The S3 test checks the schema before trying cleanup.

Run `bash infra/restore-check.sh` with Docker and the local postgres:16-alpine image. The check uses a network-isolated disposable container, in-memory storage and synthetic rows. It dumps and restores a separate database, then verifies linked records and a PDF checksum. Production recovery still requires scheduled encrypted backups, the matching object store, a securely preserved AI_KEYS_SECRET and rehearsals with those backups.

## Continuous deployment

See [Roletrail releases](docs/deployment.md) for GitHub Actions, Lightsail setup and rollback.
