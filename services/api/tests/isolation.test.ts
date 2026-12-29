import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { closeRedis } from "../src/redis.js";
import { createApp } from "../src/server.js";
import { client, start } from "./helpers.js";

test("dedicated Roletrail deployment requires email and hides legacy routes", async (t) => {
  process.env.ROLETRAIL_ONLY = "true";
  process.env.COOKIE_SECURE = "true";
  process.env.AI_SERVICE_TOKEN = randomUUID();
  delete process.env.SMTP_URL;
  delete process.env.TRUSTED_PROXY;

  await assert.rejects(createApp(), /SMTP_URL/);
  process.env.SMTP_URL = "smtp://127.0.0.1:1";

  const base = await start(t);
  const { call } = client(base);

  for (const path of ["/vacancies", "/resume"])
    assert.equal((await call(path)).status, 404);

  for (const path of ["/chat", "/vacancies/analyze"])
    assert.equal((await call(path, {})).status, 404);

  assert.equal((await call("/applications")).status, 401);

  const root = await fetch(new URL("/", base), { redirect: "manual" });

  assert.equal(root.headers.get("location"), "/roletrail/");

  if (process.env.TEST_REDIS !== "1") return;

  t.after(closeRedis);

  // Spoofed forwarding headers cannot evade the shared IP budget.
  const results = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      call("/auth/register", {}, { "X-Forwarded-For": "192.0.2." + i }),
    ),
  );

  assert.deepEqual(
    results.map((r) => r.status).sort(),
    [400, 400, 400, 400, 400, 429],
  );
  assert.equal((await call("/auth/login", {})).status, 400);
});
