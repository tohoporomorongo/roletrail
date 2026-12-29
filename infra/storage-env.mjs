import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const secret = () => randomBytes(24).toString("hex");

try {
  writeFileSync(
    new URL("../.env.storage", import.meta.url),
    `AWS_ACCESS_KEY_ID=${secret()}\nAWS_SECRET_ACCESS_KEY=${secret()}\n`,
    { flag: "wx", mode: 0o600 },
  );
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
