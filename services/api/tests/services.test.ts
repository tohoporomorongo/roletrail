import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createServer as createTcpServer, type AddressInfo } from "node:net";
import test, { type TestContext } from "node:test";
import type { User } from "../src/auth/types.js";
import { pool } from "../src/database.js";
import { closeRedis } from "../src/redis.js";
import { transferPdfs } from "../src/storage/transfer.js";
import { sweepObjects } from "../src/storage/objects.js";
import {
  account,
  client,
  database,
  password,
  pdf,
  start,
  upload,
} from "./helpers.js";

function configure(t: TestContext, values: Record<string, string>) {
  Object.assign(process.env, values);
  t.after(() => {
    for (const name of Object.keys(values)) delete process.env[name];
  });
}

async function mockS3(t: TestContext) {
  const state = {
    files: new Map<string, Buffer>(),
    failing: false,
    corrupt: false,
  };
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];

    for await (const chunk of req) chunks.push(chunk);

    assert.match(
      req.headers.authorization ?? "",
      /^AWS4-HMAC-SHA256 .*\/s3\/aws4_request/,
    );

    const key = req.url!;

    if (state.failing) return res.writeHead(500).end();

    if (req.method === "PUT") state.files.set(key, Buffer.concat(chunks));

    if (req.method === "DELETE") state.files.delete(key);

    const file = state.files.get(key);

    if (req.method === "GET" && !file) return res.writeHead(404).end();

    res.end(
      req.method === "GET" ? (state.corrupt ? "damaged" : file) : undefined,
    );
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  configure(t, {
    S3_ENDPOINT: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    S3_BUCKET: "private",
    S3_ACCESS_KEY_ID: "key",
    S3_SECRET_ACCESS_KEY: "secret",
  });

  return state;
}

test(
  "PDFs move to object storage and never outlive their account",
  database,
  async (t) => {
    const current = await pool.query("SELECT current_schema() AS name");

    assert.match(
      current.rows[0].name,
      /^roletrail_test_[a-f0-9]{32}$/,
      "Use npm test to isolate storage cleanup",
    );

    const s3 = await mockS3(t);
    const base = await start(t);
    const user = await account(t, base);
    const other = await account(t, base);
    const created = await user.call("/resumes", upload(pdf("one"), "Backend"));

    assert.equal(created.status, 201);

    const { resumeId, id } = (await created.json()) as {
      resumeId: string;
      id: string;
    };
    const versions = `/resumes/${resumeId}/versions`;

    assert.equal((await user.call(versions, upload(pdf("two")))).status, 201);
    assert.equal(s3.files.size, 2);

    // Object names reveal nothing about the owner or the resume.
    assert.ok(
      [...s3.files.keys()].every((k) =>
        /^\/private\/resumes\/[\da-f-]{36}$/.test(k),
      ),
    );

    const row = await pool.query(
      "SELECT content FROM resume_versions WHERE id = $1",
      [id],
    );

    assert.equal(row.rows[0].content, null);
    assert.equal(
      await (await user.call(versions + "/1/preview")).text(),
      pdf("one"),
    );
    assert.equal((await other.call(versions + "/1/preview")).status, 404);
    assert.equal((await other.call(versions, upload(pdf("x")))).status, 404);
    assert.equal(s3.files.size, 2);

    // A tampered or replaced file is never served.
    const [name] = [...s3.files.keys()];
    const original = s3.files.get(name!)!;

    s3.files.set(name!, Buffer.from("tampered"));

    const previews = await Promise.all(
      [1, 2].map((v) => user.call(`${versions}/${v}/preview`)),
    );

    assert.deepEqual(previews.map((r) => r.status).sort(), [200, 500]);
    s3.files.set(name!, original);

    // A failed upload leaves no version behind.
    s3.failing = true;
    assert.equal((await user.call(versions, upload(pdf("bad")))).status, 500);
    s3.failing = false;

    const [resume] = (await (await user.call("/resumes")).json()) as {
      versions: unknown[];
    }[];

    assert.equal(resume?.versions.length, 2);

    // An unfinished upload is only removed after its grace period.
    await pool.query(
      "INSERT INTO stale_objects VALUES ('resumes/new', now() + interval '1 hour')",
    );
    s3.files.set("/private/resumes/new", Buffer.from("x"));
    assert.equal(
      (await user.call("/me", { password }, {}, "DELETE")).status,
      204,
    );
    await sweepObjects();
    assert.deepEqual([...s3.files.keys()], ["/private/resumes/new"]);
  },
);

test(
  "migration keeps the database copy until a verified read and safely retries",
  database,
  async (t) => {
    const user = await account(t, await start(t));
    const { id: owner } = (await user.response.json()) as User;
    const original = pdf("migration");
    const created = await user.call("/resumes", upload(original, "Migration"));
    const { id, resumeId } = (await created.json()) as {
      id: string;
      resumeId: string;
    };
    const s3 = await mockS3(t);

    s3.corrupt = true;
    await assert.rejects(transferPdfs(owner), /verification failed/);

    const saved = await pool.query(
      "SELECT content, object_key FROM resume_versions WHERE id=$1",
      [id],
    );

    assert.equal(saved.rows[0].content.toString(), original);
    assert.equal(saved.rows[0].object_key, null);
    s3.corrupt = false;
    assert.equal(await transferPdfs(owner), 1);
    assert.equal(await transferPdfs(owner), 0);
    assert.equal(
      await (
        await user.call("/resumes/" + resumeId + "/versions/1/preview")
      ).text(),
      original,
    );
  },
);

async function mockSmtp(t: TestContext) {
  const mails: { to: string; code: string }[] = [];
  const server = createTcpServer((socket) => {
    let to = "";
    let body: string | undefined;

    socket.on("error", () => {});
    socket.write("220 test\r\n");
    socket.on("data", (data) => {
      for (const line of data.toString().split("\r\n").slice(0, -1)) {
        if (body !== undefined) {
          if (line !== ".") {
            body += line + "\n";
            continue;
          }

          mails.push({ to, code: body.match(/^\d{8}$/m)?.[0] ?? "" });
          body = undefined;
          socket.write("250 ok\r\n");
          continue;
        }

        if (line.startsWith("RCPT")) to = line.match(/<(.+)>/)?.[1] ?? "";

        if (line === "DATA") body = "";

        socket.write(
          line === "DATA"
            ? "354 go\r\n"
            : line === "QUIT"
              ? "221 bye\r\n"
              : "250 ok\r\n",
        );
      }
    });
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  configure(t, {
    SMTP_URL: `smtp://127.0.0.1:${(server.address() as AddressInfo).port}?ignoreTLS=true`,
  });

  return mails;
}

const allowResend = (email: string) =>
  pool.query(
    `UPDATE email_codes SET sent_at = now() - interval '2 minutes'
     WHERE user_id = (SELECT id FROM users WHERE email = $1)`,
    [email],
  );

test(
  "an email must be confirmed before private data opens",
  database,
  async (t) => {
    const mails = await mockSmtp(t);
    const user = await account(t, await start(t));
    const verify = (code: string) => user.call("/auth/verify", { code });

    assert.equal(((await user.response.json()) as User).verified, false);
    assert.equal(mails.length, 1);
    assert.equal(mails[0]?.to, user.email);

    for (const path of ["/applications", "/resumes", "/me/export"])
      assert.equal((await user.call(path)).status, 403, path);

    assert.equal((await user.call("/auth/me")).status, 200);
    assert.equal((await user.call("/auth/verify/resend", {})).status, 429);

    // Five wrong guesses burn the code, even if the sixth is right.
    const wrong = mails[0]!.code === "00000000" ? "11111111" : "00000000";

    for (let guess = 0; guess < 5; guess++)
      assert.equal((await verify(wrong)).status, 400);

    assert.equal((await verify(mails[0]!.code)).status, 400);
    await allowResend(user.email);
    assert.equal((await user.call("/auth/verify/resend", {})).status, 204);

    const { code } = mails[1]!;
    const verified = await verify(code.slice(0, 4) + " " + code.slice(4));

    assert.equal(((await verified.json()) as User).verified, true);
    assert.equal((await user.call("/applications")).status, 200);
    assert.equal((await verify(code)).status, 400);
  },
);

test(
  "a reset code replaces the password and ends other sessions",
  database,
  async (t) => {
    const mails = await mockSmtp(t);
    const base = await start(t);
    const user = await account(t, base);
    const visitor = client(base);
    const ask = (email: string) =>
      visitor.call("/auth/reset/request", { email });
    const next = "another long password";

    // Known and unknown addresses get the same answer.
    assert.equal((await ask("missing@example.com")).status, 202);
    assert.equal((await ask(user.email)).status, 202);

    for (let wait = 0; mails.length < 2 && wait < 100; wait++)
      await new Promise((resolve) => setTimeout(resolve, 20));

    assert.equal(mails.length, 2);

    const [verifyMail, resetMail] = mails;
    const reset = (code: string) =>
      visitor.call("/auth/reset", { email: user.email, code, password: next });

    // Codes work for one purpose only.
    assert.equal((await reset(verifyMail!.code)).status, 400);

    const attempts = await Promise.all(
      [1, 2].map(() => reset(resetMail!.code)),
    );

    assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 400]);
    assert.equal((await user.call("/auth/me")).status, 401);

    const login = (value: string) =>
      client(base).call("/auth/login", { email: user.email, password: value });

    assert.equal((await login(password)).status, 401);

    const signedIn = await login(next);

    assert.equal(((await signedIn.json()) as User).verified, true);
  },
);

test("password reset explains missing email setup", async (t) => {
  const response = await client(await start(t)).call("/auth/reset/request", {
    email: "a@example.com",
  });

  assert.equal(response.status, 503);
});

test.after(() => {
  closeRedis();

  return pool.end();
});

test(
  "both PDF routes require an explicit clean response from clamd when configured",
  database,
  async (t) => {
    const file = pdf("synthetic test");
    const input = Buffer.from(file);
    const frames: Buffer[] = [];
    let answer = "stream: test FOUND\0";
    const scanner = createTcpServer((socket) => {
      let data = Buffer.alloc(0);

      socket.on("data", (chunk) => {
        data = Buffer.concat([data, chunk]);

        if (data.length < 10 + 4 + input.length + 4) return;

        frames.push(data);
        socket.write(answer.slice(0, 3));
        socket.end(answer.slice(3));
      });
    });

    scanner.listen(0, "127.0.0.1");
    await once(scanner, "listening");
    t.after(() => scanner.close());
    configure(t, {
      CLAMD_HOST: "127.0.0.1",
      CLAMD_PORT: String((scanner.address() as AddressInfo).port),
    });

    const user = await account(t, await start(t));
    const create = () => user.call("/resumes", upload(file, "CV"));

    assert.equal((await create()).status, 400);
    assert.deepEqual(await (await user.call("/resumes")).json(), []);
    answer = "stream: OK\0";

    const result = await create();

    assert.equal(result.status, 201);

    const { resumeId } = await result.json();
    const add = () =>
      user.call("/resumes/" + resumeId + "/versions", upload(file));

    answer = "stream: OK";
    assert.equal((await add()).status, 503);
    answer = "stream: failure ERROR\0";
    assert.equal((await add()).status, 503);
    answer = "stream: test FOUND\0";
    assert.equal((await add()).status, 400);
    assert.equal(
      (await (await user.call("/resumes")).json())[0].versions.length,
      1,
    );
    assert.equal(frames.length, 5);

    for (const frame of frames) {
      assert.equal(frame.subarray(0, 10).toString(), "zINSTREAM\0");
      assert.equal(frame.readUInt32BE(10), input.length);
      assert.deepEqual(frame.subarray(14, -4), input);
      assert.equal(frame.readUInt32BE(frame.length - 4), 0);
    }
  },
);
