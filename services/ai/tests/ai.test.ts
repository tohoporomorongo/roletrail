import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import test, { type TestContext } from "node:test";
import type { ResponseCreateParams } from "openai/resources/responses/responses";
import { createAiApp } from "../src/server.js";
import { CatalogClient } from "../src/shared/catalog.client.js";
import { createApp } from "../../api/src/server.js";
import { VacanciesService } from "../../api/src/vacancies/vacancies.service.js";
import { searchVacancies } from "../src/chat/search.js";

const args = {
  title: "Node.js",
  keyword: null,
  city: null,
  format: "remote",
  currency: "AUD",
  period: "year",
  salary_min: 130000,
  salary_max: null,
  starting_salary: true,
};
const messages = [{ role: "user", content: "Find a Node.js job" }];
const tool = {
  type: "function_call",
  name: "search_vacancies",
  arguments: JSON.stringify(args),
  call_id: "call_1",
};
const complete = (output: unknown[] = []) => ({
  type: "response.completed",
  response: { output },
});
const delta = { type: "response.output_text.delta", delta: "Found jobs." };

function frame(event: unknown) {
  return "data: " + JSON.stringify(event) + "\n\n";
}

function stream(res: ServerResponse, ...events: unknown[]) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.end(events.map(frame).join(""));
}

async function setup(
  t: TestContext,
  respond: (res: ServerResponse, index: number) => void,
) {
  const requests: ResponseCreateParams[] = [];
  const mock = createServer(async (req, res) => {
    let data = "";

    for await (const chunk of req) data += chunk;

    requests.push(JSON.parse(data));
    respond(res, requests.length);
  });

  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");

  const address = mock.address();

  assert(address && typeof address !== "string");
  process.env.OPENAI_API_KEY = "test-only";
  process.env.OPENAI_BASE_URL = "http://127.0.0.1:" + address.port + "/v1";
  // Run both Nest applications on ephemeral ports, including the callback from the AI tool.
  process.env.API_URL = "http://127.0.0.1:1";

  const ai = await createAiApp();

  await ai.listen(0, "127.0.0.1");
  process.env.AI_URL = await ai.getUrl();

  const app = await createApp();
  const cards = t.mock.method(app.get(VacanciesService), "cards", async () => [
    ...[1, 2].map((id) => ({
      id,
      title: "Node.js",
      company: "Test",
      city: "Sydney",
      format: "remote",
      salary: "A$140k",
    })),
  ]);

  await app.listen(0, "127.0.0.1");
  t.after(async () => {
    mock.closeAllConnections();
    mock.close();
    await app.close();
    await ai.close();
  });

  const base = await app.getUrl();

  process.env.API_URL = base;

  function post(path = "chat", body: unknown = { messages }) {
    return fetch(base + "/api/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  return { post, requests, cards };
}

test("agent passes typed filters and replays tool results and reasoning", async (t) => {
  const reasoning = { type: "reasoning", id: "rs_1", summary: [] };
  const { post, requests, cards } = await setup(t, (res, n) =>
    n === 1
      ? stream(res, complete([reasoning, tool]))
      : stream(res, delta, complete()),
  );
  const response = await post();

  assert.match(
    response.headers.get("content-type") ?? "",
    /text\/event-stream/,
  );
  assert.equal(
    await response.text(),
    frame({ type: "text", text: delta.delta }) + frame({ type: "done" }),
  );
  assert.equal(requests.length, 2);

  const search = requests[0]?.tools?.[0];

  assert.ok(search?.type === "function");
  assert.equal(search.strict, true);
  assert.equal(requests[0]?.parallel_tool_calls, false);
  assert.equal(requests[0]?.max_output_tokens, 1024);
  assert.deepEqual(cards.mock.calls[0]?.arguments[0], {
    title: "Node.js",
    format: "remote",
    currency: "AUD",
    period: "year",
    salary_min: 130000,
    starting_salary: true,
  });

  const input = requests[1]?.input;

  assert.ok(Array.isArray(input));
  assert.deepEqual(input.slice(0, -1), [...messages, reasoning, tool]);

  const result = input.at(-1);

  assert.ok(result?.type === "function_call_output");
  assert.equal(result.call_id, tool.call_id);
  assert.ok(typeof result.output === "string");
  assert.equal(JSON.parse(result.output).count, 2);
});

test("invalid or ambiguous filters never reach the database", async () => {
  const jobs = new CatalogClient();

  for (const value of [
    "{",
    JSON.stringify({ ...args, currency: null }),
    JSON.stringify({ ...args, salary_max: 1 }),
    JSON.stringify({ ...args, other: true }),
  ]) {
    assert.ok(
      "error" in
        (await searchVacancies(value, jobs, AbortSignal.timeout(1000))),
    );
  }
});

for (const extra of [false, true]) {
  test("fifth step reserves a final answer, extra call " + extra, async (t) => {
    const { post, requests } = await setup(t, (res, n) =>
      n < 5 || extra
        ? stream(res, complete([tool]))
        : stream(res, delta, complete()),
    );
    const text = await (await post()).text();

    assert.equal(requests.length, 5);
    assert.equal(requests[4]?.tool_choice, "none");
    assert.match(text, extra ? /"error"/ : /Found jobs/);
  });
}

test("the two retries are shared across tool calls", async (t) => {
  const { post, requests } = await setup(t, (res, n) => {
    if (n === 2) return stream(res, complete([tool]));

    res.writeHead(n === 1 ? 429 : 503);
    res.end("{}");
  });

  assert.match(await (await post()).text(), /"error"/);
  assert.equal(requests.length, 4);
});

test("permanent errors are not retried", async (t) => {
  const { post, requests } = await setup(t, (res) => {
    res.writeHead(401);
    res.end("{}");
  });

  assert.match(await (await post()).text(), /"error"/);
  assert.equal(requests.length, 1);
});

test(
  "a partial stream is delivered immediately and never replayed",
  { timeout: 5000 },
  async (t) => {
    let finish: (() => void) | undefined;
    const { post, requests } = await setup(t, (res) => {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(frame(delta));
      finish = () => res.end(frame({ type: "response.incomplete" }));
    });
    const response = await post();
    const reader = response
      .body!.pipeThrough(new TextDecoderStream())
      .getReader();

    assert.match((await reader.read()).value ?? "", /Found jobs/);
    assert.ok(finish);
    finish();

    let rest = "";

    for (;;) {
      const part = await reader.read();

      if (part.done) break;

      rest += part.value;
    }

    assert.match(rest, /error.*\n\ndata: .*done/s);
    assert.equal(requests.length, 1);
  },
);

test("reject invalid requests before model access", async (t) => {
  const { post, requests } = await setup(t, (res) => res.end());

  assert.equal((await post("chat", { messages: [] })).status, 422);
  assert.equal(
    (await post("chat", { messages: [{ role: "system", content: "x" }] }))
      .status,
    422,
  );
  assert.equal((await post("vacancies/analyze", { text: " " })).status, 422);
  assert.equal(requests.length, 0);
});

test("analysis uses structured output and rejects incomplete responses", async (t) => {
  const data = {
    title: "Backend",
    company: "Example",
    salary_from: null,
    salary_to: null,
    currency: null,
    format: null,
    skills: ["SQL"],
    match: { score: 80, strengths: ["SQL"], gaps: [] },
  };
  const { post, requests } = await setup(t, (res, n) => {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        status: n === 1 ? "completed" : "incomplete",
        output:
          n === 1
            ? [
                {
                  type: "message",
                  content: [
                    { type: "output_text", text: JSON.stringify(data) },
                  ],
                },
              ]
            : [],
      }),
    );
  });
  const analyze = () => post("vacancies/analyze", { text: "Backend role" });
  const response = await analyze();

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), data);
  assert.equal(requests[0]?.text?.format?.type, "json_schema");

  const input = requests[0]?.input;

  assert.ok(typeof input === "string");
  assert.ok(JSON.parse(input).resume);
  assert.equal((await analyze()).status, 502);
});

test(
  "cancelling a streamed reply closes the model connection through both services",
  { timeout: 5000 },
  async (t) => {
    let disconnected!: Promise<unknown>;
    const { post } = await setup(t, (res) => {
      disconnected = once(res, "close");
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(frame(delta));
    });
    const response = await post();
    const reader = response.body!.getReader();

    assert.equal((await reader.read()).done, false);
    await reader.cancel();
    await disconnected;
  },
);
