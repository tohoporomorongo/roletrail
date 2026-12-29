// Adds missing internal secrets to .env. Existing values are never changed or printed.
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const file = fileURLToPath(new URL("../.env", import.meta.url));

if (!existsSync(file)) {
  console.error(
    "Create .env first: cp .env.example .env, then set CAREER_DB_PASSWORD",
  );
  process.exit(1);
}

const text = readFileSync(file, "utf8");
const saved = parseEnv(text);
const missing = ["AI_SERVICE_TOKEN", "AI_KEYS_SECRET"].filter(
  (name) => !saved[name],
);

if (missing.length) {
  const lines = missing.map(
    (name) => name + "=" + randomBytes(32).toString("hex"),
  );

  appendFileSync(
    file,
    (text && !text.endsWith("\n") ? "\n" : "") + lines.join("\n") + "\n",
  );
  console.log("Added to .env: " + missing.join(", "));
}
