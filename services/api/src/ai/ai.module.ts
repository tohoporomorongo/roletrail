import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Module,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { ApplicationsModule } from "../applications/applications.module.js";
import { CurrentUser, SessionGuard } from "../auth/session.js";
import type { User } from "../auth/types.js";
import { requireAccess } from "../billing/access.js";
import { parse } from "../http/input.js";
import { AssistantService } from "./assistant.service.js";
import { AiClient } from "./client.js";
import { connectionInput, ConnectionService } from "./connection.service.js";
import { recentMessages } from "./repository.js";

const messageInput = z.strictObject({
  requestId: z.uuid(),
  text: z.string().trim().min(1).max(4000),
  selectedId: z.uuid().nullable().default(null),
  resumeVersionId: z.uuid().nullable().default(null),
});

@Controller("api")
@UseGuards(SessionGuard)
class AiController {
  constructor(
    @Inject(ConnectionService) private readonly connections: ConnectionService,
    @Inject(AssistantService) private readonly assistant: AssistantService,
  ) {}

  @Get("ai/models")
  @Header("Cache-Control", "no-store")
  async models(@CurrentUser() user: User) {
    return { providers: await this.connections.providers(user) };
  }

  @Get("me/ai-connection")
  @Header("Cache-Control", "no-store")
  async connection(@CurrentUser() user: User) {
    return { connection: await this.connections.read(user) };
  }

  @Put("me/ai-connection")
  async save(@CurrentUser() user: User, @Body() body: unknown) {
    return {
      connection: await this.connections.save(
        user,
        parse(connectionInput, body),
      ),
    };
  }

  @Delete("me/ai-connection")
  @HttpCode(204)
  remove(@CurrentUser() user: User) {
    return this.connections.remove(user);
  }

  @Get("assistant/messages")
  @Header("Cache-Control", "no-store")
  messages(@CurrentUser() user: User) {
    return recentMessages(user.id);
  }

  @Post("assistant/messages")
  @HttpCode(200)
  async send(@CurrentUser() user: User, @Body() body: unknown) {
    await requireAccess(user.id);

    const input = parse(messageInput, body);

    return this.assistant.handle(
      user,
      await this.connections.active(user),
      input,
    );
  }
}

@Module({
  imports: [ApplicationsModule],
  controllers: [AiController],
  providers: [AiClient, AssistantService, ConnectionService],
})
export class AiModule {}
