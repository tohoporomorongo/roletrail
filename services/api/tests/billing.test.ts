import { syncNext } from "../src/billing/worker.js";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import { claimMessage } from "../src/ai/repository.js";
import { dailyLimit, usage } from "../src/billing/access.js";
import { pool } from "../src/database.js";
import { account, client, database, start } from "./helpers.js";

const id = (prefix: string) =>
  prefix + "_" + randomUUID().replaceAll("-", "").slice(0, 26);

test(
  "sandbox checkout, signed changes, read-only expiry and message reservations",
  database,
  async (t) => {
    const env = {
      BILLING_MODE: "sandbox",
      PADDLE_API_KEY: "test_sdbx",
      PADDLE_WEEK: id("pri"),
      PADDLE_MONTH: id("pri"),
      PADDLE_YEAR: id("pri"),
      PADDLE_WEBHOOK_SECRET: randomUUID(),
      PADDLE_CLIENT_TOKEN: "test_abc",
      PADDLE_PORTAL_URL: "https://sandbox-customer-portal.paddle.com/test",
    };
    const saved = { ...process.env };

    Object.assign(process.env, env);
    t.after(() => {
      for (const key of Object.keys(env)) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
    });

    const txn = id("txn");
    const sub = id("sub");
    const original = globalThis.fetch;
    let transactions = 0;
    let remote: unknown;
    let lookups = 0;

    t.mock.method(
      globalThis,
      "fetch",
      async (input: string, init: RequestInit) => {
        if (input.startsWith("http://127.0.0.1:")) return original(input, init);

        assert.ok(input.startsWith("https://sandbox-api.paddle.com/"));

        if (input.endsWith("/transactions")) {
          transactions++;
          assert.deepEqual(JSON.parse(String(init.body)), {
            items: [{ price_id: env.PADDLE_MONTH, quantity: 1 }],
          });

          return Response.json({ data: { id: txn } });
        }

        if (input.endsWith("/transactions/" + txn)) {
          lookups++;

          return Response.json({
            data: { id: txn, status: "completed", subscription_id: sub },
          });
        }

        if (input.endsWith("/subscriptions/" + sub))
          return Response.json({ data: remote });

        const price = input.split("/").pop();
        const interval =
          price === env.PADDLE_WEEK
            ? "week"
            : price === env.PADDLE_YEAR
              ? "year"
              : "month";

        return Response.json({
          data: {
            id: price,
            status: "active",
            trial_period: null,
            billing_cycle: { interval, frequency: 1 },
            unit_price: { currency_code: "USD", amount: "500" },
          },
        });
      },
    );

    const base = await start(t);
    const a = await account(t, base);
    const b = await account(t, base);
    const { id: owner } = await a.response.json();
    const guest = client(base);
    const state = async () =>
      (await (await a.call("/billing")).json()).subscription;
    const checkout = () =>
      a.call("/billing/checkout", { interval: "month", cents: 500 });

    assert.equal((await guest.call("/billing")).status, 401);
    assert.equal((await a.call("/applications", {})).status, 402);
    assert.equal(
      (await a.call("/billing/checkout", { interval: "month", cents: 1 }))
        .status,
      409,
    );
    assert.equal((await (await a.call("/billing/prices")).json()).length, 3);

    for (const res of await Promise.all([checkout(), checkout()])) {
      assert.equal(res.status, 201);
      assert.equal((await res.json()).url, "/api/billing/pay?_ptxn=" + txn);
    }

    assert.equal(transactions, 1);
    assert.equal(await state(), null);

    const event = (
      n: number,
      status = "active",
      ends = "2099-01-01T00:00:00Z",
    ) => ({
      event_type: n === 1 ? "subscription.created" : "subscription.updated",
      event_id: id("evt"),
      occurred_at: new Date(n * 1000).toISOString(),
      data: {
        id: sub,
        transaction_id: n === 1 ? txn : null,
        updated_at: new Date(n * 1000).toISOString(),
        items: [{ price: { id: env.PADDLE_MONTH } }],
        status,
        current_billing_period: { ends_at: ends },
        scheduled_change: n === 3 ? { action: "cancel" } : null,
      },
    });
    const deliver = (
      body: unknown,
      age = 0,
      secret: string = env.PADDLE_WEBHOOK_SECRET,
    ) => {
      const ts = Math.floor(Date.now() / 1000) - age;
      const mac = createHmac("sha256", secret)
        .update(ts + ":" + JSON.stringify(body))
        .digest("hex");

      return guest.call("/billing/webhook", body, {
        "Paddle-Signature": "ts=" + ts + ";h1=" + mac,
      });
    };
    const first = event(1);

    assert.equal((await deliver(first, 0, "wrong")).status, 401);
    assert.equal((await deliver(first, 60)).status, 401);
    assert.equal((await deliver(event(2))).status, 409);
    // A stale browser cannot claim a different account's transaction.
    assert.equal(
      (await b.call("/billing/refresh", { transaction_id: txn })).status,
      200,
    );
    assert.equal(lookups, 0);
    remote = { ...first.data, id: id("sub") };
    assert.equal((await a.call("/billing/refresh", {})).status, 502);
    assert.equal(await state(), null);
    remote = first.data;
    assert.equal((await a.call("/billing/refresh", {})).status, 200);
    assert.equal((await state()).writable, true);
    assert.equal((await deliver(first)).status, 200);
    assert.equal((await deliver(first)).status, 200);
    assert.equal((await state()).writable, true);
    assert.equal((await a.call("/applications", {})).status, 400);
    assert.equal((await b.call("/applications", {})).status, 402);
    assert.equal((await checkout()).status, 409);
    assert.equal((await deliver(event(3))).status, 200);
    assert.equal((await deliver(event(2, "past_due"))).status, 200);
    assert.equal((await state()).cancelling, true);
    assert.equal((await state()).writable, true);
    assert.equal((await deliver(event(4, "past_due"))).status, 200);
    assert.equal((await state()).writable, false);

    const due = () =>
      pool.query(
        "UPDATE sandbox_checkouts SET check_after=now() WHERE transaction_id=$1",
        [txn],
      );

    assert.equal(await syncNext(), false);
    await due();
    remote = null;
    await assert.rejects(syncNext);
    assert.equal(await syncNext(), false);
    assert.equal((await state()).writable, false);
    await due();
    remote = event(5).data;

    const synced = await Promise.all([syncNext(), syncNext()]);

    assert.equal(synced.filter(Boolean).length, 1);
    assert.equal((await state()).writable, true);
    assert.equal(await syncNext(), false);
    assert.equal((await a.call("/billing/refresh", {})).status, 200);
    assert.equal((await state()).writable, true);
    assert.equal((await deliver(event(5))).status, 200);
    assert.equal((await state()).writable, true);

    await pool.query(
      `INSERT INTO assistant_messages(owner_id,request_id,content,provider)
 SELECT $1,gen_random_uuid(),'test','OpenAI' FROM generate_series(1,$2::int)`,
      [owner, dailyLimit - 1],
    );

    const requests = [randomUUID(), randomUUID()];
    const claim = (request: string) =>
      claimMessage(owner, request, "test", "OpenAI");
    const results = await Promise.allSettled(requests.map(claim));
    const won = results.findIndex((r) => r.status === "fulfilled");

    assert.notEqual(won, -1);
    assert.equal(
      results.filter((r) => r.status === "rejected" && r.reason.status === 429)
        .length,
      1,
    );
    assert.deepEqual(await claim(requests[won]!), { reply: null });
    assert.equal(await usage(owner), dailyLimit);
    assert.equal(
      (await deliver(event(6, "active", "2020-01-01T00:00:00Z"))).status,
      200,
    );

    for (const path of [
      "/applications",
      "/assistant/messages",
      "/resumes",
      "/applications/x/interviews",
    ])
      assert.equal((await a.call(path, {})).status, 402, path);

    for (const path of [
      "/applications",
      "/assistant/messages",
      "/resumes",
      "/me/export",
    ])
      assert.equal((await a.call(path)).status, 200, path);

    assert.equal(
      (await a.call("/me/ai-connection", undefined, {}, "DELETE")).status,
      204,
    );
  },
);
