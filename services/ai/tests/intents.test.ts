import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import { createAiApp } from "../src/server.js";

const intent = {
  action: "update",
  company: "Kite Labs",
  role: null,
  url: null,
  stage: "Technical",
  outcome: "Rejected",
  nextAction: null,
  date: "2026-12-27",
  resume: null,
  reply: "",
};
const names = [
  "AI_SERVICE_TOKEN",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_BASE_URL",
];

async function setup(t: TestContext, serviceToken = "") {
  const state = {
    status: 200,
    stop: "end_turn",
    calls: [] as {
      url: string;
      auth: string;
      body: Record<string, unknown>;
    }[],
  };
  const mock = createServer(async (req, res) => {
    let data = "";

    for await (const chunk of req) data += chunk;

    data ||= "{}";
    state.calls.push({
      url: req.url!,
      auth: req.headers.authorization!,
      body: JSON.parse(data),
    });
    res.writeHead(state.status, { "Content-Type": "application/json" });

    const text = JSON.stringify(intent);

    res.end(
      JSON.stringify(
        state.status !== 200
          ? { error: { message: "secret provider details" } }
          : req.url === "/v1/messages"
            ? {
                stop_reason: state.stop,
                content: [{ type: "thinking" }, { type: "text", text }],
              }
            : {
                status: "completed",
                output: [
                  {
                    type: "message",
                    content: [{ type: "output_text", text, annotations: [] }],
                  },
                ],
              },
      ),
    );
  });

  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");

  const address = mock.address();

  assert(address && typeof address !== "string");

  const saved = names.map((name) => [name, process.env[name]] as const);
  const base = "http://127.0.0.1:" + address.port;

  process.env.AI_SERVICE_TOKEN = serviceToken;
  process.env.OPENAI_API_KEY = "openai-test";
  process.env.OPENAI_BASE_URL = base + "/v1";
  process.env.ANTHROPIC_API_KEY = "anthropic-test";
  process.env.ANTHROPIC_BASE_URL = base;

  const app = await createAiApp();

  await app.listen(0, "127.0.0.1");

  const url = await app.getUrl();

  t.after(async () => {
    mock.close();
    await app.close();

    for (const [name, value] of saved)
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  });

  const post = (path: string, body: object, key?: string) =>
    fetch(url + "/api/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { "X-Provider-Key": key } : {}),
      },
      body: JSON.stringify(body),
    });
  const ask = (
    provider: string,
    model: string,
    keySource = "server",
    key?: string,
  ) =>
    post(
      "intents",
      {
        provider,
        model,
        keySource,
        text: "Failed the technical interview at Kite Labs yesterday",
        today: "2026-12-28",
        selected: null,
        resumes: [],
      },
      key,
    );

  return { state, ask, post, url };
}

const choices = [
  ["OpenAI", "gpt-6.1-terra", "/v1/responses", "Bearer openai-test"],
  ["Anthropic", "claude-sonnet-5-6", "/v1/messages", "Bearer anthropic-test"],
] as const;

test("each provider gets its own key and returns the same intent", async (t) => {
  const { state, ask } = await setup(t);

  for (const [provider, model, path, auth] of choices) {
    const response = await ask(provider, model);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), intent);

    const call = state.calls.pop();

    assert.equal(call?.url, path);
    assert.equal(call?.auth, auth);
    assert.equal(call?.body.model, model);
  }
});

test("failures never retry or switch provider and hide details", async (t) => {
  const { state, ask } = await setup(t);

  for (const [provider, model] of choices)
    for (const status of [401, 429, 500]) {
      state.status = status;
      state.calls.length = 0;

      const response = await ask(provider, model);

      assert.equal(response.status, 502);
      assert.doesNotMatch(await response.text(), /secret/);
      assert.equal(state.calls.length, 1);
    }

  state.status = 200;
  state.stop = "max_tokens";
  assert.equal((await ask("Anthropic", "claude-sonnet-5-6")).status, 502);
});

test("missing keys and unknown models make no call", async (t) => {
  const { state, ask, url } = await setup(t);

  assert.equal((await ask("OpenAI", "claude-sonnet-5-6")).status, 503);
  assert.equal((await ask("Other", "gpt-6.1-terra")).status, 422);
  delete process.env.ANTHROPIC_API_KEY;
  assert.equal((await ask("Anthropic", "claude-sonnet-5-6")).status, 503);
  assert.equal(state.calls.length, 0);

  const models = await (await fetch(url + "/api/models")).json();

  assert.deepEqual(
    models.map((m: { configured: boolean }) => m.configured),
    [true, false],
  );
});

test("a configured service token protects every model endpoint", async (t) => {
  const { state, ask, url } = await setup(t, "service-secret");

  assert.equal((await ask("OpenAI", "gpt-6.1-terra")).status, 401);

  for (const path of ["models", "chat", "vacancies/analyze", "Models"])
    assert.equal(
      (await fetch(url + "/api/" + path, { method: "POST" })).status,
      401,
      path,
    );

  const models = (token: string) =>
    fetch(url + "/api/models", {
      headers: { Authorization: "Bearer " + token },
    });

  assert.equal((await models("wrong")).status, 401);
  assert.equal((await models("service-secret")).status, 200);
  assert.equal((await fetch(url + "/health")).status, 200);
  assert.equal(state.calls.length, 0);
});

test("personal keys replace the server key and never fall back to it", async (t) => {
  const { state, ask, post } = await setup(t);

  for (const [provider, model] of choices) {
    assert.equal((await ask(provider, model, "user", "mine")).status, 200);
    assert.equal(state.calls.pop()?.auth, "Bearer mine");
    assert.equal((await ask(provider, model, "user")).status, 503);

    // Checking a key reads model metadata without any user content.
    const body = { provider, model, keySource: "user" };

    assert.equal((await post("keys/verify", body, "mine")).status, 200);

    const call = state.calls.pop();

    assert.equal(call?.url, "/v1/models/" + model);
    assert.equal(call?.auth, "Bearer mine");
    assert.deepEqual(call?.body, {});

    for (const [status, expected] of [
      [401, 400],
      [404, 400],
      [500, 502],
    ] as const) {
      state.status = status;
      assert.equal((await post("keys/verify", body, "mine")).status, expected);
    }

    state.status = 200;
    state.calls.length = 0;
    assert.equal((await post("keys/verify", body)).status, 503);
    assert.equal(state.calls.length, 0);
  }
});
