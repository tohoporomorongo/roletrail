import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Res,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import type { Response } from "express";
import { once } from "node:events";
import OpenAI from "openai";
import { analysisRequest, chatRequest } from "./schemas.js";
import { AiService } from "./ai.service.js";

function event(value: unknown) {
  return "data: " + JSON.stringify(value) + "\n\n";
}

@Controller("api")
export class AiController {
  constructor(@Inject(AiService) private readonly ai: AiService) {}

  @Post("vacancies/analyze")
  @HttpCode(200)
  analyze(@Body() body: unknown) {
    const request = analysisRequest.safeParse(body);
    if (!request.success)
      throw new UnprocessableEntityException("Provide a vacancy description.");
    return this.ai.analyze(request.data.text);
  }

  @Post("chat")
  @HttpCode(200)
  async chat(@Body() body: unknown, @Res() res: Response) {
    const request = chatRequest.safeParse(body);
    if (!request.success)
      throw new UnprocessableEntityException("Invalid chat messages.");
    const disconnect = new AbortController();
    res.once("close", () => disconnect.abort());
    const deadline = AbortSignal.timeout(30000);
    const signal = AbortSignal.any([disconnect.signal, deadline]);
    res.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    try {
      for await (const text of this.ai.chat(request.data.messages, signal)) {
        if (!res.write(event({ type: "text", text })))
          await once(res, "drain", { signal });
      }
    } catch (error) {
      if (res.destroyed) return;
      let message = "The response could not be completed.";
      if (
        deadline.aborted ||
        error instanceof OpenAI.APIConnectionTimeoutError
      ) {
        message = "The chat request timed out. Please try again.";
      } else if (error instanceof ServiceUnavailableException) {
        message = error.message;
      } else if (error instanceof OpenAI.APIError) {
        message = "The OpenAI request failed.";
      }
      res.write(event({ type: "error", message }));
    } finally {
      if (!res.destroyed) res.end(event({ type: "done" }));
    }
  }
}
