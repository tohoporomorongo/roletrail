import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { existsSync, readFileSync } from "node:fs";

export const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const file = join(ROOT, ".env");

if (existsSync(file)) {
  const settings = parseEnv(readFileSync(file, "utf8"));

  for (const key of [
    "ACCESS_LOG",
    "API_METRICS_PORT",
    "CAREER_DB_PASSWORD",
    "CAREER_DB_HOST",
    "REDIS_URL",
    "PORT",
    "API_HOST",
    "AI_URL",
    "COOKIE_SECURE",
    "AI_OWNER_EMAIL",
    "AI_SERVICE_TOKEN",
    "AI_KEYS_SECRET",
    "AI_USER_KEY_PROVIDERS",
    "S3_ENDPOINT",
    "S3_REGION",
    "S3_BUCKET",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
    "SMTP_URL",
    "MAIL_FROM",
    "CLAMD_HOST",
    "CLAMD_PORT",
    "ROLETRAIL_ONLY",
    "ROLETRAIL_PERSONAL",
    "TRUSTED_PROXY",
    "BILLING_MODE",
    "PADDLE_API_KEY",
    "PADDLE_WEBHOOK_SECRET",
    "PADDLE_CLIENT_TOKEN",
    "PADDLE_PORTAL_URL",
    "PADDLE_WEEK",
    "PADDLE_MONTH",
    "PADDLE_YEAR",
  ]) {
    const value = settings[key];

    if (value !== undefined) process.env[key] ??= value;
  }
}

export const DATA_DIR = join(ROOT, "data");
export const WEB_DIR = join(ROOT, "web", "dist");
export const ROLETRAIL_DIR = join(ROOT, "web", "roletrail", "dist");
export const HOST = process.env.API_HOST ?? "127.0.0.1";
export const PORT = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}
