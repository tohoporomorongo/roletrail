// Development only. Never attach a public test inbox to normal user accounts.
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";

const storage = process.argv.includes("--storage");
const namespace = storage ? "roletrail_storage_demo" : "roletrail_mail_demo";

Object.assign(process.env, {
  METRICS_PORT: "",
  PORT: storage ? "3020" : "3010",
  ROLETRAIL_MAIL_DEMO: "true",
  API_HOST: "127.0.0.1",
  CAREER_DB_HOST: "127.0.0.1",
  PGOPTIONS: "-c search_path=" + namespace,
  REDIS_URL: "redis://127.0.0.1:6380/" + (storage ? "13" : "14"),
  SMTP_URL: "smtp://127.0.0.1:1025?ignoreTLS=true",
  MAIL_FROM: "Roletrail <no-reply@roletrail.test>",
  ROLETRAIL_ONLY: storage ? "false" : "true",
  COOKIE_SECURE: "true",
  TRUSTED_PROXY: "",
  AI_OWNER_EMAIL: "",
  AI_KEYS_SECRET: "",
  AI_SERVICE_TOKEN: randomUUID(),
  AI_URL: "http://127.0.0.1:8000",
  BILLING_MODE: "off",
  S3_BUCKET: "",
  CLAMD_HOST: "",
});

if (storage) {
  const keys = parseEnv(
    await readFile(new URL("../../.env.storage", import.meta.url), "utf8"),
  );

  if (!keys.AWS_ACCESS_KEY_ID || !keys.AWS_SECRET_ACCESS_KEY)
    throw new Error("Missing local storage credentials");

  Object.assign(process.env, {
    ROLETRAIL_STORAGE_DEMO: "true",
    S3_ENDPOINT: "http://127.0.0.1:8333",
    S3_REGION: "us-east-1",
    S3_BUCKET: "roletrail-local",
    S3_ACCESS_KEY_ID: keys.AWS_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: keys.AWS_SECRET_ACCESS_KEY,
  });
}

const { pool } = await import("./src/database.ts");
const schema = await readFile(
  new URL("../../infra/schema.sql", import.meta.url),
  "utf8",
);

await pool.query("CREATE SCHEMA IF NOT EXISTS " + namespace);

const check = await pool.query("SELECT current_schema() AS name");

if (check.rows[0]?.name !== namespace)
  throw new Error("Local demo schema is unavailable");

await pool.query(schema);
console.log(
  "Local demo · http://127.0.0.1:" + process.env.PORT + "/roletrail/",
);
console.log("Local inbox · http://127.0.0.1:8025");
await import("./src/start.ts");
