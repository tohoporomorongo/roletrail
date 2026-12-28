import { createClient } from "@redis/client";

const client = createClient({
  url: process.env.REDIS_URL ?? "redis://127.0.0.1:6380",
  socket: { connectTimeout: 300, reconnectStrategy: false },
  disableOfflineQueue: true,
  commandOptions: { timeout: 300 },
});

let connecting: Promise<unknown> | undefined;
let retryAfter = 0;

function unavailable(error: unknown) {
  if (Date.now() >= retryAfter) {
    const reason = error instanceof Error ? error.name : "UnknownError";

    console.warn("Redis unavailable, using PostgreSQL", reason);
  }

  retryAfter = Date.now() + 5000;
}

client.on("error", unavailable);

export async function withRedis<T>(
  operation: (redis: typeof client) => Promise<T>,
) {
  if (Date.now() < retryAfter) return;

  try {
    if (!client.isReady) {
      connecting ??= client.connect().finally(() => {
        connecting = undefined;
      });
      await connecting;
    }

    if (client.isReady) return await operation(client);
  } catch (error) {
    unavailable(error);
  }
}

export function closeRedis() {
  if (client.isOpen) client.destroy();
}
