import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import OpenAI from "openai";

import type {
  ResponseInput,
  ResponseOutputItem,
} from "openai/resources/responses/responses";
import { MODEL } from "../config.js";
import { CatalogClient } from "../shared/catalog.client.js";
import type { Messages } from "./schemas.js";
import { searchTool, searchVacancies } from "./search.js";

const chatPrompt = readFileSync(
  new URL("../../prompts/chat.md", import.meta.url),
  "utf8",
);
const maxSteps = 5;

function transient(error: unknown) {
  return (
    error instanceof OpenAI.APIConnectionError ||
    (error instanceof OpenAI.APIError &&
      error.status !== undefined &&
      (error.status >= 500 || [408, 409, 429].includes(error.status)))
  );
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(OpenAI) private readonly client: OpenAI | null,
    @Inject(CatalogClient) private readonly catalog: CatalogClient,
  ) {}

  async *chat(messages: Messages, signal: AbortSignal) {
    if (!this.client)
      throw new ServiceUnavailableException("OpenAI is not configured.");

    const input: ResponseInput = [...messages];
    let retries = 0;

    for (let step = 1; step <= maxSteps; step++) {
      const final = step === maxSteps;
      let stream;

      // Only retry opening a stream. A partial reply must never be replayed.
      while (true) {
        signal.throwIfAborted();

        try {
          stream = await this.client.responses.create(
            {
              model: MODEL,
              instructions: chatPrompt,
              input,
              tools: [searchTool],
              tool_choice: final ? "none" : "auto",
              parallel_tool_calls: false,
              max_output_tokens: 1024,
              stream: true,
            },
            { signal, maxRetries: 0 },
          );
          break;
        } catch (error) {
          if (!transient(error) || retries >= 2) throw error;

          await delay(500 * 2 ** retries, undefined, { signal });
          retries++;
        }
      }

      let output: ResponseOutputItem[] | undefined;

      for await (const event of stream) {
        signal.throwIfAborted();

        if (
          event.type === "response.output_text.delta" ||
          event.type === "response.refusal.delta"
        )
          yield event.delta;

        if (event.type === "response.completed") {
          output = event.response.output;
          break;
        }

        if (
          ["response.failed", "response.incomplete", "error"].includes(
            event.type,
          )
        )
          throw new Error("Incomplete response");
      }

      if (!output) throw new Error("Missing completion");

      const call = output.find((item) => item.type === "function_call");

      if (!call) return;

      if (final || call.name !== searchTool.name)
        throw new Error("Unexpected tool");

      const result = await searchVacancies(
        call.arguments,
        this.catalog,
        signal,
      );

      input.push(
        ...output.filter(
          (item) =>
            item.type === "message" ||
            item.type === "function_call" ||
            item.type === "reasoning",
        ),
        {
          type: "function_call_output",
          call_id: call.call_id,
          output: JSON.stringify(result),
        },
      );
    }
  }
}
