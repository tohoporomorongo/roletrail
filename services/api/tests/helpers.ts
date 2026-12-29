import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import type { TestContext } from "node:test";
import { pool } from "../src/database.js";
import { createApp } from "../src/server.js";

export const database = { skip: process.env.TEST_POSTGRES !== "1" };
export const password = "correct horse battery";
export const pdf = (text: string) => `%PDF-1.4\n${text}\n%%EOF\n`;

export async function start(t: TestContext) {
  const server: Server = (await createApp()).getHttpServer();

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });

  const address = server.address();

  assert(address && typeof address !== "string");

  return `http://127.0.0.1:${address.port}/api`;
}

export function client(base: string) {
  let cookie = "";

  async function call(
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
    method = body === undefined ? "GET" : "POST",
  ) {
    const form = body instanceof FormData;
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(form || body === undefined
          ? {}
          : { "Content-Type": "application/json" }),
        ...headers,
      },
      ...(body === undefined
        ? {}
        : { body: form ? body : JSON.stringify(body) }),
    });
    const set = response.headers.get("set-cookie");

    if (set) cookie = set.split(";")[0]!;

    return response;
  }

  return {
    call,
    cookie: () => cookie,
    use: (value: string) => (cookie = value),
  };
}

export async function account(t: TestContext, base: string) {
  const user = client(base);
  const email = `test-${randomUUID()}@example.com`;

  t.after(() => pool.query("DELETE FROM users WHERE email = $1", [email]));

  const response = await user.call("/auth/register", {
    email: email.toUpperCase(),
    password,
    timeZone: "Asia/Tbilisi",
  });

  assert.equal(response.status, 201);

  return { ...user, email, response };
}

export function upload(content: string, label?: string) {
  const form = new FormData();

  if (label) form.set("label", label);

  form.set("file", new Blob([content]), "cv.pdf");

  return form;
}
