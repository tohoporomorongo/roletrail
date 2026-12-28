import {
  BadGatewayException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { readFileSync } from "node:fs";

import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { MODEL } from "../config.js";
import { CatalogClient } from "../shared/catalog.client.js";
import { analysis } from "./schemas.js";

const analysisPrompt = readFileSync(
  new URL("../../prompts/analysis.md", import.meta.url),
  "utf8",
);

@Injectable()
export class AnalysisService {
  constructor(
    @Inject(OpenAI) private readonly client: OpenAI | null,
    @Inject(CatalogClient) private readonly catalog: CatalogClient,
  ) {}

  async analyze(text: string, signal: AbortSignal) {
    if (!this.client)
      throw new ServiceUnavailableException("OpenAI is not configured.");

    const resume = await this.catalog.resume(signal);

    try {
      const result = await this.client.responses.parse(
        {
          model: MODEL,
          instructions: analysisPrompt,
          input: JSON.stringify({ vacancy: text, resume }),
          text: { format: zodTextFormat(analysis, "vacancy_analysis") },
          max_output_tokens: 1500,
        },
        { signal, maxRetries: 2 },
      );

      if (result.status === "completed" && result.output_parsed)
        return result.output_parsed;
    } catch {
      throw new BadGatewayException("Vacancy analysis failed");
    }

    throw new BadGatewayException("No complete analysis returned");
  }
}
