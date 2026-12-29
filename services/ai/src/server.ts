import "reflect-metadata";
import { observeHttp } from "@roletrail/telemetry";
import "./config.js";
import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ChatModule } from "./chat/chat.module.js";
import { IntentsModule } from "./intents/intents.module.js";
import { AnalysisModule } from "./analysis/analysis.module.js";

const digest = (value: string) => createHash("sha256").update(value).digest();

@Controller()
class HealthController {
  @Get("health")
  health() {
    return { status: "ok" };
  }
}

@Module({
  imports: [ChatModule, AnalysisModule, IntentsModule],
  controllers: [HealthController],
})
class AppModule {}

export async function createAiApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    abortOnError: false,
  });

  app.disable("x-powered-by");
  app.use(observeHttp("ai"));

  const expected = process.env.AI_SERVICE_TOKEN;

  if (expected)
    app.use("/api", ((req, res, next) => {
      const token = req.get("authorization") ?? "";

      if (timingSafeEqual(digest(token), digest("Bearer " + expected)))
        return next();

      res.status(401).json({ message: "Unauthorized" });
    }) satisfies RequestHandler);

  await app.init();

  return app;
}
