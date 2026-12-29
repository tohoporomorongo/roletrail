import { HttpException } from "@nestjs/common";
import type { PoolClient } from "pg";
import { pool } from "../database.js";
import { sandbox } from "./config.js";

export async function subscription(
  owner: string,
  db: Pick<PoolClient, "query"> = pool,
) {
  const { rows } = await db.query<{
    interval: string;
    status: string;
    until: Date | null;
    cancelling: boolean;
    writable: boolean;
  }>(
    `SELECT interval_name AS interval, status, paid_until AS until, cancelling,
       (status = 'active' AND coalesce(paid_until > now(), false)) AS writable
     FROM sandbox_subscriptions JOIN sandbox_checkouts USING(transaction_id)
     WHERE owner_id=$1 ORDER BY writable DESC, (status <> 'canceled') DESC, updated_at DESC LIMIT 1`,
    [owner],
  );

  return rows[0] ?? null;
}

export async function requireAccess(owner: string) {
  if (sandbox() && !(await subscription(owner))?.writable)
    throw new HttpException(
      "Read-only access. Manage your subscription in Settings.",
      402,
    );
}

export const dailyLimit = 100;

export async function usage(
  owner: string,
  db: Pick<PoolClient, "query"> = pool,
) {
  const { rows } = await db.query<{ used: number }>(
    `SELECT count(*)::int AS used FROM assistant_messages
 WHERE owner_id=$1 AND created_at >= date_trunc('day',now(),'UTC')`,
    [owner],
  );

  return rows[0]!.used;
}
