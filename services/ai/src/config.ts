import { parseEnv } from "node:util";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const env = fileURLToPath(new URL("../../../.env", import.meta.url));

if (existsSync(env)) {
  const settings = parseEnv(readFileSync(env, "utf8"));

  for (const key of [
    "ACCESS_LOG",
    "AI_METRICS_PORT",
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "MODEL",
    "AI_HOST",
    "AI_SERVICE_TOKEN",
    "AI_PORT",
    "API_URL",
  ]) {
    const value = settings[key];

    if (value !== undefined) process.env[key] ??= value;
  }
}

export const MODEL = process.env.MODEL || "gpt-6.1-terra";
export const HOST = process.env.AI_HOST ?? "127.0.0.1";
export const PORT = Number(process.env.AI_PORT ?? 8000);

if (
  !process.env.AI_SERVICE_TOKEN &&
  !["127.0.0.1", "::1", "localhost"].includes(HOST)
)
  throw new Error(
    "Set AI_SERVICE_TOKEN in .env. The AI service is reachable from the network",
  );

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535)
  throw new Error("AI_PORT must be an integer between 1 and 65535");
