import { HttpException } from "@nestjs/common";
import { dailyLimit, usage } from "../billing/access.js";
import { sandbox } from "../billing/config.js";
import { pool, transaction } from "../database.js";

export type StoredConnection = {
  provider: string;
  model: string;
  keyCipher: Buffer | null;
  keyHint: string | null;
};

export async function findConnection(owner: string) {
  const { rows } = await pool.query<StoredConnection & { revision: string }>(
    `
    SELECT updated_at::text AS revision, provider, model, key_cipher AS "keyCipher", key_hint AS "keyHint"
    FROM ai_connections WHERE owner_id = $1`,
    [owner],
  );

  return rows[0] ?? null;
}

export async function saveConnection(
  owner: string,
  value: StoredConnection,
  revision?: string,
) {
  const args = [
    owner,
    value.provider,
    value.model,
    value.keyCipher,
    value.keyHint,
  ];

  // Never recreate a disconnected key after an outstanding provider validation.
  const saved = revision
    ? await pool.query(
        `UPDATE ai_connections SET provider=$2,model=$3,key_cipher=$4,key_hint=$5,updated_at=clock_timestamp()
       WHERE owner_id=$1 AND updated_at=$6::timestamptz`,
        [...args, revision],
      )
    : await pool.query(
        `INSERT INTO ai_connections (owner_id,provider,model,key_cipher,key_hint)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
        args,
      );

  return saved.rowCount === 1;
}

export async function deleteConnection(owner: string) {
  await pool.query("DELETE FROM ai_connections WHERE owner_id = $1", [owner]);
}

// Claims a request before the paid model call. Returns the earlier row on a retry.
export async function claimMessage(
  owner: string,
  requestId: string,
  content: string,
  provider: string,
) {
  return transaction(async (client) => {
    const limited = sandbox();

    // Serialize reservations for this owner only. Do not hold a lock during inference.
    if (limited)
      await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
        owner,
      ]);

    const claimed = await client.query(
      `
    INSERT INTO assistant_messages (owner_id, request_id, content, provider)
    VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
      [owner, requestId, content, provider],
    );

    if (claimed.rowCount) {
      if (limited && (await usage(owner, client)) > dailyLimit)
        throw new HttpException(
          "Daily assistant limit reached. Try again after 00:00 UTC.",
          429,
        );

      return;
    }

    const { rows } = await client.query<{ reply: unknown }>(
      "SELECT reply FROM assistant_messages WHERE owner_id = $1 AND request_id = $2",
      [owner, requestId],
    );

    return rows[0] ?? { reply: null };
  });
}

export async function saveReply(
  owner: string,
  requestId: string,
  reply: unknown,
) {
  await pool.query(
    "UPDATE assistant_messages SET reply = $3 WHERE owner_id = $1 AND request_id = $2",
    [owner, requestId, reply],
  );
}

export async function releaseMessage(owner: string, requestId: string) {
  await pool.query(
    `DELETE FROM assistant_messages
     WHERE owner_id = $1 AND request_id = $2 AND reply IS NULL`,
    [owner, requestId],
  );
}

export async function recentMessages(owner: string) {
  const { rows } = await pool.query(
    `
    SELECT * FROM (
      SELECT request_id AS "requestId", content, reply, created_at AS "createdAt"
      FROM assistant_messages WHERE owner_id = $1 AND reply IS NOT NULL
      ORDER BY created_at DESC LIMIT 30
    ) recent ORDER BY "createdAt"`,
    [owner],
  );

  return rows;
}
