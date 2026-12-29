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

test(
  "personal mode accepts only the provisioned owner and rejects stale sessions",
  { skip: process.env.TEST_POSTGRES !== "1" || process.env.TEST_REDIS !== "1" },
  async (t) => {
    const { account, password, upload, pdf } = await import("./helpers.js");
    const { pool } = await import("../src/database.js");

    process.env.ROLETRAIL_ONLY = "false";
    process.env.ROLETRAIL_PERSONAL = "false";
    process.env.SMTP_URL = "";
    process.env.AI_SERVICE_TOKEN = randomUUID();
    t.after(closeRedis);

    const base = await start(t);
    const owner = await account(t, base);
    const other = await account(t, base);

    process.env.ROLETRAIL_PERSONAL = "true";
    process.env.AI_OWNER_EMAIL = "";
    await assert.rejects(createApp(), /AI_OWNER_EMAIL/);
    process.env.AI_OWNER_EMAIL = owner.email;

    const privateBase = await start(t);
    const { call } = client(privateBase);

    assert.deepEqual(await (await call("/auth/options")).json(), {
      registration: false,
      passwordReset: false,
    });

    for (const route of [
      "/auth/register",
      "/auth/reset/request",
      "/auth/reset",
    ])
      assert.equal((await call(route, {})).status, 403);

    assert.equal((await call("/vacancies")).status, 404);
    assert.equal((await other.call("/auth/me")).status, 401);
    assert.equal(
      (await call("/auth/login", { email: other.email, password })).status,
      401,
    );
    assert.equal(
      (await call("/auth/login", { email: owner.email, password })).status,
      200,
    );
    assert.equal((await call("/applications")).status, 200);

    const resume = await call("/resumes", upload(pdf("private"), "Backend"));

    assert.equal(resume.status, 201);

    const { id } = await resume.json();
    const row = await pool.query(
      "SELECT content FROM resume_versions WHERE id=$1",
      [id],
    );

    assert.equal(row.rows[0].content.toString(), pdf("private"));
  },
);
