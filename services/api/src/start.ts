import { listenMetrics } from "@roletrail/telemetry";
import { HOST, PORT } from "./config.js";
import { pool } from "./database.js";
import { closeRedis, withRedis } from "./redis.js";
import { objectStorageEnabled, sweepInBackground } from "./storage/objects.js";
import { createApp } from "./server.js";

if (objectStorageEnabled()) {
  sweepInBackground();
  setInterval(sweepInBackground, 60 * 60 * 1000).unref();
}

const app = await createApp();

const probe = { text: "SELECT 1", query_timeout: 2000 };
const metricsPort = process.env.METRICS_PORT ?? process.env.API_METRICS_PORT;

const metrics = metricsPort
  ? await listenMetrics(
      Number(metricsPort),
      process.env.METRICS_HOST || "127.0.0.1",
      {
        postgres: async () => (await pool.query(probe)).rowCount === 1,
        redis: async () =>
          (await withRedis((client) => client.ping())) === "PONG",
      },
    )
  : undefined;

async function shutdown() {
  metrics?.close();
  await app.close();
  closeRedis();
  await pool.end();
}

try {
  await app.listen(PORT, HOST);
  console.log(`Roletrail · http://${HOST}:${PORT}`);

  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, shutdown);
} catch (error) {
  await shutdown();

  if (!(
    error instanceof Error &&
    "code" in error &&
    error.code === "EADDRINUSE"
  ))
    throw error;

  console.error(`Port ${PORT} is already in use. Set PORT to a free port.`);
  process.exitCode = 1;
}
