import { Zip, ZipPassThrough } from "fflate";
import { pool } from "../database.js";
import { readVersion } from "../resumes/repository.js";

type ExportVersion = {
  id: string;
  resumeId: string;
  version: number;
  file: string;
};

export async function exportData(owner: string) {
  const { rows } = await pool.query<{ data: { resumes: ExportVersion[] } }>(
    `
    SELECT json_build_object(
      'applications', (SELECT coalesce(json_agg(to_jsonb(a) - 'owner_id' - 'normalized_url'
                                                ORDER BY applied_at), '[]')
                       FROM applications a WHERE owner_id = $1),
      'events', (SELECT coalesce(json_agg(to_jsonb(e) - 'owner_id' - 'command_id'
                                          ORDER BY recorded_at), '[]')
                 FROM application_events e WHERE owner_id = $1),
      'interviews', (SELECT coalesce(json_agg(to_jsonb(i) - 'owner_id'
                                              ORDER BY scheduled_at), '[]')
                     FROM interviews i WHERE owner_id = $1),
      'resumes', (SELECT coalesce(json_agg(json_build_object(
                    'id', v.id, 'label', r.label, 'version', v.version, 'archived', r.archived,
                    'createdAt', v.created_at, 'resumeId',r.id,
                    'file', '/api/resumes/' || r.id || '/versions/' || v.version || '/preview'
                  ) ORDER BY v.created_at), '[]')
                  FROM resume_versions v JOIN resumes r ON r.id = v.resume_id
                  WHERE v.owner_id = $1),
      'messages', (SELECT coalesce(json_agg(to_jsonb(m) - 'owner_id' - 'request_id'
                                            ORDER BY created_at), '[]')
                   FROM assistant_messages m WHERE owner_id = $1)
    ) AS data`,
    [owner],
  );

  return rows[0]!.data;
}

// ZipPassThrough emits synchronously. Yield each file before fetching the next one.
// Never use a user-provided label as an archive path.
export async function* archive(
  owner: string,
  data: Awaited<ReturnType<typeof exportData>>,
) {
  const versions = data.resumes.map((v) => ({
    ...v,
    file: "resumes/" + v.id + ".pdf",
  }));
  const chunks: Uint8Array[] = [];
  let size = 0;
  const zip = new Zip((err, chunk) => {
    if (err) throw err;

    size += chunk.length;

    if (size >= 2 ** 32) throw new Error("Export exceeds ZIP32 size limit");

    chunks.push(chunk);
  });

  function add(path: string, bytes: Uint8Array) {
    const entry = new ZipPassThrough(path);

    zip.add(entry);
    entry.push(bytes, true);

    return chunks.splice(0);
  }

  if (versions.length >= 65534)
    throw new Error("Export exceeds ZIP32 entry limit");

  yield* add(
    "roletrail.json",
    Buffer.from(JSON.stringify({ ...data, resumes: versions }, null, 2)),
  );

  for (const version of versions) {
    const pdf = await readVersion(owner, version.resumeId, version.version);

    if (!pdf) throw new Error("Missing PDF in export");

    yield* add(version.file, pdf);
  }

  zip.end();
  yield* chunks;
}
