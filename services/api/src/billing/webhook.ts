import { createHmac, timingSafeEqual } from "node:crypto";
import { BadRequestException, UnauthorizedException } from "@nestjs/common";
import { z } from "zod";
import { applySnapshot, snapshot } from "./subscriptions.js";
import { config } from "./config.js";

function verify(raw: Buffer, header: string, secret: string) {
  const parts = header.split(";").map((p) => p.trim());
  const ts = parts.find((p) => p.startsWith("ts="))?.slice(3);

  if (
    !ts ||
    !/^\d+$/.test(ts) ||
    Math.abs(Math.floor(Date.now() / 1000) - Number(ts)) > 5
  )
    return false;

  const digest = createHmac("sha256", secret)
    .update(ts + ":")
    .update(raw)
    .digest();

  return parts.some(
    (p) =>
      /^h1=[0-9a-f]{64}$/i.test(p) &&
      timingSafeEqual(digest, Buffer.from(p.slice(3), "hex")),
  );
}

const date = z.iso.datetime({ offset: true });
const envelope = z.object({
  event_id: z.string().min(1),
  event_type: z.string(),
  occurred_at: date,
  data: z.unknown(),
});

export async function receive(raw: Buffer, signature: string) {
  const { secret } = config();

  if (!Buffer.isBuffer(raw) || !verify(raw, signature, secret))
    throw new UnauthorizedException("Invalid notification");

  let json: unknown;

  try {
    json = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new BadRequestException("Invalid JSON");
  }

  const event = envelope.safeParse(json);

  if (!event.success) throw new BadRequestException("Invalid notification");

  if (!event.data.event_type.startsWith("subscription.")) return;

  const parsed = snapshot.safeParse(event.data.data);

  if (!parsed.success) throw new BadRequestException("Invalid subscription");

  await applySnapshot(
    parsed.data,
    event.data.event_id,
    event.data.occurred_at,
    event.data.event_type === "subscription.created",
  );
}
