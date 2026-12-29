import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { withRedis } from "../redis.js";
import { findVacancy } from "./repository.js";
import { z } from "zod";
import { vacancyUpdate } from "./types.js";

const cachedVacancy = vacancyUpdate.safeExtend({ id: z.int32().positive() });
const key = (id: number) =>
  `${process.env.CACHE_PREFIX ?? ""}career:vacancy:${id}`;
const ttlSeconds = 60;
const waitBudgetMs = 350;

async function claim(id: number) {
  const token = "loading:" + randomUUID();
  const claimed = await withRedis((redis) =>
    redis.set(key(id), token, {
      condition: "NX",
      expiration: { type: "EX", value: 5 },
    }),
  );

  return claimed === undefined ? undefined : claimed ? token : null;
}

async function release(id: number, token: string) {
  await withRedis((redis) =>
    redis.delEx(key(id), { condition: "IFEQ", matchValue: token }),
  );
}

async function fill(id: number, token: string) {
  try {
    const job = await findVacancy(id);

    if (job) {
      // A PUT or DELETE can revoke our token while PostgreSQL is reading.
      await withRedis((redis) =>
        redis.set(key(id), JSON.stringify(job), {
          condition: "IFEQ",
          matchValue: token,
          expiration: { type: "EX", value: ttlSeconds },
        }),
      );
    } else {
      await release(id, token);
    }

    return { job, status: "MISS" };
  } catch (error) {
    await release(id, token);
    throw error;
  }
}

export async function getVacancy(id: number) {
  const deadline = performance.now() + waitBudgetMs;
  let pause = 10;

  while (performance.now() < deadline) {
    const cached = await withRedis((redis) => redis.get(key(id)));

    if (cached === undefined) break;

    if (cached === null) {
      const token = await claim(id);

      if (token === undefined) break;

      if (token) return fill(id, token);
    } else if (!cached.startsWith("loading:")) {
      try {
        const job = cachedVacancy.parse(JSON.parse(cached));

        if (job.id === id) return { job, status: "HIT" };
      } catch {
        // Replace malformed or outdated cache entries.
      }

      await release(id, cached);
      continue;
    }

    // Spread retries across pods while the owner loads the vacancy.
    const remaining = deadline - performance.now();

    if (remaining <= 0) break;

    await delay(Math.min(remaining, pause + Math.random() * 10));
    pause = Math.min(pause * 2, 80);
  }

  return { job: await findVacancy(id), status: "BYPASS" };
}

export async function invalidateVacancy(id: number) {
  await withRedis((redis) => redis.del(key(id)));
}
