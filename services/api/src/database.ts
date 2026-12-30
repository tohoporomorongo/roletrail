import { Pool, type PoolClient } from "pg";
import "./config.js";

export const pool = new Pool({
  host: process.env.CAREER_DB_HOST ?? "127.0.0.1",
  port: 5432,
  database: "career_assistant",
  user: process.env.CAREER_DB_USER ?? "career",
  password: process.env.CAREER_DB_PASSWORD,
  connectionTimeoutMillis: 3000,
  allowExitOnIdle: true,
});

pool.on("error", () => console.error("Idle database connection failed"));

export async function transaction<T>(
  operation: (client: PoolClient) => Promise<T>,
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await operation(client);

    await client.query("COMMIT");

    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function violates(error: unknown, code: "23503" | "23505") {
  return error instanceof Error && "code" in error && error.code === code;
}
