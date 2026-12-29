import { personal } from "./personal.js";
import { createHash, createHmac } from "node:crypto";
import { HttpException, ServiceUnavailableException } from "@nestjs/common";
import { withRedis } from "../redis.js";

const limit = 10;
const windowSeconds = 15 * 60;
const key = (email: string) =>
  "roletrail:login:" + createHash("sha256").update(email).digest("hex");

// Counts failed sign-ins per email. If Redis is down, sign-in keeps working.
export async function checkAttempts(email: string) {
  const failures = await withRedis((redis) => redis.get(key(email)));

  if (Number(failures ?? 0) >= limit)
    throw new HttpException("Too many attempts. Try again in 15 minutes", 429);
}

export async function recordFailure(email: string) {
  await withRedis(async (redis) => {
    await redis
      .multi()
      .incr(key(email))
      .expire(key(email), windowSeconds, "NX")
      .exec();
  });
}

export async function clearFailures(email: string) {
  await withRedis((redis) => redis.del(key(email)));
}

const budgets = { register: 5, login: 40, reset: 10 };

// The dedicated deployment requires shared limits before password hashing or email delivery.
export async function checkTraffic(
  route: keyof typeof budgets,
  ip: string | undefined,
) {
  if (!personal() && process.env.ROLETRAIL_ONLY !== "true") return;

  const secret = process.env.AI_SERVICE_TOKEN;

  if (!ip || !secret)
    throw new ServiceUnavailableException(
      "Authentication temporarily unavailable",
    );

  const hash = createHmac("sha256", secret)
    .update("auth-limit:" + ip)
    .digest("hex");
  const bucket = "roletrail:attempts:" + route + ":" + hash;
  const result = await withRedis((redis) =>
    redis.multi().incr(bucket).expire(bucket, windowSeconds, "NX").exec(),
  );

  if (!result)
    throw new ServiceUnavailableException(
      "Authentication temporarily unavailable",
    );

  if (Number(result[0]) > budgets[route])
    throw new HttpException("Too many attempts. Try again in 15 minutes", 429);
}
