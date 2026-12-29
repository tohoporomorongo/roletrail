import { BillingWorker } from "./worker.js";
import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Module,
  Post,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { CurrentUser, SessionGuard } from "../auth/session.js";
import type { User } from "../auth/types.js";
import { parse } from "../http/input.js";
import { dailyLimit, subscription, usage } from "./access.js";
import { config, interval, sandbox } from "./config.js";
import { checkout, offers, reconcile } from "./paddle.js";
import { receive } from "./webhook.js";

@Controller("api/billing")
@UseGuards(SessionGuard)
class BillingController {
  @Get()
  @Header("Cache-Control", "no-store")
  async status(@CurrentUser() user: User) {
    if (!sandbox()) return { mode: "off" };

    return {
      mode: "sandbox",
      subscription: await subscription(user.id),
      used: await usage(user.id),
      limit: dailyLimit,
    };
  }

  @Get("prices")
  @Header("Cache-Control", "no-store")
  prices() {
    return offers();
  }

  @Post("checkout")
  @Header("Cache-Control", "no-store")
  start(@CurrentUser() user: User, @Body() body: unknown) {
    const input = parse(
      z.strictObject({ interval, cents: z.number().int().positive() }),
      body,
    );

    return checkout(user.id, input.interval, input.cents);
  }

  @Post("refresh")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async refresh(@CurrentUser() user: User) {
    await reconcile(user.id);

    return this.status(user);
  }

  @Post("portal")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  portal() {
    // Paddle verifies the checkout email. Never grant portal access by a typed address.
    return { url: config().portal };
  }
}

@Controller("api/billing")
class PaddleController {
  @Post("webhook")
  @HttpCode(200)
  webhook(
    @Headers("paddle-signature") signature: string | undefined,
    @Body() raw: Buffer,
  ) {
    return receive(raw, signature ?? "");
  }

  @Get("pay")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Cache-Control", "no-store")
  pay() {
    const { clientToken } = config();

    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
   <title>Roletrail · Test checkout</title><body style="background:#15171b;color:white;font:16px system-ui;padding:2rem">
   <h1>Roletrail · Test checkout</h1><p>Use Paddle test cards only. Return to Settings to refresh your subscription.</p>
   <a style="color:#8feace" href="/roletrail/#settings">Return to Settings</a>
   <script src="https://cdn.paddle.com/paddle/v2/paddle.js"></script>
   <script>Paddle.Environment.set("sandbox");Paddle.Initialize({token:"${clientToken}"});</script></body></html>`;
  }
}

@Module({
  providers: [BillingWorker],
  controllers: [BillingController, PaddleController],
})
export class BillingModule {}
