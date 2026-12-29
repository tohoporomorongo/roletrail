import { BadGatewayException, ConflictException } from "@nestjs/common";
import { z } from "zod";
import { pool, transaction } from "../database.js";
import { applySnapshot, snapshot } from "./subscriptions.js";
import { subscription } from "./access.js";
import { config, interval, type Interval } from "./config.js";

async function paddle(path: string, body?: object) {
  const { apiKey } = config();

  try {
    const response = await fetch("https://sandbox-api.paddle.com/" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    if (response.ok) return (await response.json()) as unknown;
  } catch {
    // Never expose request credentials or gateway error bodies.
  }

  throw new BadGatewayException("Paddle sandbox is unavailable");
}

const price = z.object({
  data: z.object({
    id: z.string(),
    status: z.literal("active"),
    billing_cycle: z.object({ interval, frequency: z.literal(1) }),
    trial_period: z.null(),
    unit_price: z.object({
      amount: z.string().regex(/^\d+$/),
      currency_code: z.literal("USD"),
    }),
  }),
});

async function offer(period: Interval) {
  const id = config().prices[period];
  const result = price.safeParse(await paddle("prices/" + id));

  if (
    !result.success ||
    result.data.data.id !== id ||
    result.data.data.billing_cycle.interval !== period
  )
    throw new BadGatewayException("Invalid sandbox price configuration");

  return {
    interval: period,
    cents: Number(result.data.data.unit_price.amount),
  };
}

export const offers = () => Promise.all(interval.options.map(offer));

const created = z.object({
  data: z.object({ id: z.string().regex(/^txn_[a-z0-9]{26}$/) }),
});

export async function checkout(owner: string, period: Interval, cents: number) {
  const { prices } = config();
  const current = await offer(period);

  if (current.cents !== cents)
    throw new ConflictException("Price changed. Refresh before checkout.");

  const id = await transaction(async (db) => {
    await db.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [owner]);

    const existing = await subscription(owner, db);

    if (existing && existing.status !== "canceled")
      throw new ConflictException(
        "Manage your existing subscription in Paddle",
      );

    const pending = await db.query<{
      transaction_id: string;
      price_id: string;
    }>(
      `
      SELECT transaction_id,price_id FROM sandbox_checkouts LEFT JOIN sandbox_subscriptions USING(transaction_id)
      WHERE owner_id=$1 AND subscription_id IS NULL AND created_at>now()-interval '10 minutes'
      ORDER BY created_at DESC LIMIT 1`,
      [owner],
    );

    const previous = pending.rows[0];

    if (previous?.price_id === prices[period]) return previous.transaction_id;

    if (previous)
      throw new ConflictException(
        "A different checkout is pending. Try again in 10 minutes.",
      );

    const response = created.safeParse(
      await paddle("transactions", {
        items: [{ price_id: prices[period], quantity: 1 }],
      }),
    );

    if (!response.success)
      throw new BadGatewayException("Could not start checkout");

    const transactionId = response.data.data.id;

    await db.query(
      "INSERT INTO sandbox_checkouts(transaction_id,owner_id,price_id) VALUES ($1,$2,$3)",
      [transactionId, owner, prices[period]],
    );

    return transactionId;
  });

  return { url: "/api/billing/pay?_ptxn=" + id };
}

const purchase = z.object({
  data: z.object({
    id: z.string(),
    status: z.string(),
    subscription_id: z
      .string()
      .regex(/^sub_[a-z0-9]{26}$/)
      .nullable(),
  }),
});

// A browser redirect proves nothing. Only follow IDs from the owner's stored
// checkout and the authenticated Paddle response. Never accept IDs in the body.
export async function reconcile(owner: string) {
  config();

  const { rows } = await pool.query<{
    transaction_id: string;
    subscription_id: string | null;
  }>(
    `
    SELECT transaction_id,subscription_id FROM sandbox_checkouts
    LEFT JOIN sandbox_subscriptions USING(transaction_id)
    WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 1`,
    [owner],
  );
  const row = rows[0];

  if (!row) return;

  await reconcileCheckout(row);
}

export async function reconcileCheckout(row: {
  transaction_id: string;
  subscription_id: string | null;
}) {
  let id = row.subscription_id;

  if (!id) {
    const result = purchase.safeParse(
      await paddle("transactions/" + row.transaction_id),
    );

    if (!result.success || result.data.data.id !== row.transaction_id)
      throw new BadGatewayException("Unable to confirm the transaction");

    if (result.data.data.status !== "completed") return;

    id = result.data.data.subscription_id;

    if (!id) return;
  }

  const result = z
    .object({ data: snapshot })
    .safeParse(await paddle("subscriptions/" + id));

  if (!result.success || result.data.data.id !== id)
    throw new BadGatewayException("Unable to confirm the subscription");

  const data = result.data.data;

  await applySnapshot(
    { ...data, transaction_id: row.transaction_id },
    "refresh:" + id + ":" + data.updated_at,
    data.updated_at,
    true,
  );
}
