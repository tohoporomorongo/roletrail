import { Module } from "@nestjs/common";
import OpenAI from "openai";
import { VacanciesModule } from "../vacancies/vacancies.module.js";
import { ResumeModule } from "../resume/resume.module.js";
import { AiController } from "./ai.controller.js";
import { AiService } from "./ai.service.js";

@Module({
  imports: [VacanciesModule, ResumeModule],
  controllers: [AiController],
  providers: [
    AiService,
    {
      provide: OpenAI,
      useFactory: () =>
        process.env.OPENAI_API_KEY
          ? new OpenAI({ timeout: 30000, maxRetries: 0 })
          : null,
    },
  ],
})
export class AiModule {}
