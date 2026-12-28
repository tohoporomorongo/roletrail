import "reflect-metadata";
import "./config.js";
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ChatModule } from "./chat/chat.module.js";
import { AnalysisModule } from "./analysis/analysis.module.js";

@Controller()
class HealthController {
  @Get("health")
  health() {
    return { status: "ok" };
  }
}

@Module({
  imports: [ChatModule, AnalysisModule],
  controllers: [HealthController],
})
class AppModule {}

export async function createAiApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    abortOnError: false,
  });

  app.disable("x-powered-by");
  await app.init();

  return app;
}
