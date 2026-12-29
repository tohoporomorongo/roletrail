import { createHash } from "node:crypto";
import { scanPdf } from "./scan.js";
import type { PoolClient } from "pg";
import { pool, transaction } from "../database.js";
import {
  getObject,
  objectStorageEnabled,
  putObject,
} from "../storage/objects.js";

export type ResumeVersion = { id: string; version: number; createdAt: Date };
export type Resume = {
  id: string;
  label: string;
  archived: boolean;
  versions: (ResumeVersion & { applications: number })[];
};

export async function listResumes(owner: string) {
  const { rows } = await pool.query<Resume>(
    `
    SELECT r.id, r.label, r.archived,
           json_agg(json_build_object(
             'id', v.id, 'version', v.version, 'createdAt', v.created_at,
             'applications', (SELECT count(*) FROM applications a WHERE a.owner_id=r.owner_id AND a.resume_version_id=v.id)
           ) ORDER BY v.version DESC) AS versions
    FROM resumes r
    JOIN resume_versions v ON v.resume_id = r.id AND v.owner_id = r.owner_id
    WHERE r.owner_id = $1
    GROUP BY r.id
    ORDER BY r.archived, r.created_at DESC, r.id`,
    [owner],
  );

  return rows;
}

export async function archiveResume(
  owner: string,
  id: string,
  archived: boolean,
) {
  const result = await pool.query(
    "UPDATE resumes SET archived=$3 WHERE owner_id=$1 AND id=$2",
    [owner, id, archived],
  );

  return result.rowCount === 1;
}

const checksum = (content: Buffer) =>
  createHash("sha256").update(content).digest();

async function insertVersion(
  client: PoolClient,
  owner: string,
  resumeId: string,
  content: Buffer,
  key: string | null,
) {
  const { rows } = await client.query<ResumeVersion & { resumeId: string }>(
    `
    INSERT INTO resume_versions (owner_id, resume_id, version, checksum, content, object_key)
    SELECT $1, $2, coalesce(max(version), 0) + 1, $3, $4, $5
    FROM resume_versions WHERE resume_id = $2
    RETURNING id, resume_id AS "resumeId", version, created_at AS "createdAt"`,
    [owner, resumeId, checksum(content), key ? null : content, key],
  );

  if (key)
    await client.query("DELETE FROM stale_objects WHERE object_key = $1", [
      key,
    ]);

  return rows[0]!;
}

// Files are uploaded before the transaction, so no row lock waits for S3.
async function store(content: Buffer) {
  await scanPdf(content);

  return objectStorageEnabled() ? putObject(content) : null;
}

export async function createResume(
  owner: string,
  label: string,
  content: Buffer,
) {
  const key = await store(content);

  return transaction(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO resumes (owner_id, label) VALUES ($1, $2) RETURNING id",
      [owner, label],
    );

    return insertVersion(client, owner, rows[0]!.id, content, key);
  });
}

export async function addVersion(
  owner: string,
  resumeId: string,
  content: Buffer,
) {
  const owned = await pool.query(
    "SELECT FROM resumes WHERE owner_id = $1 AND id = $2 AND NOT archived",
    [owner, resumeId],
  );

  if (!owned.rowCount) return;

  const key = await store(content);

  return transaction(async (client) => {
    // Account deletion takes these locks in the same order.
    await client.query("SELECT id FROM users WHERE id=$1 FOR KEY SHARE", [
      owner,
    ]);

    // Lock the resume so concurrent uploads get consecutive numbers.
    const resume = await client.query(
      "SELECT FROM resumes WHERE owner_id = $1 AND id = $2 AND NOT archived FOR UPDATE",
      [owner, resumeId],
    );

    if (!resume.rowCount) return;

    return insertVersion(client, owner, resumeId, content, key);
  });
}

export async function readVersion(
  owner: string,
  resumeId: string,
  version: number,
) {
  const { rows } = await pool.query<{
    content: Buffer | null;
    key: string | null;
    checksum: Buffer;
  }>(
    `
    SELECT content, object_key AS key, checksum FROM resume_versions
    WHERE owner_id = $1 AND resume_id = $2 AND version = $3`,
    [owner, resumeId, version],
  );
  const row = rows[0];

  if (!row) return;

  const content = row.content ?? (await getObject(row.key!));

  if (!checksum(content).equals(row.checksum))
    throw new Error("Stored PDF does not match its checksum");

  return content;
}
