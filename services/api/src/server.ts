import "reflect-metadata";
import { observeHttp } from "@roletrail/telemetry";
import { personal, validatePersonal } from "./auth/personal.js";
import {
  Controller,
  Get,
  Module,
  ServiceUnavailableException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  json,
  raw,
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import { ROLETRAIL_DIR, WEB_DIR } from "./config.js";
import { pool } from "./database.js";
import { ApiErrors } from "./http/errors.js";
import { BillingModule } from "./billing/billing.module.js";
import { AccountModule } from "./account/account.module.js";
import { InterviewsModule } from "./interviews/interviews.module.js";
import { AiModule } from "./ai/ai.module.js";
import { AnalyticsModule } from "./analytics/analytics.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { ApplicationsModule } from "./applications/applications.module.js";
import { ResumesModule } from "./resumes/resumes.module.js";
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
  imports: [
    AuthModule,
    ResumesModule,
    ApplicationsModule,
    InterviewsModule,
    AnalyticsModule,
    AiModule,
    AccountModule,
    BillingModule,
  ],
  controllers: [HealthController],
})
class AppModule {}

export async function createApp() {
  validatePersonal();

  const isolated = process.env.ROLETRAIL_ONLY === "true";
  const trackerOnly =
    personal() || isolated || process.env.ROLETRAIL_STORAGE_DEMO === "true";

  if (
    isolated &&
    (!process.env.SMTP_URL ||
      !process.env.AI_SERVICE_TOKEN ||
      process.env.COOKIE_SECURE === "false")
  )
    throw new Error(
      "ROLETRAIL_ONLY requires SMTP_URL, AI_SERVICE_TOKEN and secure cookies",
    );

  const app = await NestFactory.create<NestExpressApplication>(
    {
      module: AppModule,
      imports: trackerOnly
        ? []
        : [VacanciesModule, ResumeModule, AssistantModule],
    },
    {
      logger: false,
      bodyParser: false,
      abortOnError: false,
    },
  );

  app.disable("x-powered-by");
  app.use(observeHttp("api"));

  if (process.env.TRUSTED_PROXY)
    app.set("trust proxy", process.env.TRUSTED_PROXY);

  const podName = process.env.POD_NAME;

  if (podName)
    app.use(((_req, res, next) => {
      res.setHeader("X-API-Pod", podName);
      next();
    }) satisfies RequestHandler);

  app.use(
    "/api/billing/webhook",
    raw({ type: "application/json", limit: "256kb", inflate: false }),
  );
  app.use(json({ limit: "64kb" }));
  app.use(((error, req, res, next) => {
    if (error.status === 400 || error.status === 413)
      return res.status(400).json({
        detail: req.path.startsWith("/api/vacancies")
          ? "Invalid vacancy data"
          : "Invalid request body",
      });

    next(error);
  }) satisfies ErrorRequestHandler);
  app.useGlobalFilters(new ApiErrors());
  app.useStaticAssets(ROLETRAIL_DIR, { prefix: "/roletrail" });

  if (trackerOnly) {
    app
      .getHttpAdapter()
      .getInstance()
      .get("/", ((_req, res) =>
        res.redirect("/roletrail/")) satisfies RequestHandler);
  } else app.useStaticAssets(WEB_DIR);

  await app.init();

  return app;
}
