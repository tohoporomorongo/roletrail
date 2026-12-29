import { listenMetrics } from "@roletrail/telemetry";
import { HOST, PORT } from "./config.js";
import { createAiApp } from "./server.js";

const app = await createAiApp();

const metricsPort = process.env.METRICS_PORT ?? process.env.AI_METRICS_PORT;

if (metricsPort) {
  const metrics = await listenMetrics(
    Number(metricsPort),
    process.env.METRICS_HOST || "127.0.0.1",
  );

  app.getHttpServer().once("close", () => metrics.close());
}

app.enableShutdownHooks();
await app.listen(PORT, HOST);
console.log(`Roletrail AI · http://${HOST}:${PORT}`);
