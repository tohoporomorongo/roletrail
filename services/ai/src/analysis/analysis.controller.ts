import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Res,
  UnprocessableEntityException,
} from "@nestjs/common";
import type { Response } from "express";
import { analysisRequest } from "./schemas.js";
import { AnalysisService } from "./analysis.service.js";

@Controller("api")
export class AnalysisController {
  constructor(@Inject(AnalysisService) private readonly ai: AnalysisService) {}

  @Post("vacancies/analyze")
  @HttpCode(200)
  analyze(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const request = analysisRequest.safeParse(body);

    if (!request.success)
      throw new UnprocessableEntityException("Provide a vacancy description.");

    const disconnect = new AbortController();

    res.once("close", () => disconnect.abort());

    return this.ai.analyze(
      request.data.text,
      AbortSignal.any([disconnect.signal, AbortSignal.timeout(30000)]),
    );
  }
}
