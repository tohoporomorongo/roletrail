import { observeInference } from "@roletrail/telemetry";
import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpException,
  Module,
  Post,
  Res,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import type { Response } from "express";
import { readFileSync } from "node:fs";
import type { z } from "zod";
import { adapters, ProviderError, verifiers } from "./adapters.js";
import { catalog, keys } from "./models.js";
import { connection, intentRequest } from "./schemas.js";

const instructions = readFileSync(
  new URL("../../prompts/intent.md", import.meta.url),
  "utf8",
);

function explain(provider: string, status: number | undefined) {
  if (status === 401 || status === 403)
    return `${provider} rejected the API key. Check it in Settings`;

  if (status === 402 || status === 429)
    return `${provider} limit or balance reached. Check your provider account`;

  if (status === 404)
    return `This model is not available to your ${provider} account`;

  return `${provider} is unavailable. Nothing was changed`;
}

type Connection = z.infer<typeof connection>;

// Never falls back to another key, provider or model.
function resolveKey(request: Connection, personal: string | undefined) {
  const known = catalog
    .find((c) => c.provider === request.provider)
    ?.models.some((m) => m.id === request.model);
  const key =
    request.keySource === "user"
      ? personal
      : request.provider === "OpenAI"
        ? keys.OpenAI()
        : keys.Anthropic();

  if (!key || !known)
    throw new ServiceUnavailableException(
      `${request.provider} is not configured. Choose another model in Settings`,
    );

  return key;
}

function abortable(res: Response, timeout: number) {
  const disconnect = new AbortController();

  res.once("close", () => disconnect.abort());

  return AbortSignal.any([disconnect.signal, AbortSignal.timeout(timeout)]);
}

const statusOf = (error: unknown) =>
  error instanceof ProviderError ? error.status : undefined;

@Controller("api")
class IntentsController {
  @Get("models")
  models() {
    return catalog.map(({ provider, models }) => ({
      provider,
      models,
      configured: !!keys[provider](),
    }));
  }

  @Post("keys/verify")
  @HttpCode(200)
  async verify(
    @Body() body: unknown,
    @Headers("x-provider-key") personal: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const request = connection.safeParse(body);

    if (!request.success)
      throw new UnprocessableEntityException("Invalid connection");

    const { provider, model } = request.data;

    try {
      await (provider === "OpenAI" ? verifiers.OpenAI : verifiers.Anthropic)({
        key: resolveKey(request.data, personal),
        model,
        signal: abortable(res, 15000),
      });
    } catch (error) {
      const status = statusOf(error);

      // The user can fix these. Anything else is an outage.
      if (status && [401, 403, 404].includes(status))
        throw new BadRequestException(explain(provider, status));

      if (error instanceof HttpException) throw error;

      throw new BadGatewayException(explain(provider, status));
    }

    return {};
  }

  @Post("intents")
  @HttpCode(200)
  async parse(
    @Body() body: unknown,
    @Headers("x-provider-key") personal: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const request = intentRequest.safeParse(body);

    if (!request.success)
      throw new UnprocessableEntityException("Invalid command request");

    const { provider, model, text, today, selected, resumes, attached } =
      request.data;
    const key = resolveKey(request.data, personal);

    try {
      const result = await observeInference(provider, () =>
        (provider === "OpenAI" ? adapters.OpenAI : adapters.Anthropic)({
          key,
          model,
          instructions,
          input: JSON.stringify({ text, today, selected, resumes, attached }),
          signal: abortable(res, 40000),
        }),
      );

      if (result) return result;
    } catch (error) {
      throw new BadGatewayException(explain(provider, statusOf(error)));
    }

    throw new BadGatewayException(
      "The model did not finish its answer. Nothing was changed",
    );
  }
}

@Module({ controllers: [IntentsController] })
export class IntentsModule {}
