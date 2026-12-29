import { createHash, randomBytes } from "node:crypto";
import { pool, transaction } from "../database.js";
import type { User } from "./types.js";

export const SESSION_DAYS = 30;

const columns = `users.id, users.email, users.time_zone AS "timeZone", users.plan,
  users.verified_at IS NOT NULL AS verified`;
const digest = (token: string) => createHash("sha256").update(token).digest();

export async function createUser(
  email: string,
  passwordHash: string,
  timeZone: string,
) {
  const { rows } = await pool.query<User>(
    `
    INSERT INTO users (email, password_hash, time_zone)
    VALUES ($1, $2, $3)
    ON CONFLICT (email) DO NOTHING
    RETURNING ${columns}`,
    [email, passwordHash, timeZone],
  );

  return rows[0];
}

export async function findCredentials(email: string) {
  const { rows } = await pool.query<User & { passwordHash: string }>(
    `SELECT ${columns}, password_hash AS "passwordHash" FROM users WHERE email = $1`,
    [email],
  );

  return rows[0];
}

// The database keeps only a digest. A leaked table cannot be used to sign in.
export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");

  await pool.query(
    "DELETE FROM sessions WHERE user_id = $1 AND expires_at <= now()",
    [userId],
  );
  await pool.query(
    `
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES ($1, $2, now() + make_interval(days => $3))`,
    [digest(token), userId, SESSION_DAYS],
  );

  return token;
}

export async function findSession(token: string) {
  const { rows } = await pool.query<User>(
    `
    SELECT ${columns}
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE token_hash = $1 AND expires_at > now()`,
    [digest(token)],
  );

  return rows[0];
}

export async function markVerified(userId: string) {
  await pool.query(
    "UPDATE users SET verified_at = coalesce(verified_at, now()) WHERE id = $1",
    [userId],
  );
}

export async function replacePassword(userId: string, passwordHash: string) {
  await transaction(async (client) => {
    await client.query(
      `UPDATE users
       SET password_hash = $2, verified_at = coalesce(verified_at, now())
       WHERE id = $1`,
      [userId, passwordHash],
    );
    await client.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
  });
}

export async function deleteSession(token: string) {
  await pool.query("DELETE FROM sessions WHERE token_hash = $1", [
    digest(token),
  ]);
}
