# Career Assistant

Explore software jobs, compare your resume with a posting, and practice for interviews. A single NestJS application serves the React UI and the HTTP API.

## Quick start

Use Node.js 22.22+ and Docker Compose. Run commands from the repository root.

```sh
npm ci
cp -n .env.example .env
```

Set `CAREER_DB_PASSWORD` in the root `.env` before starting PostgreSQL. Set `OPENAI_API_KEY` and `MODEL` to use chat and resume comparisons. Choose a model that supports the Responses API, streaming, function calls and structured outputs. Never put server credentials in the web workspace or Vite variables.

```sh
docker compose up -d --wait db redis
npm run db:seed
npm run dev
```

Open [Career Assistant](http://127.0.0.1:3000). The dev command builds React and watches the backend. For React hot reload run `npm run dev:web` in another terminal and use [Vite](http://127.0.0.1:5173). Its dev proxy sends API requests to port 3000.

- `npm start` builds both workspaces and starts the compiled NestJS server.
- `npm run build` compiles the server into `services/api/dist` and bundles the UI in `web/dist`.
- `npm run api` starts the API from TypeScript and serves the last UI build.

## Docker Compose

After initializing the database, run

```sh
docker compose up -d --build --wait
docker compose ps
curl http://127.0.0.1:3001/health
```

Open [the containerized app](http://127.0.0.1:3001). The [Dockerfile](services/api/Dockerfile) builds both workspaces and packages the server, prompts and React assets into one image. The service runs as the node user. Compose mounts the resume read-only and supplies credentials at runtime. The local and containerized servers share PostgreSQL and Redis.

Use `DOCKER_API_PORT` to change the published port. Run `docker compose logs -f api` for logs or `docker compose stop api` to stop the application while keeping PostgreSQL and Redis running.

## Architecture

| Path | Responsibility |
| --- | --- |
| [web/src](web/src) | React components, draft state, conversation history and the event stream reader |
| [services/api/src/server.ts](services/api/src/server.ts) | NestJS modules, health checks, static assets and HTTP errors |
| [vacancies](services/api/src/vacancies) | Controllers, PostgreSQL queries, optimistic locking, Redis and job cards |
| [resume](services/api/src/resume) | Read the shared Markdown resume |
| [ai](services/api/src/ai) | OpenAI Responses API, tool loop, Zod schemas and streamed replies |
| [infra](infra) | Database schema and local Kubernetes manifests |

### Chat and resume analysis

Select a job to reveal its actions. **Discuss in chat** prepares an editable draft. **Compare with resume** sends the posting and the saved resume to OpenAI for a structured assessment. The score, skills, strengths and gaps are displayed on the card.

The browser sends the conversation history to `POST /api/chat` and reads server-sent events of type `text`, `error` and `done`. Reloading the page clears chat history. The search tool calls the same NestJS service as the vacancy list. It sends matching cards back to the model. It has no resume or notes tool.

Try “Find remote Node.js jobs starting at A$130,000 per year.” The agent has five steps with 1,024 output tokens each. The fifth step is reserved for the final answer. Two retries are shared across steps for transient failures opening the stream. The chat deadline is 30 seconds. A partial stream is never replayed.

Edit [chat.md](services/api/prompts/chat.md) and [analysis.md](services/api/prompts/analysis.md) to change instructions. Restart the app or rebuild its image after editing prompts.

## Development and CI

Use `npm run format:check`, `npm run typecheck`, `npm test` and `npm run build`. Run `TEST_POSTGRES=1 TEST_REDIS=1 npm test` with the local data services to include integration tests. Tests mock the model and require no OpenAI key.

GitHub Actions runs five workflows on pushes to `main`, `feature/**`, `fix/**` and `chore/**` and on pull requests targeting `main`.

- [Formatting](.github/workflows/format.yml) checks both workspaces with Prettier.
- [Typecheck](.github/workflows/typecheck.yml) checks backend and frontend TypeScript.
- [Tests](.github/workflows/tests.yml) runs NestJS tests with disposable PostgreSQL and Redis services and React tests with Vitest.
- [Build](.github/workflows/build.yml) compiles both workspaces.
- [Docker](.github/workflows/docker.yml) builds the application image without publishing it.

## Local Kubernetes with kind

On macOS, use Docker Desktop, kind, kubectl and Node.js 22+. Keep the seeded Compose database running. Both APIs write to the same PostgreSQL instance via port 5432. From the repository root, create the cluster once:

```sh
docker compose up -d --wait db redis
kind create cluster --name career-assistant --config infra/k8s/kind.yaml --wait 120s
bash infra/k8s/metrics.sh
```

Build and deploy after code changes:

```sh
docker compose build api
bash infra/k8s/deploy.sh
kubectl --context kind-career-assistant get pods,services
curl http://127.0.0.1:3002/health
curl 'http://127.0.0.1:3002/api/vacancies?city=Sydney'
```

The script loads the local app image into kind, copies the resume into a ConfigMap and creates separate database and OpenAI Secrets. Rerun it after changing the resume or credentials. The cluster retains these values until removed.

The API liveness probe calls `/live` to check the HTTP process. Readiness uses `/health` to verify PostgreSQL access before routing traffic. Rebuild the image before applying a manifest that introduces a new probe.

Watch an update with `kubectl --context kind-career-assistant get pods -l app=api -w`. Use distinct image tags for releases and keep both images in kind. A rollback restores the previous pod template, so reusing a tag can cause the same code to run again.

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

Run `kubectl --context kind-career-assistant get hpa api -w` in one terminal. In another, run `node infra/k8s/load.mjs` for one minute of local vacancy reads. Watch the replica count after the test ends. Use `kubectl --context kind-career-assistant describe hpa api` for scaling events and `kubectl --context kind-career-assistant top pods` for current usage.

The Metrics Server setup is specific to this single-node kind cluster. It trusts the local kubelet certificate and connects by node hostname. Rerun `bash infra/k8s/metrics.sh` if the node IP or certificate changes.

To remove this local cluster and its resources, run `kind delete cluster --name career-assistant`. Compose and its database volume stay in place.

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

Run `TEST_POSTGRES=1 npm test` against the local development database to include the integration test. It creates a temporary posting, updates it and deletes it. The identity sequence advances.
