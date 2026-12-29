import { Module } from "@nestjs/common";
import { AssistantController } from "./assistant.controller.js";
import { AssistantClient } from "./assistant.client.js";

@Module({ controllers: [AssistantController], providers: [AssistantClient] })
export class AssistantModule {}
