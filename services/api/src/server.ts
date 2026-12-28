import "reflect-metadata";
import {
  Controller,
  Get,
  Module,
  ServiceUnavailableException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { json, type ErrorRequestHandler, type RequestHandler } from "express";
import { WEB_DIR } from "./config.js";
import { pool } from "./database.js";
import { ApiErrors } from "./http/errors.js";
import { VacanciesModule } from "./vacancies/vacancies.module.js";
import { ResumeModule } from "./resume/resume.module.js";
import { AssistantModule } from "./assistant/assistant.module.js";

@Controller()
class HealthController {
  @Get("live")
  live() {
    return { status: "alive" };
  }

  @Get("health")
  async health() {
    try {
      await pool.query("SELECT version FROM vacancies LIMIT 1");

      return { status: "ok" };
    } catch {
      throw new ServiceUnavailableException("database unavailable");
    }
  }
}

@Module({
  imports: [VacanciesModule, ResumeModule, AssistantModule],
  controllers: [HealthController],
})
class AppModule {}

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    bodyParser: false,
    abortOnError: false,
  });

  app.disable("x-powered-by");

  const podName = process.env.POD_NAME;

  if (podName)
    app.use(((_req, res, next) => {
      res.setHeader("X-API-Pod", podName);
      next();
    }) satisfies RequestHandler);

  app.use(json({ limit: "64kb" }));
  app.use(((error, _req, res, next) => {
    if (error.status === 400 || error.status === 413)
      return res.status(400).json({ detail: "Invalid vacancy data" });

    next(error);
  }) satisfies ErrorRequestHandler);
  app.useGlobalFilters(new ApiErrors());
  app.useStaticAssets(WEB_DIR);
  await app.init();

  return app;
}
