import { Pool } from "pg";
import "./config.js";

export const pool = new Pool({
  host: process.env.CAREER_DB_HOST ?? "127.0.0.1",
  port: 5432,
  database: "career_assistant",
  user: "career",
  password: process.env.CAREER_DB_PASSWORD,
  connectionTimeoutMillis: 3000,
  allowExitOnIdle: true,
});

pool.on("error", (error) =>
  console.error("Idle database connection failed", error.message),
);
