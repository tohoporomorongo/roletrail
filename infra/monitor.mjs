import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const env = {
  ...(existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {}),
  ...process.env,
};

async function inspectService(service, port) {
  const url = "http://127.0.0.1:" + Number(port) + "/metrics";

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(7000),
      redirect: "error",
    });

    if (!res.ok) throw new Error();

    const lines = (await res.text()).split("\n");
    const sample = (name) =>
      Number(
        lines
          .find((line) => line.startsWith(name + " "))
          ?.split(" ")
          .at(-1),
      );
    const up = (dependency) =>
      sample('roletrail_dependency_up{dependency="' + dependency + '"}') === 1
        ? "UP"
        : "DOWN";
    const errors = lines
      .filter(
        (line) =>
          line.startsWith("roletrail_http_requests_total{") &&
          /status="5\d\d"/.test(line),
      )
      .reduce((sum, line) => sum + Number(line.split(" ").at(-1)), 0);

    if (!Number.isFinite(sample("roletrail_http_in_flight"))) throw new Error();

    const data = {
      service,
      status: "UP",
      inFlight: sample("roletrail_http_in_flight"),
      http5xx: errors,
      memoryMiB: Math.round(
        sample("process_resident_memory_bytes") / 1024 / 1024,
      ),
    };

    if (service === "api") {
      data.postgres = up("postgres");
      data.redis = up("redis");

      if (data.postgres !== "UP" || data.redis !== "UP") process.exitCode = 1;
    }

    return data;
  } catch {
    process.exitCode = 1;

    return { service, status: "UNREACHABLE", url };
  }
}

console.table(
  await Promise.all([
    inspectService("api", env.API_METRICS_PORT || 9464),
    inspectService("ai", env.AI_METRICS_PORT || 9465),
  ]),
);
