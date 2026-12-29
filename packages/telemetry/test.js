import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import {
  listenMetrics,
  observeHttp,
  observeInference,
  requestId,
} from "./index.js";

test("request IDs cross services while routes and logs stay free of sensitive input", async (t) => {
  const lines = [];
  const prior = process.env.ACCESS_LOG;

  process.env.ACCESS_LOG = "true";
  t.after(() => {
    if (prior === undefined) delete process.env.ACCESS_LOG;
    else process.env.ACCESS_LOG = prior;
  });
  t.mock.method(console, "log", (line) => lines.push(JSON.parse(line)));

  async function serve(app) {
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    return "http://127.0.0.1:" + server.address().port;
  }

  const ai = express()
    .use(observeHttp("ai"))
    .post("/api/intents", (req, res) => res.json({ id: requestId() }));
  const upstream = await serve(ai);
  const app = express()
    .use(observeHttp("api"))
    .post("/api/resumes/:id", async (req, res) => {
      const result = await fetch(upstream + "/api/intents", {
        method: "POST",
        headers: { "x-request-id": requestId() },
      });
      res.json(await result.json());
    });
  const base = await serve(app);
  const ids = await Promise.all(
    Array.from({ length: 4 }, async () => {
      const res = await fetch(
        base + "/api/resumes/private-name?email=private-email",
        {
          method: "POST",
          body: "private-message",
          headers: {
            "x-request-id": "private-id",
            authorization: "Bearer private-key",
          },
        },
      );
      const id = res.headers.get("x-request-id");

      assert.equal((await res.json()).id, id);
      assert.match(id, /^[a-f0-9-]{36}$/);
      return id;
    }),
  );
  assert.equal(new Set(ids).size, 4);
  assert.equal((await fetch(base + "/metrics")).status, 404);
  await fetch(base + "/private-unknown");
  await observeInference("OpenAI", async () => null);
  await assert.rejects(
    observeInference("private-data", async () => {
      throw Error("private-reason");
    }),
  );

  const metrics = await listenMetrics(0, "127.0.0.1", {
    postgres: async () => true,
    redis: async () => {
      throw Error("private-reason");
    },
  });
  t.after(() => metrics.close());
  const endpoint = "http://127.0.0.1:" + metrics.address().port;
  const text = await (await fetch(endpoint + "/metrics")).text();

  assert.match(
    text,
    /roletrail_http_requests_total.*\/api\/resumes\/:id.*200.* 4/,
  );
  assert.match(text, /roletrail_dependency_up\{dependency="postgres"\} 1/);
  assert.match(text, /roletrail_dependency_up\{dependency="redis"\} 0/);
  assert.match(text, /roletrail_provider_duration_seconds_count.*incomplete/);
  assert.match(text, /roletrail_http_in_flight 0/);
  assert.doesNotMatch(text + JSON.stringify(lines), /private-/);
  for (const id of ids)
    assert.deepEqual(
      lines.filter((l) => l.requestId === id).map((l) => l.service),
      ["ai", "api"],
    );
  assert.equal((await fetch(endpoint + "/api/models")).status, 404);
});
