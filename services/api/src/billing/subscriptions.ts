import { ConflictException } from "@nestjs/common";
import { z } from "zod";
import { transaction } from "../database.js";
import { config, interval } from "./config.js";

const date = z.iso.datetime({ offset: true });
export const snapshot = z.object({
  id: z.string().regex(/^sub_[a-z0-9]{26}$/),
  transaction_id: z.string().nullish(),
  status: z.string().min(1),
  current_billing_period: z.object({ ends_at: date }).nullable(),
  scheduled_change: z.object({ action: z.string() }).nullable(),
  items: z.array(z.object({ price: z.object({ id: z.string() }) })).length(1),
  updated_at: date,
});

export async function applySnapshot(
  data: z.infer<typeof snapshot>,
  eventId: string,
  occurredAt: string,
  created: boolean,
) {
  const { prices } = config();
  const price = data.items[0]!.price.id;
  const period = interval.options.find((i) => prices[i] === price);

  await transaction(async (db) => {
    // Only a transaction created by this API can establish the association.
    if (created && period) {
      await db.query(
        `INSERT INTO sandbox_subscriptions
      (subscription_id, transaction_id, interval_name, status, cancelling, updated_at)
      SELECT $1,transaction_id,$2,'pending',false,'-infinity'
      FROM sandbox_checkouts WHERE transaction_id=$3 AND price_id=$4
      ON CONFLICT DO NOTHING`,
        [data.id, period, data.transaction_id, price],
      );
    }

    const current = await db.query(
      "SELECT 1 FROM sandbox_subscriptions WHERE subscription_id=$1 FOR UPDATE",
      [data.id],
    );

    if (!current.rowCount) {
      if (created || !period) return;

      // Ask Paddle to redeliver if an update overtook subscription.created.
      throw new ConflictException("Subscription creation pending");
    }

    const saved = await db.query(
      `INSERT INTO sandbox_billing_events(event_id,subscription_id,occurred_at)
    VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
      [eventId, data.id, occurredAt],
    );

    if (!saved.rowCount) return;

    await db.query(
      `UPDATE sandbox_subscriptions SET
     interval_name=coalesce($2,interval_name),status=$3,paid_until=$4,cancelling=$5,updated_at=$6
     WHERE subscription_id=$1 AND updated_at<$6`,
      [
        data.id,
        period,
        period ? data.status : "unsupported",
        data.current_billing_period?.ends_at,
        data.scheduled_change?.action === "cancel",
        data.updated_at,
      ],
    );
  });
}
