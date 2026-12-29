import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import { unzipSync } from "fflate";
import type { Reply } from "../src/ai/assistant.service.js";
import type { Analytics } from "../src/analytics/repository.js";
import { normalizeUrl } from "../src/applications/url.js";
import type {
  Application,
  ApplicationEvent,
  Receipt,
} from "../src/applications/types.js";
import type { Interview } from "../src/interviews/repository.js";
import { pool } from "../src/database.js";
import { closeRedis } from "../src/redis.js";
import { account, database, password, pdf, start, upload } from "./helpers.js";

type Account = Awaited<ReturnType<typeof account>>;

async function json<T>(response: Response | Promise<Response>, status = 200) {
  const result = await response;
  const body = await result.text();

  assert.equal(result.status, status, body);

  return JSON.parse(body) as T;
}

const add = (user: Account, data: object = {}) =>
  json<Receipt>(
    user.call("/applications", {
      company: "Kite Labs",
      role: "Backend Engineer",
      appliedAt: new Date().toISOString(),
      ...data,
    }),
    201,
  );
const patch = (user: Account, id: string, body: object) =>
  user.call("/applications/" + id, body, {}, "PATCH");
const events = (user: Account, id: string) =>
  json<ApplicationEvent[]>(user.call(`/applications/${id}/events`));

test("job links match despite tracking parameters", () => {
  const expected = "https://example.com/jobs/1?id=2";

  for (const url of [
    "https://www.example.com/jobs/1/?utm_source=x&id=2#apply",
    "http://EXAMPLE.com/jobs/1?id=2&gclid=1",
  ])
    assert.equal(normalizeUrl(url), expected);

  assert.notEqual(normalizeUrl("https://example.com/jobs/1?id=3"), expected);
});

test("changes are versioned, replayable and undoable", database, async (t) => {
  const base = await start(t);
  const user = await account(t, base);
  const other = await account(t, base);
  const { application } = await add(user);
  const { id } = application;
  const commandId = randomUUID();
  const rejection = {
    version: 1,
    commandId,
    occurredAt: "2026-12-01T10:00:00Z",
    changes: { stage: "Technical", outcome: "Rejected" },
  };

  assert.equal((await patch(other, id, rejection)).status, 404);

  // Duplicate delivery commits once and returns the same receipt.
  const receipts = await Promise.all(
    [1, 2].map(() => json<Receipt>(patch(user, id, rejection))),
  );

  assert.equal(receipts[0]?.eventId, receipts[1]?.eventId);
  assert.equal(receipts[0]?.application.version, 2);
  assert.equal(receipts[1]?.application.version, 2);

  const stale = await patch(user, id, {
    version: 1,
    changes: { stage: "Final" },
  });

  assert.equal(stale.status, 409);

  // Editing another field keeps the earlier change undoable.
  const edited = await json<Receipt>(
    patch(user, id, {
      version: 2,
      changes: { nextAction: "Ask for feedback" },
    }),
  );

  assert.equal(edited.application.version, 3);

  const eventId = receipts[0]!.eventId!;
  const undo = (event: string, version: number, who = user) =>
    who.call(`/applications/${id}/events/${event}/undo`, { version });

  assert.equal((await undo(eventId, 2)).status, 409);
  assert.equal((await undo(eventId, 3, other)).status, 404);

  const undone = await json<Receipt>(undo(eventId, 3));

  assert.equal(undone.application.stage, "Applied");
  assert.equal(undone.application.outcome, "Active");
  assert.equal(undone.application.nextAction, "Ask for feedback");
  assert.equal((await undo(eventId, 4)).status, 409);

  const timeline = await events(user, id);

  assert.deepEqual(
    timeline.map((e) => [e.type, e.corrected]),
    [
      ["undone", false],
      ["updated", false],
      ["updated", true],
      ["created", false],
    ],
  );

  // A newer value of the same field is never overwritten by an older undo.
  const hr = await json<Receipt>(
    patch(user, id, { version: 4, changes: { stage: "HR" } }),
  );

  await json(patch(user, id, { version: 5, changes: { stage: "Final" } }));
  assert.equal((await undo(hr.eventId!, 6)).status, 409);

  const same = await json<Receipt>(
    patch(user, id, { version: 6, changes: { stage: "Final" } }),
  );

  assert.equal(same.eventId, null);
  assert.equal(same.application.version, 6);
  assert.equal(
    (await patch(user, id, { version: 6, changes: {} })).status,
    400,
  );
});

test(
  "repeated links and filters stay inside one account",
  database,
  async (t) => {
    const base = await start(t);
    const user = await account(t, base);
    const other = await account(t, base);
    const url = "https://example.com/jobs/1";
    const first = await add(user, { url, appliedAt: "2026-11-30T21:00:00Z" });

    await add(other, { url });

    const again = {
      company: "Kite",
      role: "Engineer",
      url: url + "/?utm_source=mail",
      appliedAt: "2026-12-10T10:00:00Z",
    };
    const duplicate = await json<{ existingId: string }>(
      user.call("/applications", again),
      409,
    );

    assert.equal(duplicate.existingId, first.application.id);

    const second = await add(user, { ...again, allowDuplicate: true });
    const ids = async (query: string) =>
      (
        await json<{ items: Application[]; total: number }>(
          user.call("/applications?" + query),
        )
      ).items.map((a) => a.id);

    // 21:00 UTC on 30 November is already December in Tbilisi.
    assert.equal((await ids("from=2026-12-01&to=2026-12-31")).length, 2);
    assert.deepEqual(await ids("to=2026-12-01"), [first.application.id]);
    assert.deepEqual(await ids("search=LABS"), [first.application.id]);
    assert.deepEqual(await ids("search=%25"), []);
    assert.deepEqual(await ids("stage=HR"), []);
    assert.equal((await ids("outcome=Active")).length, 2);
    assert.ok(second.eventId);
    assert.equal((await user.call("/applications?stage=Nope")).status, 400);
  },
);

test(
  "reports reconcile with rows and ignore corrected events",
  database,
  async (t) => {
    const user = await account(t, await start(t));
    const now = new Date();
    const month = (back: number, day = 10) =>
      new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, day, 10),
      ).toISOString();
    const resume = await json<{ id: string }>(
      user.call("/resumes", upload(pdf("x"), "Backend")),
      201,
    );
    const crossing = await add(user, {
      appliedAt: month(2),
      resumeVersionId: resume.id,
    });
    const corrected = await add(user, { appliedAt: month(2) });

    await add(user, { appliedAt: month(1), stage: "Offer" });
    await add(user, { appliedAt: month(8) });
    await json(
      patch(user, crossing.application.id, {
        version: 1,
        occurredAt: month(1),
        changes: { stage: "Technical", outcome: "Rejected" },
      }),
    );

    const mistake = await json<Receipt>(
      patch(user, corrected.application.id, {
        version: 1,
        occurredAt: month(1),
        changes: { stage: "HR", outcome: "Rejected" },
      }),
    );

    await json(
      user.call(
        `/applications/${corrected.application.id}/events/${mistake.eventId}/undo`,
        { version: 2 },
      ),
    );

    const report = await json<Analytics>(user.call("/analytics?months=3"));

    assert.deepEqual(report.cohort, {
      total: 3,
      offers: 1,
      outcomes: { Active: 2, Rejected: 1 },
      losses: { Technical: 1 },
    });
    // Applied two months ago, rejected last month.
    assert.deepEqual(
      report.activity.map((m) => [m.applied, m.rejected]),
      [
        [2, 0],
        [1, 1],
        [0, 0],
      ],
    );
    assert.deepEqual(report.resumes, [
      {
        versionId: resume.id,
        label: "Backend",
        version: 1,
        applications: 1,
        progressed: 1,
        technical: 1,
        offers: 0,
      },
    ]);

    const rows = await json<{ total: number }>(
      user.call(
        `/applications?from=${report.from}&to=${report.to}&outcome=Rejected&stage=Technical`,
      ),
    );

    assert.equal(rows.total, report.cohort.losses.Technical);

    for (const m of report.activity) {
      const selected = await json<{ total: number; items: Application[] }>(
        user.call("/applications?rejectedIn=" + m.month),
      );

      assert.equal(selected.total, m.rejected);

      if (m.rejected)
        assert.equal(selected.items[0]?.id, crossing.application.id);
    }

    assert.equal(
      (await user.call("/applications?rejectedIn=2025-13")).status,
      400,
    );
    assert.equal((await user.call("/analytics?months=5")).status, 400);
  },
);

test("interviews feed the schedule and pass rates", database, async (t) => {
  const base = await start(t);
  const user = await account(t, base);
  const other = await account(t, base);
  const { application } = await add(user);
  const path = `/applications/${application.id}/interviews`;
  const inDays = (days: number) =>
    new Date(Date.now() + days * 864e5).toISOString();
  const plan = (days: number, stage = "Technical") =>
    json<Interview>(user.call(path, { stage, scheduledAt: inDays(days) }), 201);
  const soon = await plan(2);
  const past = await plan(-3);

  await plan(-3, "HR");

  const input = {
    stage: "Technical",
    scheduledAt: past.scheduledAt,
    note: null,
    result: "Passed",
    version: 1,
  };
  const change = (who: Account, body: object) =>
    who.call("/interviews/" + past.id, body, {}, "PUT");

  assert.equal((await other.call(path)).status, 404);
  assert.equal(
    (await other.call(path, { stage: "HR", scheduledAt: inDays(1) })).status,
    404,
  );
  assert.equal((await change(other, input)).status, 404);
  assert.equal((await change(user, input)).status, 200);
  assert.equal((await change(user, input)).status, 409);

  const upcoming = await json<(Interview & { company: string })[]>(
    user.call("/interviews/upcoming"),
  );

  assert.deepEqual(
    upcoming.map((i) => [i.id, i.company]),
    [[soon.id, "Kite Labs"]],
  );
  assert.deepEqual(await json(other.call("/interviews/upcoming")), []);

  const report = await json<Analytics>(user.call("/analytics"));

  assert.deepEqual(report.interviews, {
    HR: { passed: 0, failed: 0, pending: 1 },
    Technical: { passed: 1, failed: 0, pending: 1 },
  });

  const remove = (who: Account) =>
    who.call("/interviews/" + soon.id, undefined, {}, "DELETE");

  assert.equal((await remove(other)).status, 404);
  assert.equal((await remove(user)).status, 204);
  assert.equal((await json<Interview[]>(user.call(path))).length, 2);
});

test("owners export and permanently delete their data", database, async (t) => {
  const base = await start(t);
  const user = await account(t, base);
  const other = await account(t, base);

  const resume = await json<{ id: string }>(
    user.call("/resumes", upload(pdf("x"), "Backend")),
    201,
  );
  const { application } = await add(user, { resumeVersionId: resume.id });

  await add(other, { company: "Private" });
  await other.call("/resumes", upload(pdf("Private"), "Private"));
  await json(
    user.call(`/applications/${application.id}/interviews`, {
      stage: "HR",
      scheduledAt: new Date().toISOString(),
    }),
    201,
  );

  for (const path of ["/me/export", "/me/export.zip"]) {
    assert.equal((await user.call(path + "?account=other")).status, 403);
  }

  const exported = await user.call("/me/export");

  assert.match(
    exported.headers.get("content-disposition") ?? "",
    /^attachment/,
  );

  const text = await exported.text();
  const data = JSON.parse(text) as Record<string, unknown[]>;

  assert.deepEqual(
    ["applications", "events", "interviews", "resumes", "messages"].map(
      (k) => data[k]?.length,
    ),
    [1, 1, 1, 1, 0],
  );
  assert.doesNotMatch(text, /Private|password|token/);

  const zip = await user.call("/me/export.zip");

  assert.equal(zip.status, 200);
  assert.match(zip.headers.get("cache-control") ?? "", /no-store/);

  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  const manifest = Buffer.from(files["roletrail.json"]!).toString();
  const path = "resumes/" + resume.id + ".pdf";

  assert.deepEqual(Object.keys(files).sort(), [path, "roletrail.json"]);
  assert.doesNotMatch(manifest, /Private|password|token|key_cipher/);
  assert.equal(JSON.parse(manifest).resumes[0].file, path);
  assert.equal(Buffer.from(files[path]!).toString(), pdf("x"));

  const remove = (value: string) =>
    user.call("/me", { password: value }, {}, "DELETE");

  assert.equal((await remove("wrong")).status, 403);
  assert.equal((await user.call("/auth/me")).status, 200);
  assert.equal((await remove(password)).status, 204);
  assert.equal((await user.call("/auth/me")).status, 401);

  const left = await pool.query("SELECT FROM applications WHERE id = $1", [
    application.id,
  ]);

  assert.equal(left.rowCount, 0);
  assert.equal(
    (await json<{ total: number }>(other.call("/applications"))).total,
    1,
  );
});

const nothing = {
  action: "update",
  company: null,
  role: null,
  url: null,
  stage: null,
  outcome: null,
  nextAction: null,
  date: null,
  resume: null,
  reply: "",
};

async function mockAi(t: TestContext) {
  const state = {
    answer: {} as object,
    beforeVerify: undefined as undefined | (() => Promise<void>),
    beforeReply: undefined as undefined | (() => Promise<void>),
    status: 200,
    requests: [] as string[],
    keys: [] as unknown[],
  };
  const server = createServer(async (req, res) => {
    let data = "";

    for await (const chunk of req) data += chunk;

    if (req.url === "/api/intents") {
      state.requests.push(data);
      await state.beforeReply?.();
    }

    if (req.url === "/api/keys/verify") await state.beforeVerify?.();

    if (req.method === "POST") state.keys.push(req.headers["x-provider-key"]);

    res.writeHead(state.status, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify(
        req.url === "/api/models"
          ? [
              {
                provider: "OpenAI",
                configured: true,
                models: [{ id: "m1", name: "M1" }],
              },
              {
                provider: "Anthropic",
                configured: false,
                models: [
                  { id: "c1", name: "C1" },
                  { id: "c2", name: "C2" },
                ],
              },
            ]
          : state.status === 200
            ? { ...nothing, ...state.answer }
            : { message: "Provider limit reached" },
      ),
    );
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();

  assert(address && typeof address !== "string");
  process.env.AI_URL = "http://127.0.0.1:" + address.port;
  t.after(() => {
    server.close();
    delete process.env.AI_URL;
    delete process.env.AI_OWNER_EMAIL;
  });

  return state;
}

test(
  "the assistant runs the same commands as manual edits",
  database,
  async (t) => {
    const ai = await mockAi(t);
    const base = await start(t);
    const user = await account(t, base);
    const other = await account(t, base);
    const say = (
      answer: object,
      selectedId: string | null = null,
      requestId: string = randomUUID(),
    ) => {
      ai.answer = answer;

      return user.call("/assistant/messages", {
        requestId,
        text: "message",
        selectedId,
      });
    };

    // Without an owner email nobody can spend the server's keys.
    assert.equal((await say({})).status, 400);
    process.env.AI_OWNER_EMAIL = user.email;
    assert.equal((await say({})).status, 400);

    const connect = (who: Account, model: string, provider = "OpenAI") =>
      who.call("/me/ai-connection", { provider, model }, {}, "PUT");

    assert.equal((await connect(user, "unknown")).status, 400);
    assert.equal((await connect(user, "m1", "Anthropic")).status, 400);
    assert.equal((await connect(other, "m1")).status, 400);
    assert.equal((await connect(user, "m1")).status, 200);

    const offered = await json<{ providers: { serverKey: boolean }[] }>(
      other.call("/ai/models"),
    );

    assert.ok(offered.providers.every((p) => !p.serverKey));
    assert.equal(ai.requests.length, 0);

    const created = await json<Reply>(
      say({ action: "create", company: "Kite Labs", role: "Backend" }),
    );

    assert.equal(created.kind, "created");

    const kite = created.application!.id;
    const again = await json<Reply>(
      say({ action: "create", company: "kite labs", role: "backend" }),
    );

    assert.equal(again.kind, "message");
    assert.equal(again.application?.id, kite);

    // A retry neither calls the model nor changes the record again.
    const requestId = randomUUID();
    const calls = ai.requests.length;
    const rejection = { stage: "Technical", outcome: "Rejected" };
    const changed = await json<Reply>(say(rejection, kite, requestId));

    assert.equal(changed.kind, "changed");
    assert.equal(changed.application?.version, 2);
    assert.deepEqual(await json(say(rejection, kite, requestId)), changed);
    assert.equal(ai.requests.length, calls + 1);
    assert.equal((await events(user, kite))[0]?.source, "assistant");

    const undone = await json<Reply>(say({ action: "undo" }, kite));

    assert.equal(undone.kind, "undone");
    assert.equal(undone.application?.stage, "Applied");

    // An attached PDF is used even if the message does not name it.
    const file = await json<{ id: string }>(
      user.call("/resumes", upload(pdf("x"), "Backend")),
      201,
    );

    ai.answer = { action: "update" };

    const attach = (who: Account, selectedId: string) =>
      who.call("/assistant/messages", {
        requestId: randomUUID(),
        text: "Here is the resume I sent",
        selectedId,
        resumeVersionId: file.id,
      });

    assert.equal((await json<Reply>(attach(user, kite))).kind, "changed");
    assert.match(ai.requests.at(-1)!, /"attached":"Backend v1"/);
    assert.equal(
      (await json<Application>(user.call("/applications/" + kite))).resume
        ?.versionId,
      file.id,
    );

    await json(user.call("/resumes", upload(pdf("other"), "Backend")), 201);

    const ambiguous = await json<Reply>(
      say({ resume: "Backend v1", stage: "Offer" }, kite),
    );

    assert.match(ambiguous.text, /Several resumes/);
    ai.answer = { action: "update", resume: "Backend v1" };
    await json<Reply>(attach(user, kite));
    assert.equal(
      (await json<Application>(user.call("/applications/" + kite))).resume
        ?.versionId,
      file.id,
    );

    // Ambiguous names change nothing until the user picks a row.
    await add(user, { role: "Platform" });

    const choose = await json<Reply>(say({ company: "Kite", stage: "HR" }));

    assert.equal(choose.kind, "choose");
    assert.equal(choose.choices?.length, 2);
    assert.ok(choose.choices?.every((c) => c.appliedDay));
    assert.equal(
      choose.choices?.find((c) => c.id === kite)?.resumeName,
      "Backend v1",
    );
    assert.deepEqual(choose.change?.changes, { stage: "HR" });

    const target = choose.choices![0]!;
    const picked = await json<Receipt>(
      patch(user, target.id, { version: target.version, ...choose.change }),
    );

    assert.equal(picked.application.stage, "HR");

    for (const answer of [
      { stage: "HR" },
      { company: "Unknown", stage: "HR" },
      { company: "Kite", role: "Platform" },
      { action: "create", company: "Orbit" },
      { company: "Kite", role: "Platform", stage: "HR", date: "2999-01-01" },
      { company: "Kite", role: "Platform", resume: "Missing v1" },
      { action: "other", reply: "Hello" },
    ])
      assert.equal((await json<Reply>(say(answer))).kind, "message");

    const posting = "https://example.com/jobs/543";
    const linked = await add(user, { company: "Link Labs", url: posting });
    const linkMessage = (answer: object, selectedId: string | null = null) => {
      ai.answer = { ...answer, url: posting + "?utm_source=mail" };

      return user.call("/assistant/messages", {
        requestId: randomUUID(),
        text: "Update " + posting + "?utm_source=mail",
        selectedId,
        resumeVersionId: file.id,
      });
    };

    const draft = await json<Reply>(
      linkMessage({ action: "create", company: "Link Labs" }),
    );

    assert.equal(draft.draft?.resumeVersionId, file.id);
    assert.equal(draft.draft?.url, posting + "?utm_source=mail");
    assert.equal(
      (await json<Reply>(linkMessage({ stage: "Final" }, kite))).kind,
      "message",
    );

    for (const action of ["update", "undo"]) {
      assert.equal(
        (
          await json<Reply>(
            say({ action, company: "Link Labs", stage: "Final" }, kite),
          )
        ).kind,
        "message",
      );
    }

    assert.equal(
      (
        await json<Reply>(
          linkMessage({ role: "Different role", stage: "Final" }),
        )
      ).kind,
      "message",
    );
    assert.equal(
      (await json<Reply>(say({ company: "Link", stage: "Final" }))).kind,
      "choose",
    );
    assert.equal(
      (
        await json<Application>(
          user.call("/applications/" + linked.application.id),
        )
      ).version,
      1,
    );

    const result = await json<Reply>(linkMessage({ stage: "HR" }));

    assert.equal(result.application?.id, linked.application.id);
    assert.equal(
      (
        await json<Application>(
          user.call("/applications/" + linked.application.id),
        )
      ).url,
      posting,
    );
    await add(user, {
      company: "Link Labs",
      url: posting,
      allowDuplicate: true,
    });
    assert.equal(
      (await json<Reply>(linkMessage({ stage: "Final" }))).kind,
      "choose",
    );

    // Another account's application cannot be selected or named.
    const foreign = await add(other, { company: "Secret Corp" });

    assert.equal((await say({}, foreign.application.id)).status, 404);
    assert.equal(
      (await json<Reply>(say({ company: "Secret Corp", stage: "HR" }))).kind,
      "message",
    );
    assert.ok(!ai.requests.some((r) => r.includes("Secret")));

    // A provider failure changes nothing and the same message can be retried.
    const failed = randomUUID();

    ai.status = 502;
    assert.equal((await say({ stage: "Final" }, kite, failed)).status, 502);
    ai.status = 200;
    assert.equal(
      (await json<Reply>(say({ stage: "Final" }, kite, failed))).kind,
      "changed",
    );

    const history = await json<{ reply: Reply }[]>(
      user.call("/assistant/messages"),
    );

    assert.equal(history.at(-1)?.reply.kind, "changed");
    assert.deepEqual(await json(other.call("/assistant/messages")), []);
    ai.beforeReply = async () => {
      assert.equal((await connect(user, "m1")).status, 200);
    };
    assert.equal((await say({ stage: "Offer" }, kite)).status, 409);
    assert.equal(
      (await json<Application>(user.call("/applications/" + kite))).stage,
      "Final",
    );
    ai.beforeReply = undefined;
    assert.equal(
      (await user.call("/me/ai-connection", undefined, {}, "DELETE")).status,
      204,
    );
    assert.equal((await say({})).status, 400);
  },
);

test(
  "personal keys are encrypted, isolated and never returned",
  database,
  async (t) => {
    const ai = await mockAi(t);

    process.env.AI_KEYS_SECRET = "ab".repeat(32);
    t.after(() => delete process.env.AI_KEYS_SECRET);

    const base = await start(t);
    const user = await account(t, base);
    const other = await account(t, base);
    const key = "sk-ant-personal-key-1234";
    const connect = (body: object, who = user) =>
      who.call("/me/ai-connection", body, {}, "PUT");
    const claude = { provider: "Anthropic", model: "c1" };
    const say = (who = user) =>
      who.call("/assistant/messages", {
        requestId: randomUUID(),
        text: "message",
      });

    ai.answer = { action: "other", reply: "Hi" };

    assert.equal((await connect(claude)).status, 400);
    assert.equal((await connect({ ...claude, key: "short" })).status, 400);
    assert.equal(
      (await connect({ provider: "OpenAI", model: "m1", key })).status,
      403,
    );
    assert.deepEqual(ai.keys, []);

    // A rejected key is not saved.
    ai.status = 400;
    assert.equal((await connect({ ...claude, key })).status, 400);
    ai.status = 200;
    assert.deepEqual(await json(user.call("/me/ai-connection")), {
      connection: null,
    });

    const expected = { connection: { ...claude, keyHint: "1234" } };

    assert.deepEqual(await json(connect({ ...claude, key })), expected);
    assert.deepEqual(await json(user.call("/me/ai-connection")), expected);

    const { rows } = await pool.query(
      "SELECT * FROM ai_connections WHERE provider = 'Anthropic'",
    );
    const row = rows.find((r) => r.key_hint === "1234");

    assert.ok(!row.key_cipher.includes(key));
    assert.doesNotMatch(await (await user.call("/me/export")).text(), /sk-ant/);

    ai.keys.length = 0;
    await json(say());
    assert.deepEqual(ai.keys, [key]);

    // Changing the model keeps the saved key.
    assert.deepEqual(await json(connect({ ...claude, model: "c2" })), {
      connection: { provider: "Anthropic", model: "c2", keyHint: "1234" },
    });

    // A row copied to another account cannot be decrypted there.
    await pool.query(
      `INSERT INTO ai_connections (owner_id, provider, model, key_cipher, key_hint)
     SELECT id, 'Anthropic', 'c1', $2, '1234' FROM users WHERE email = $1`,
      [other.email, row.key_cipher],
    );
    ai.keys.length = 0;
    assert.equal((await say(other)).status, 400);

    // The same happens after the secret changes.
    process.env.AI_KEYS_SECRET = "cd".repeat(32);
    assert.equal((await say()).status, 400);
    assert.deepEqual(ai.keys, []);

    process.env.AI_USER_KEY_PROVIDERS = "none";

    const disabled = await json<{ connection: { unavailable: boolean } }>(
      user.call("/me/ai-connection"),
    );

    assert.equal(disabled.connection.unavailable, true);
    process.env.AI_USER_KEY_PROVIDERS = "Anthropic";
    ai.beforeVerify = async () => {
      assert.equal(
        (await user.call("/me/ai-connection", undefined, {}, "DELETE")).status,
        204,
      );
    };
    assert.equal((await connect({ ...claude, key })).status, 409);
    assert.deepEqual(await json(user.call("/me/ai-connection")), {
      connection: null,
    });
  },
);

test(
  "repeated failed sign-ins are paused",
  { skip: process.env.TEST_POSTGRES !== "1" || process.env.TEST_REDIS !== "1" },
  async (t) => {
    const user = await account(t, await start(t));
    const login = (value: string) =>
      user.call("/auth/login", { email: user.email, password: value });

    for (let attempt = 0; attempt < 10; attempt++)
      assert.equal((await login("wrong")).status, 401);

    assert.equal((await login(password)).status, 429);
  },
);

test.after(() => {
  closeRedis();

  return pool.end();
});
