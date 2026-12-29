import { readFileSync } from "node:fs";
import { pool } from "../database.js";
import { ownerEmail, personal, validatePersonal } from "./personal.js";
import { registerInput } from "./types.js";
import { hashPassword } from "./password.js";
import { createUser, findCredentials, replacePassword } from "./repository.js";
import { clearFailures } from "./throttle.js";
import { closeRedis } from "../redis.js";

async function provision() {
  if (!personal()) throw new Error("Personal mode required");

  validatePersonal();

  const email = ownerEmail();
  const reset = process.argv[2] === "reset";
  const existing = await findCredentials(email);

  if (existing && !reset) throw new Error("Owner already exists");

  if (!existing && reset) throw new Error("Create the owner first");

  const input = registerInput.safeParse({
    email,
    password: readFileSync(0, "utf8").replace(/\r?\n$/, ""),
    timeZone: process.env.OWNER_TIME_ZONE || "UTC",
  });

  if (!input.success)
    throw new Error("Check password length (12–128 characters) and time zone");

  const hash = await hashPassword(input.data.password);

  if (existing) {
    await replacePassword(existing.id, hash);
    await clearFailures(email);
  } else if (!(await createUser(email, hash, input.data.timeZone)))
    throw new Error("Owner already exists");

  console.log(
    existing ? "Password updated. Sessions revoked." : "Owner created.",
  );
}

try {
  await provision();
} finally {
  closeRedis();
  await pool.end();
}
