import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { existsSync } from "node:fs";

export const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const file = join(ROOT, ".env");
if (existsSync(file)) process.loadEnvFile(file);

export const DATA_DIR = join(ROOT, "data");
export const WEB_DIR = join(ROOT, "web", "dist");
export const HOST = process.env.API_HOST ?? "127.0.0.1";
export const MODEL = process.env.MODEL || "gpt-6.1-terra";
export const PORT = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}
