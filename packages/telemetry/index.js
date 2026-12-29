import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import client from "@prometheus-io/client";

const context = new AsyncLocalStorage();
const registry = new client.Registry();
const registers = [registry];
const duration = new client.Histogram({
  registers,
  name: "roletrail_http_duration_seconds",
  help: "HTTP response time, including streaming.",
  labelNames: ["method", "route"],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60],
});
const requests = new client.Counter({
  registers,
  name: "roletrail_http_requests_total",
  help: "Completed or interrupted HTTP requests.",
  labelNames: ["method", "route", "status"],
});
const inFlight = new client.Gauge({
  registers,
  name: "roletrail_http_in_flight",
  help: "Currently open HTTP requests.",
});
const providerTime = new client.Histogram({
  registers,
  name: "roletrail_provider_duration_seconds",
  help: "Model inference latency by provider and result.",
  labelNames: ["provider", "result"],
  buckets: [0.25, 0.5, 1, 2, 5, 10, 20, 40, 60],
});
const health = new client.Gauge({
  registers,
  name: "roletrail_dependency_up",
  help: "Last dependency probe, one for success.",
  labelNames: ["dependency"],
});
const methods = new Set([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
]);
const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export function requestId() {
  return context.getStore();
}

/** @param {"api"|"ai"} service @returns {import("express").RequestHandler} */
export function observeHttp(service) {
  return (req, res, next) => {
    if (req.path === "/health" || req.path === "/live") return next();

    // Only the internal AI service accepts a propagated ID.
    const upstream = service === "ai" ? req.get("x-request-id") : undefined;
    const id = upstream && uuid.test(upstream) ? upstream : randomUUID();
    const method = methods.has(req.method) ? req.method : "OTHER";
    const start = performance.now();

    res.setHeader("X-Request-Id", id);
    inFlight.inc();
    res.once("close", () => {
      inFlight.dec();

      // Express route templates contain placeholders. Never use request paths as a fallback.
      const template = req.route?.path;
      const route =
        typeof template === "string" && template.startsWith("/api/")
          ? template
          : "other";
      const status = res.writableFinished ? String(res.statusCode) : "aborted";
      const elapsed = (performance.now() - start) / 1000;

      requests.inc({ method, route, status });
      duration.observe({ method, route }, elapsed);

      if (
        process.env.ACCESS_LOG === "true" &&
        (route !== "other" || res.statusCode >= 400 || !res.writableFinished)
      )
        console.log(
          JSON.stringify({
            time: new Date().toISOString(),
            service,
            event: "http",
            requestId: id,
            method,
            route,
            status,
            durationMs: Math.round(elapsed * 1000),
          }),
        );
    });
    context.run(id, next);
  };
}

/** @template T @param {string} provider @param {()=>Promise<T>} call */
export async function observeInference(provider, call) {
  const start = performance.now();
  let result = "error";

  try {
    const value = await call();

    result = value == null ? "incomplete" : "ok";

    return value;
  } finally {
    providerTime.observe(
      {
        provider: ["OpenAI", "Anthropic"].includes(provider)
          ? provider
          : "other",
        result,
      },
      (performance.now() - start) / 1000,
    );
  }
}

/**
 * @param {number} port
 * @param {string} host
 * @param {Record<string,()=>Promise<boolean>>} probes
 */
export async function listenMetrics(port, host, probes = {}) {
  client.collectDefaultMetrics({ register: registry });

  const server = createServer(async (req, res) => {
    if (req.method !== "GET" || req.url !== "/metrics") {
      res.writeHead(404).end();
      return;
    }

    try {
      await Promise.all(
        Object.entries(probes).map(async ([dependency, probe]) => {
          try {
            health.set({ dependency }, (await probe()) ? 1 : 0);
          } catch {
            health.set({ dependency }, 0);
          }
        }),
      );
      const text = await registry.metrics();

      res
        .writeHead(200, {
          "Content-Type": registry.contentType,
          "Cache-Control": "no-store",
        })
        .end(text);
    } catch {
      res.writeHead(500).end();
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(undefined));
  });
  server.unref();

  return server;
}
