import {
  Injectable,
  ServiceUnavailableException,
  GatewayTimeoutException,
} from "@nestjs/common";

import { serviceHeaders } from "../ai/service-token.js";

@Injectable()
export class AssistantClient {
  private readonly base = process.env.AI_URL ?? "http://127.0.0.1:8000";

  async post(
    path: "chat" | "vacancies/analyze",
    body: unknown,
    signal: AbortSignal,
  ) {
    try {
      return await fetch(new URL("/api/" + path, this.base), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...serviceHeaders() },
        body: JSON.stringify(body),
        signal,
        redirect: "error",
      });
    } catch {
      if (signal.aborted)
        throw new GatewayTimeoutException("AI request timed out.");

      throw new ServiceUnavailableException(
        "AI service unavailable. Please try again.",
      );
    }
  }
}
