import {
  Controller,
  Get,
  Header,
  Module,
  Query,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { CurrentUser, SessionGuard } from "../auth/session.js";
import type { User } from "../auth/types.js";
import { parse } from "../http/input.js";
import { readAnalytics } from "./repository.js";

const analyticsInput = z.strictObject({
  months: z.enum(["3", "6", "12"]).default("6").transform(Number),
});

@Controller("api/analytics")
@UseGuards(SessionGuard)
class AnalyticsController {
  @Get()
  @Header("Cache-Control", "no-store")
  read(@CurrentUser() user: User, @Query() query: unknown) {
    return readAnalytics(
      user.id,
      user.timeZone,
      parse(analyticsInput, query).months,
    );
  }
}

@Module({ controllers: [AnalyticsController] })
export class AnalyticsModule {}
