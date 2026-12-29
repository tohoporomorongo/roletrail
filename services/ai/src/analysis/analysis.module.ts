import { Module } from "@nestjs/common";
import { ProvidersModule } from "../shared/providers.module.js";
import { AnalysisController } from "./analysis.controller.js";
import { AnalysisService } from "./analysis.service.js";

@Module({
  imports: [ProvidersModule],
  controllers: [AnalysisController],
  providers: [AnalysisService],
})
export class AnalysisModule {}
