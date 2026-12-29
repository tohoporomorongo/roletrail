import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { Provider } from "./models.js";
import { intent, type Intent } from "./schemas.js";

export type Access = { key: string; model: string; signal: AbortSignal };
export type Call = Access & {
  instructions: string;
  input: string;
};

export class ProviderError extends Error {
  constructor(readonly status: number | undefined) {
    super("Provider request failed");
  }
}

const maxTokens = 4000;

const openaiClient = (key: string) =>
  new OpenAI({ apiKey: key, maxRetries: 0 });
const openaiError = (error: unknown) =>
  new ProviderError(
    error instanceof OpenAI.APIError ? error.status : undefined,
  );

async function openai(call: Call): Promise<Intent | null> {
  const client = openaiClient(call.key);

  try {
    const result = await client.responses.parse(
      {
        model: call.model,
        instructions: call.instructions,
        input: call.input,
        text: { format: zodTextFormat(intent, "intent") },
        reasoning: { effort: "medium" },
        max_output_tokens: maxTokens,
        store: false,
      },
      { signal: call.signal },
    );

    return result.status === "completed" ? result.output_parsed : null;
  } catch (error) {
    throw openaiError(error);
  }
}

const reply = z.object({
  stop_reason: z.string().nullable(),
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
});

async function anthropicFetch(path: string, access: Access, body?: unknown) {
  let response;

  try {
    response = await fetch(
      new URL(
        path,
        process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com",
      ),
      {
        method: body ? "POST" : "GET",
        redirect: "error",
        signal: access.signal,
        headers: {
          Authorization: "Bearer " + access.key,
          "anthropic-version": "2026-10-21",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
  } catch {
    throw new ProviderError(undefined);
  }

  if (!response.ok) {
    await response.body?.cancel();
    throw new ProviderError(response.status);
  }

  return response;
}

// https://platform.claude.com/docs/en/build-with-claude/structured-outputs
async function anthropic(call: Call): Promise<Intent | null> {
  const schema = z.toJSONSchema(intent);

  delete schema.$schema;

  const response = await anthropicFetch("/v1/messages", call, {
    model: call.model,
    max_tokens: maxTokens,
    system: call.instructions,
    messages: [{ role: "user", content: call.input }],
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema },
    },
  });
  const result = reply.safeParse(await response.json().catch(() => null));

  if (!result.success || result.data.stop_reason !== "end_turn") return null;

  // Thinking blocks can come before the answer.
  const text = result.data.content
    .filter((b) => b.type === "text")
    .at(-1)?.text;

  try {
    return intent.parse(JSON.parse(text ?? ""));
  } catch {
    return null;
  }
}

export const adapters: Record<
  Provider,
  (call: Call) => Promise<Intent | null>
> = { OpenAI: openai, Anthropic: anthropic };

// Model metadata is free and proves both the key and access to the model.
export const verifiers: Record<Provider, (access: Access) => Promise<void>> = {
  async OpenAI({ key, model, signal }) {
    try {
      await openaiClient(key).models.retrieve(model, { signal });
    } catch (error) {
      throw openaiError(error);
    }
  },
  async Anthropic(access) {
    const response = await anthropicFetch(
      "/v1/models/" + encodeURIComponent(access.model),
      access,
    );

    await response.body?.cancel();
  },
};
