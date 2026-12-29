import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { pool } from "../src/database.js";

const schema = "roletrail_test_" + randomUUID().replaceAll("-", "");
const database = process.env.TEST_POSTGRES === "1";

// No fallback to public. The seed process and each test worker get the same private search path.
const env = {
  ...process.env,
  PGOPTIONS: "-c search_path=" + schema,
  CACHE_PREFIX: schema + ":",
  ROLETRAIL_ONLY: "false",
  ROLETRAIL_PERSONAL: "false",
  TRUSTED_PROXY: "",
  BILLING_MODE: "off",
  CLAMD_HOST: "",
  SMTP_URL: "",
  S3_BUCKET: "",
  AI_OWNER_EMAIL: "",
  AI_KEYS_SECRET: "",
  AI_USER_KEY_PROVIDERS: "Anthropic",
  AI_SERVICE_TOKEN: "test-service",
  COOKIE_SECURE: "true",
};

function run(args: string[]) {
  const result = spawnSync(process.execPath, ["--import", "tsx", ...args], {
    env,
    stdio: "inherit",
  });

  if (result.error) throw result.error;

  return result.status ?? 1;
}

try {
  if (database) await pool.query("CREATE SCHEMA " + schema);

  try {
    if (database && run(["src/seed.ts"]) !== 0)
      throw new Error("Test schema setup failed");

    const files = readdirSync("tests")
      .filter((f) => f.endsWith(".test.ts"))
      .map((f) => "tests/" + f);

    process.exitCode = run(["--test", ...files]);
  } finally {
    if (database) await pool.query("DROP SCHEMA " + schema + " CASCADE");
  }
} finally {
  await pool.end();
}
