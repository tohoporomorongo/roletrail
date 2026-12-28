import {
  BadGatewayException,
  Body,
  Controller,
  HttpException,
  Inject,
  Post,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { once } from "node:events";
import { AssistantClient } from "./assistant.client.js";

@Controller("api")
export class AssistantController {
  constructor(
    @Inject(AssistantClient) private readonly client: AssistantClient,
  ) {}

  @Post("chat")
  chat(@Body() body: unknown, @Res() res: Response) {
    return this.forward("chat", body, res);
  }

  @Post("vacancies/analyze")
  analyze(@Body() body: unknown, @Res() res: Response) {
    return this.forward("vacancies/analyze", body, res);
  }

  private async forward(
    path: "chat" | "vacancies/analyze",
    body: unknown,
    res: Response,
  ) {
    const disconnected = new AbortController();

    res.once("close", () => disconnected.abort());

    const signal = AbortSignal.any([
      disconnected.signal,
      AbortSignal.timeout(35000),
    ]);
    const upstream = await this.client.post(path, body, signal);

    if (!upstream.ok) {
      const error = await upstream.json().catch(() => null);

      throw new HttpException(
        typeof error?.message === "string"
          ? error.message
          : "AI request failed.",
        upstream.status,
      );
    }

    const type = path === "chat" ? "text/event-stream" : "application/json";

    if (
      !upstream.body ||
      !upstream.headers.get("content-type")?.startsWith(type)
    ) {
      await upstream.body?.cancel();
      throw new BadGatewayException("Invalid AI response.");
    }

    res.status(200).set({
      "Content-Type": type + "; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();

    try {
      for await (const chunk of upstream.body) {
        if (!res.write(chunk)) await once(res, "drain", { signal });
      }

      res.end();
    } catch {
      res.destroy();
    }
  }
}
