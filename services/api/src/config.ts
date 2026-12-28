import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { existsSync, readFileSync } from "node:fs";

export const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const file = join(ROOT, ".env");

if (existsSync(file)) {
  const settings = parseEnv(readFileSync(file, "utf8"));

  for (const key of [
    "CAREER_DB_PASSWORD",
    "CAREER_DB_HOST",
    "REDIS_URL",
    "PORT",
    "API_HOST",
    "AI_URL",
  ]) {
    const value = settings[key];

    if (value !== undefined) process.env[key] ??= value;
  }
}

export const DATA_DIR = join(ROOT, "data");
export const WEB_DIR = join(ROOT, "web", "dist");
export const HOST = process.env.API_HOST ?? "127.0.0.1";
export const PORT = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}
