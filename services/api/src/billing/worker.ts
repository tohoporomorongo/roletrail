import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { pool } from "../database.js";
import { sandbox } from "./config.js";
import { reconcileCheckout } from "./paddle.js";

// A short lease survives process crashes without keeping a SQL transaction
// open during HTTP calls. Snapshot ordering protects against late responses.
export async function syncNext() {
  if (!sandbox()) return false;

  const { rows } = await pool.query<{
    transaction_id: string;
    subscription_id: string | null;
    lease: string;
  }>(`WITH due AS (
    SELECT c.transaction_id,s.subscription_id
    FROM sandbox_checkouts c LEFT JOIN sandbox_subscriptions s USING(transaction_id)
    WHERE c.check_after <= now()
      AND (s.status <> 'canceled' OR (s.subscription_id IS NULL AND c.created_at > now() - interval '1 day'))
    ORDER BY c.check_after LIMIT 1 FOR UPDATE OF c SKIP LOCKED
  )
  UPDATE sandbox_checkouts c SET check_after=now()+interval '5 minutes'
  FROM due WHERE c.transaction_id=due.transaction_id
  RETURNING c.transaction_id,due.subscription_id,c.check_after::text AS lease`);
  const row = rows[0];

  if (!row) return false;

  await reconcileCheckout(row);
  await pool.query(
    `UPDATE sandbox_checkouts SET check_after=now()+
    CASE WHEN EXISTS (SELECT 1 FROM sandbox_subscriptions WHERE transaction_id=$1)
    THEN interval '6 hours' ELSE interval '30 minutes' END
    WHERE transaction_id=$1 AND check_after=$2`,
    [row.transaction_id, row.lease],
  );

  return true;
}

@Injectable()
export class BillingWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;

  onModuleInit() {
    if (sandbox())
      this.timer = setInterval(() => void this.tick(), 60000).unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;

    this.running = true;

    try {
      for (let n = 0; n < 5; n++) {
        if (!(await syncNext())) break;
      }
    } catch {
      Logger.warn(
        "Sandbox subscription sync failed. Retrying later.",
        BillingWorker.name,
      );
    } finally {
      this.running = false;
    }
  }
}
