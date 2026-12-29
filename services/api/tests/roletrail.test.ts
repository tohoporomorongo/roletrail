import assert from "node:assert/strict";
import test from "node:test";
import type { Application } from "../src/applications/types.js";
import type { User } from "../src/auth/types.js";
import { pool } from "../src/database.js";
import { closeRedis } from "../src/redis.js";
import type { Resume } from "../src/resumes/repository.js";
import {
  account,
  client,
  database,
  password,
  pdf,
  start,
  upload,
} from "./helpers.js";

test("private endpoints reject anonymous requests", async (t) => {
  const { call } = client(await start(t));

  for (const path of ["/auth/me", "/applications", "/resumes"])
    assert.equal((await call(path)).status, 401, path);

  assert.equal((await call("/applications", {})).status, 401);
  assert.equal((await call("/resumes", upload(pdf("x"), "CV"))).status, 401);
});

test("cross-origin writes are rejected before authentication", async (t) => {
  const { call } = client(await start(t));

  for (const headers of [
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
    { Origin: "https://evil.example" },
    { Origin: "null" },
  ]) {
    assert.equal((await call("/auth/login", {}, headers)).status, 403);
    assert.equal((await call("/applications", {}, headers)).status, 403);
  }
});

test("registration validates input before querying PostgreSQL", async (t) => {
  const { call } = client(await start(t));
  const valid = { email: "a@example.com", password, timeZone: "UTC" };

  for (const change of [
    { email: "nope" },
    { password: "short" },
    { timeZone: "Mars/Base" },
    { timeZone: "+03:00" },
    { plan: "paid" },
  ])
    assert.equal(
      (await call("/auth/register", { ...valid, ...change })).status,
      400,
    );
});

test("sessions survive reloads and end at logout", database, async (t) => {
  const base = await start(t);
  const user = await account(t, base);
  const cookie = user.response.headers.get("set-cookie") ?? "";

  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);

  const me = (await (await user.call("/auth/me")).json()) as User;

  assert.equal(me.email, user.email);

  const wrongTab = { "X-Roletrail-Account": "another-account" };

  assert.equal(
    (await user.call("/applications", undefined, wrongTab)).status,
    403,
  );
  assert.equal((await user.call("/applications", {}, wrongTab)).status, 403);
  assert.equal(
    (
      await user.call("/applications", undefined, {
        "X-Roletrail-Account": me.id,
      })
    ).status,
    200,
  );
  assert.deepEqual(Object.keys(me).sort(), [
    "email",
    "id",
    "plan",
    "timeZone",
    "verified",
  ]);

  const again = { email: user.email, password, timeZone: "UTC" };

  assert.equal((await client(base).call("/auth/register", again)).status, 409);

  for (const wrong of [
    { email: user.email, password: "wrong password" },
    { email: "missing@example.com", password },
  ]) {
    const response = await client(base).call("/auth/login", wrong);

    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      detail: "Incorrect email or password",
    });
  }

  const second = client(base);
  const login = await second.call("/auth/login", {
    email: user.email,
    password,
  });

  assert.equal(login.status, 200);
  assert.ok(!("passwordHash" in ((await login.json()) as object)));

  const revoked = user.cookie();

  assert.equal((await user.call("/auth/logout", {})).status, 204);
  user.use(revoked);
  assert.equal((await user.call("/auth/me")).status, 401);
  assert.equal((await second.call("/auth/me")).status, 200);

  await pool.query(
    "UPDATE sessions SET expires_at = now() WHERE user_id = $1",
    [me.id],
  );
  assert.equal((await second.call("/auth/me")).status, 401);
});

test("accounts cannot reach each other's records", database, async (t) => {
  const base = await start(t);
  const a = await account(t, base);
  const b = await account(t, base);

  const created = await a.call("/resumes", upload(pdf("first"), "Backend"));

  assert.equal(created.status, 201);

  const first = (await created.json()) as { id: string; resumeId: string };
  const versions = `/resumes/${first.resumeId}/versions`;
  const application = {
    company: "Kite Labs",
    role: "Backend Engineer",
    url: "https://example.com/jobs/1",
    description: "Node.js and PostgreSQL",
    appliedAt: "2026-12-27T10:00:00+04:00",
    resumeVersionId: first.id,
  };
  const saved = await a.call("/applications", application);

  assert.equal(saved.status, 201);

  const { application: savedApplication } = (await saved.json()) as {
    application: Application;
  };
  const { id } = savedApplication;

  // Concurrent uploads get distinct versions and leave the submitted PDF as is.
  const uploads = await Promise.all(
    ["second", "third"].map((text) => a.call(versions, upload(pdf(text)))),
  );

  assert.deepEqual(
    uploads.map((r) => r.status),
    [201, 201],
  );

  const [resume] = (await (await a.call("/resumes")).json()) as Resume[];

  assert.deepEqual(
    resume?.versions.map((v) => v.version),
    [3, 2, 1],
  );

  const preview = await a.call(versions + "/1/preview");

  assert.equal(preview.headers.get("content-type"), "application/pdf");
  assert.match(preview.headers.get("cache-control") ?? "", /no-store/);
  assert.equal(await preview.text(), pdf("first"));

  const loaded = (await (
    await a.call("/applications/" + id)
  ).json()) as Application;

  assert.equal(loaded.description, application.description);
  assert.equal(String(loaded.appliedAt), "2026-12-27T06:00:00.000Z");
  assert.deepEqual(loaded.resume, {
    id: first.resumeId,
    versionId: first.id,
    label: "Backend",
    version: 1,
  });

  const events = (await (
    await a.call(`/applications/${id}/events`)
  ).json()) as { type: string; next: unknown }[];

  assert.equal(events.length, 1);
  assert.equal(events[0]?.type, "created");
  assert.deepEqual(events[0]?.next, { stage: "Applied", outcome: "Active" });

  const list = (await (await a.call("/applications")).json()) as {
    total: number;
    items: Application[];
  };

  assert.equal(list.total, 1);
  assert.equal(list.items[0]?.id, id);
  assert.ok(!("description" in list.items[0]!));

  assert.deepEqual(await (await b.call("/applications")).json(), {
    items: [],
    total: 0,
  });
  assert.deepEqual(await (await b.call("/resumes")).json(), []);

  for (const path of [
    "/applications/" + id,
    `/applications/${id}/events`,
    versions + "/1/preview",
  ])
    assert.equal((await b.call(path)).status, 404, path);

  assert.equal((await b.call(versions, upload(pdf("x")))).status, 404);

  const stolen = await b.call("/applications", application);

  assert.equal(stolen.status, 400);
  assert.deepEqual(await stolen.json(), { detail: "Resume version not found" });
  assert.equal(
    (await b.call("/applications", { ...application, ownerId: first.id }))
      .status,
    400,
  );
});

test("uploads and applications reject invalid input", database, async (t) => {
  const user = await account(t, await start(t));
  const valid = {
    company: "Orbit",
    role: "Engineer",
    appliedAt: "2026-12-27T10:00:00Z",
  };

  for (const [form, status] of [
    [upload("<script>", "CV"), 400],
    [upload(pdf("x")), 400],
    [upload(pdf("x".repeat(5 * 1024 * 1024)), "CV"), 413],
  ] as const)
    assert.equal((await user.call("/resumes", form)).status, status);

  assert.deepEqual(await (await user.call("/resumes")).json(), []);

  for (const change of [
    { company: " " },
    { url: "javascript:alert(1)" },
    { appliedAt: "yesterday" },
    { stage: "Hired" },
  ])
    assert.equal(
      (await user.call("/applications", { ...valid, ...change })).status,
      400,
    );

  assert.equal((await user.call("/applications/abc")).status, 404);
  assert.equal((await user.call("/applications?limit=0")).status, 400);
  assert.equal((await user.call("/applications", valid)).status, 201);
});

test.after(closeRedis);

test(
  "time zone preferences belong to the session and reject offsets",
  database,
  async (t) => {
    const base = await start(t);
    const a = await account(t, base);
    const b = await account(t, base);
    const change = (body: unknown) => a.call("/me", body, {}, "PATCH");

    assert.equal(
      (await change({ timeZone: "UTC", email: b.email })).status,
      400,
    );
    assert.equal((await change({ timeZone: "+04:00" })).status, 400);
    assert.equal((await change({ timeZone: "Australia/Sydney" })).status, 200);
    assert.equal(
      (await (await a.call("/auth/me")).json()).timeZone,
      "Australia/Sydney",
    );
    assert.equal(
      (await (await b.call("/auth/me")).json()).timeZone,
      "Asia/Tbilisi",
    );
  },
);

test(
  "archive blocks new use but preserves submitted versions and their links",
  database,
  async (t) => {
    const base = await start(t);
    const a = await account(t, base);
    const b = await account(t, base);
    const file = await (
      await a.call("/resumes", upload(pdf("submitted"), "Backend"))
    ).json();
    const path = "/resumes/" + file.resumeId;
    const input = {
      company: "Kite",
      role: "Engineer",
      appliedAt: "2026-01-01T12:00:00Z",
      resumeVersionId: file.id,
    };
    const { application } = await (await a.call("/applications", input)).json();
    const toggle = (archived: boolean) =>
      a.call(path, { archived }, {}, "PATCH");

    assert.equal(
      (await b.call(path, { archived: true }, {}, "PATCH")).status,
      404,
    );
    assert.equal((await toggle(true)).status, 200);

    const [record] = await (await a.call("/resumes")).json();

    assert.equal(record.archived, true);
    assert.equal(record.versions[0].applications, 1);
    assert.equal(
      await (await a.call(path + "/versions/1/preview")).text(),
      pdf("submitted"),
    );
    assert.equal(
      (await a.call(path + "/versions", upload(pdf("new")))).status,
      404,
    );
    assert.equal((await a.call("/applications", input)).status, 400);

    const applicationPath = "/applications/" + application.id;
    const patch = (version: number, changes: unknown) =>
      a.call(applicationPath, { version, changes }, {}, "PATCH");

    assert.equal(
      (await patch(1, { nextAction: "Follow up", resumeVersionId: file.id }))
        .status,
      200,
    );
    assert.equal((await patch(2, { resumeVersionId: null })).status, 200);
    assert.equal((await patch(3, { resumeVersionId: file.id })).status, 400);
    assert.equal((await toggle(false)).status, 200);
    assert.equal((await patch(3, { resumeVersionId: file.id })).status, 200);
  },
);
