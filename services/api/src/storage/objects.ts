import { createHash, randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";
import { pool } from "../database.js";

function bucket() {
  const {
    S3_BUCKET: name,
    S3_ENDPOINT: endpoint,
    S3_ACCESS_KEY_ID: accessKeyId,
    S3_SECRET_ACCESS_KEY: secretAccessKey,
    S3_REGION: region = "us-east-1",
  } = process.env;

  if (!name) return;

  if (!endpoint || !accessKeyId || !secretAccessKey)
    throw new Error(
      "S3_BUCKET needs S3_ENDPOINT, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY",
    );

  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    region,
    service: "s3",
    retries: 0,
  });

  return async (method: "PUT" | "GET" | "DELETE", key: string, body?: Buffer) =>
    client.fetch(`${endpoint.replace(/\/+$/, "")}/${name}/${key}`, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: {
        "X-Amz-Content-Sha256": createHash("sha256")
          .update(body ?? "")
          .digest("hex"),
        ...(body ? { "Content-Type": "application/pdf" } : {}),
      },
      ...(body ? { body: new Uint8Array(body) } : {}),
    });
}

// Fails at startup instead of at the first upload.
export const objectStorageEnabled = () => !!bucket();

function requireBucket() {
  const send = bucket();

  if (!send) throw new Error("Object storage is not configured");

  return send;
}

// The key is listed for deletion first. A crash before the row is saved leaves
// no forgotten file: keepObject() removes the entry in the saving transaction.
export async function putObject(content: Buffer) {
  const send = requireBucket();
  const key = "resumes/" + randomUUID();

  await pool.query(
    "INSERT INTO stale_objects VALUES ($1, now() + interval '1 hour')",
    [key],
  );

  const response = await send("PUT", key, content);

  await response.body?.cancel();

  if (!response.ok) throw new Error("Object upload failed: " + response.status);

  return key;
}

export async function getObject(key: string) {
  const response = await requireBucket()("GET", key);

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Object download failed: " + response.status);
  }

  return Buffer.from(await response.arrayBuffer());
}

export async function sweepObjects() {
  const send = bucket();

  if (!send) return;

  const { rows } = await pool.query<{ key: string }>(
    `SELECT object_key AS key FROM stale_objects
     WHERE delete_after <= now() ORDER BY delete_after LIMIT 500`,
  );

  for (const { key } of rows) {
    const response = await send("DELETE", key);

    await response.body?.cancel();

    // Deleting a missing object is a success, so retries are safe.
    if (response.ok || response.status === 404)
      await pool.query("DELETE FROM stale_objects WHERE object_key = $1", [
        key,
      ]);
  }
}

export function sweepInBackground() {
  sweepObjects().catch((error) =>
    console.error(
      "Object cleanup failed",
      error instanceof Error ? error.name : "Unknown error",
    ),
  );
}
