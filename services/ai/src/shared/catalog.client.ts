import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";

export const workFormat = z.enum(["remote", "hybrid", "on-site"]);
const card = z.object({
  id: z.int(),
  title: z.string(),
  company: z.string(),
  city: z.string(),
  format: workFormat,
  salary: z.string(),
});

@Injectable()
export class CatalogClient {
  private async get(path: string, signal: AbortSignal): Promise<unknown> {
    const response = await fetch(
      new URL(path, process.env.API_URL ?? "http://127.0.0.1:3000"),
      {
        signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
        redirect: "error",
      },
    );

    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Catalog request failed");
    }

    return response.json();
  }

  async cards(query: URLSearchParams, signal: AbortSignal) {
    return z
      .array(card)
      .parse(await this.get("/api/vacancies?" + query, signal));
  }

  async resume(signal: AbortSignal) {
    try {
      return z
        .object({ text: z.string().min(1) })
        .parse(await this.get("/api/resume", signal)).text;
    } catch {
      throw new ServiceUnavailableException("Resume unavailable.");
    }
  }
}
