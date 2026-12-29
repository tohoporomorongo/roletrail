import { Module } from "@nestjs/common";
import { ProvidersModule } from "../shared/providers.module.js";
import { ChatController } from "./chat.controller.js";
import { ChatService } from "./chat.service.js";

@Module({
  imports: [ProvidersModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}
