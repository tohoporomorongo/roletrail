import { HOST, PORT } from "./config.js";
import { pool } from "./database.js";
import { closeRedis } from "./redis.js";
import { objectStorageEnabled, sweepInBackground } from "./storage/objects.js";
import { createApp } from "./server.js";

if (objectStorageEnabled()) {
  sweepInBackground();
  setInterval(sweepInBackground, 60 * 60 * 1000).unref();
}

const app = await createApp();

async function shutdown() {
  await app.close();
  closeRedis();
  await pool.end();
}

try {
  await app.listen(PORT, HOST);
  console.log(`Career Assistant · http://${HOST}:${PORT}`);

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
