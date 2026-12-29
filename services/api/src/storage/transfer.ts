import { createHash } from "node:crypto";
import { pool, transaction } from "../database.js";
import { getObject, objectStorageEnabled, putObject } from "./objects.js";

// Keep the original until the uploaded bytes have been read back and verified.
export async function transferPdfs(owner?: string) {
  if (!objectStorageEnabled()) throw new Error("Set the S3_ variables first");

  let moved = 0;

  while (true) {
    const { rows } = await pool.query<{
      id: string;
      content: Buffer;
      checksum: Buffer;
      owner_id: string;
    }>(
      "SELECT id, content, checksum, owner_id FROM resume_versions WHERE content IS NOT NULL AND ($1::uuid IS NULL OR owner_id=$1) LIMIT 1",
      [owner],
    );
    const row = rows[0];

    if (!row) return moved;

    if (!createHash("sha256").update(row.content).digest().equals(row.checksum))
      throw new Error("Source PDF checksum mismatch");

    const key = await putObject(row.content);

    if (!(await getObject(key)).equals(row.content))
      throw new Error("Uploaded PDF verification failed");

    const saved = await transaction(async (client) => {
      await client.query("SELECT id FROM users WHERE id=$1 FOR KEY SHARE", [
        row.owner_id,
      ]);

      const updated = await client.query(
        `UPDATE resume_versions SET content = NULL, object_key = $2
         WHERE id = $1 AND content IS NOT NULL AND checksum=$3`,
        [row.id, key, row.checksum],
      );

      if (!updated.rowCount) return false;

      await client.query("DELETE FROM stale_objects WHERE object_key = $1", [
        key,
      ]);

      return true;
    });

    if (saved) moved++;
  }
}
