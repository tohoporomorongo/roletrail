# Roletrail monitoring

## On the Mac

Run `npm run monitor` from the project root while the local services are running. It reports the two metrics listeners, PostgreSQL and Redis checks, in-flight requests, HTTP 5xx responses since process start and process memory. A failed check exits with code 1. This command does not call a paid model. Check [API metrics](http://127.0.0.1:9464/metrics) and [AI metrics](http://127.0.0.1:9465/metrics) for raw samples.

The development servers read API_METRICS_PORT, AI_METRICS_PORT and ACCESS_LOG from .env. Use 9464 and 9465 and set ACCESS_LOG=true for JSON request logs. Restart after changing .env. Blank ports disable the listeners. Keep metrics on loopback. They have no authentication. The normal API and the AI API do not serve /metrics.

## On the private server

After [personal setup](personal.md), run these commands from the deployment directory.

```sh
bash infra/personal.sh up
bash infra/personal.sh monitor
bash infra/personal.sh status
```

From the Mac, forward the dashboard port in a separate terminal.

```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:3031:127.0.0.1:3031 user@host
```

Open [Roletrail Operations](http://127.0.0.1:3031/d/roletrail-overview). Sign in as admin using the initial password saved in .env.monitoring on the server. Keep this file private. Changing it later does not reset an existing Grafana database. Only Grafana binds a new host port, on loopback. Prometheus and the service metrics endpoints stay internal. Existing personal deployments need the updated API and AI images before enabling monitoring.

Prometheus scrapes every 15 seconds. It targets seven days of history with a 512 MB size retention setting. Allow extra space for WAL, current data, images and Grafana. Docker logs rotate at 5 MB with three files per container. After updates to rules or scraping settings, restart Prometheus to pick up changes.

```sh
docker compose -p roletrail-personal --env-file .env.personal --env-file .env.monitoring -f compose.personal.yaml -f infra/monitoring/compose.yaml restart prometheus
```

## Investigate an incident

1. Check the four status panels. UP for a service means its metrics listener answers. Check the actual API with `curl -fsS http://127.0.0.1:3030/health` on the host. The AI listener does not prove that a model key is valid.
2. Compare the slowest API routes, error count and model latency. p95 is the value at or below which roughly 95% of samples fall. Sparse traffic can produce gaps. Model metrics cover tracker intent requests only.
3. In browser DevTools, copy X-Request-Id from the response headers. Run `bash infra/personal.sh logs | grep -F 'REQUEST-ID'` to correlate the last 200 lines per service. This is request correlation, without full distributed spans. Access records use route templates and omit bodies, URLs, cookies, credentials and user IDs.
4. Prometheus evaluates service and dependency outages, repeated 5xx responses, slow manual workflows, login throttling and model failures. Check Firing alerts or query `ALERTS{alertstate="firing"}` in Grafana Explore. No external notification channel is configured. A host outage also stops this monitoring stack. Use an independent uptime checker before relying on unattended alerts.
