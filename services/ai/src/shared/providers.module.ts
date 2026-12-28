import { Module } from "@nestjs/common";
import OpenAI from "openai";
import { CatalogClient } from "./catalog.client.js";

@Module({
  exports: [OpenAI, CatalogClient],
  providers: [
    CatalogClient,
    {
      provide: OpenAI,
      useFactory: () =>
        process.env.OPENAI_API_KEY
          ? new OpenAI({ timeout: 30000, maxRetries: 0 })
          : null,
    },
  ],
})
export class ProvidersModule {}
