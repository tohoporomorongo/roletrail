import {
  BadGatewayException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { z, type ZodType } from "zod";
import { serviceHeaders } from "./service-token.js";
import { outcomes, stages } from "../applications/types.js";

const catalog = z.array(
  z.object({
    provider: z.string(),
    configured: z.boolean(),
    models: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
);

// The model proposes. Everything here is checked again before any write.
const intent = z.object({
  action: z.enum(["create", "update", "undo", "other"]),
  company: z.string().nullable(),
  role: z.string().nullable(),
  url: z.string().nullable(),
  stage: z.enum(stages).nullable(),
  outcome: z.enum(outcomes).nullable(),
  nextAction: z.string().nullable(),
  date: z.iso.date().nullable(),
  resume: z.string().nullable(),
  reply: z.string(),
});

export type Intent = z.infer<typeof intent>;
// Without a personal key the AI service uses the server's own one.
export type ActiveConnection = {
  provider: string;
  model: string;
  key: string | null;
};
export type IntentRequest = {
  text: string;
  today: string;
  selected: Record<string, string> | null;
  resumes: string[];
  attached: string | null;
};

@Injectable()
export class AiClient {
  private readonly base = process.env.AI_URL ?? "http://127.0.0.1:8000";

  private async call<T>(
    path: string,
    schema: ZodType<T>,
    body?: unknown,
    key: string | null = null,
  ) {
    let response;

    try {
      response = await fetch(new URL(path, this.base), {
        redirect: "error",
        signal: AbortSignal.timeout(body ? 45000 : 3000),
        ...(body === undefined
          ? { headers: serviceHeaders() }
          : {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...serviceHeaders(),
                ...(key ? { "X-Provider-Key": key } : {}),
              },
              body: JSON.stringify(body),
            }),
      });
    } catch {
      throw new ServiceUnavailableException(
        "The AI service is unavailable. Manual updates still work",
      );
    }

    const data: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const error = z.object({ message: z.string() }).safeParse(data);

      throw new HttpException(
        error.success ? error.data.message : "AI request failed",
        // A provider's 401 must never look like an expired Roletrail session.
        [400, 503].includes(response.status) ? response.status : 502,
      );
    }

    const result = schema.safeParse(data);

    if (!result.success) throw new BadGatewayException("Invalid AI response");

    return result.data;
  }

  models() {
    return this.call("/api/models", catalog);
  }

  // Reads model metadata only. It costs nothing and sends no user content.
  verify({ provider, model, key }: ActiveConnection) {
    return this.call(
      "/api/keys/verify",
      z.object({}),
      { provider, model, keySource: "user" },
      key,
    );
  }

  parse({ provider, model, key }: ActiveConnection, request: IntentRequest) {
    return this.call(
      "/api/intents",
      intent,
      { ...request, provider, model, keySource: key ? "user" : "server" },
      key,
    );
  }
}
