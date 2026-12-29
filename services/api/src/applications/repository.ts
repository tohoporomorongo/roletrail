import type { PoolClient } from "pg";
import { pool, transaction } from "../database.js";
import type {
  Application,
  ApplicationCard,
  ApplicationEvent,
  ApplicationInput,
  ChangeInput,
  Changes,
  Fields,
  ListInput,
  Source,
} from "./types.js";
import { normalizeUrl } from "./url.js";

type Queryable = Pick<PoolClient, "query">;

const columns = `
  a.id, a.company, a.role, a.url, a.applied_at AS "appliedAt", a.stage,
  a.outcome, a.next_action AS "nextAction", a.version,
  CASE WHEN v.id IS NOT NULL THEN
    json_build_object('id', r.id, 'versionId', v.id, 'label', r.label,
                      'version', v.version)
  END AS resume`;
const source = `
  applications a
  LEFT JOIN resume_versions v
    ON v.owner_id = a.owner_id AND v.id = a.resume_version_id
  LEFT JOIN resumes r ON r.owner_id = v.owner_id AND r.id = v.resume_id`;

export async function listApplications(
  owner: string,
  timeZone: string,
  filters: ListInput,
) {
  const values: unknown[] = [owner];
  const conditions = ["a.owner_id = $1"];

  function bind(value: unknown) {
    values.push(value);

    return "$" + values.length;
  }

  if (filters.search) {
    const term = bind(filters.search);

    conditions.push(
      `strpos(lower(a.company || ' ' || a.role), lower(${term})) > 0`,
    );
  }

  if (filters.stage) conditions.push(`a.stage = ${bind(filters.stage)}`);

  if (filters.outcome) conditions.push(`a.outcome = ${bind(filters.outcome)}`);

  if (filters.resumeVersionId)
    conditions.push(`a.resume_version_id = ${bind(filters.resumeVersionId)}`);

  if (filters.rejectedIn) {
    const start = bind(filters.rejectedIn + "-01");
    const zone = bind(timeZone);

    // An application can be rejected in a different month from its application date.
    conditions.push(`EXISTS (
      SELECT 1 FROM application_events e
      WHERE e.owner_id=a.owner_id AND e.application_id=a.id AND e.type<>'undone'
        AND e.next->>'outcome'='Rejected'
        AND e.occurred_at >= (${start}::date::timestamp AT TIME ZONE ${zone})
        AND e.occurred_at < ((${start}::date + interval '1 month') AT TIME ZONE ${zone})
        AND NOT EXISTS (SELECT 1 FROM application_events c WHERE c.corrected_event_id=e.id)
    )`);
  }

  if (filters.from || filters.to) {
    const day = `(a.applied_at AT TIME ZONE ${bind(timeZone)})::date`;

    if (filters.from) conditions.push(`${day} >= ${bind(filters.from)}::date`);

    if (filters.to) conditions.push(`${day} <= ${bind(filters.to)}::date`);
  }

  const where = conditions.join(" AND ");
  const [items, total] = await Promise.all([
    pool.query<ApplicationCard>(
      `
      SELECT ${columns} FROM ${source}
      WHERE ${where}
      ORDER BY a.applied_at DESC, a.id
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, filters.limit, filters.offset],
    ),
    pool.query<{ total: number }>(
      `SELECT count(*)::integer AS total FROM applications a WHERE ${where}`,
      values,
    ),
  ]);

  return { items: items.rows, total: total.rows[0]?.total ?? 0 };
}

export async function findApplication(
  owner: string,
  id: string,
  client: Queryable = pool,
) {
  const { rows } = await client.query<Application>(
    `
    SELECT ${columns}, a.description FROM ${source}
    WHERE a.owner_id = $1 AND a.id = $2`,
    [owner, id],
  );

  return rows[0];
}

export async function findByCommand(owner: string, commandId: string) {
  const { rows } = await pool.query<{ applicationId: string; eventId: string }>(
    `
    SELECT application_id AS "applicationId", id AS "eventId"
    FROM application_events WHERE owner_id = $1 AND command_id = $2`,
    [owner, commandId],
  );

  return rows[0];
}

export async function findByUrl(owner: string, url: string) {
  const { rows } = await pool.query<{ id: string }>(
    `
    SELECT id FROM applications WHERE owner_id = $1 AND normalized_url = $2
    ORDER BY applied_at DESC LIMIT 1`,
    [owner, normalizeUrl(url)],
  );

  return rows[0]?.id;
}

export async function findByPosting(owner: string, url: string) {
  const { rows } = await pool.query<ApplicationCard>(
    `SELECT ${columns} FROM ${source}
      WHERE a.owner_id=$1 AND a.normalized_url=$2
      ORDER BY a.applied_at DESC,a.id LIMIT 20`,
    [owner, normalizeUrl(url)],
  );

  return rows;
}

// Company names from chat are resolved only among the owner's own records.
export async function findByName(
  owner: string,
  company: string,
  role: string | null,
) {
  const { rows } = await pool.query<ApplicationCard & { exact: boolean }>(
    `
    SELECT ${columns}, lower(a.company) = lower($2) AS exact FROM ${source}
    WHERE a.owner_id = $1
      AND (strpos(lower(a.company), lower($2)) > 0
           OR strpos(lower($2), lower(a.company)) > 0)
      AND ($3::text IS NULL OR strpos(lower(a.role), lower($3)) > 0)
    ORDER BY exact DESC, (lower(a.role) = lower($3)) DESC, a.applied_at DESC, a.id
    LIMIT 20`,
    [owner, company, role],
  );
  const exact = rows.filter((row) => row.exact);

  return exact.length ? exact : rows;
}

// Retain a shared lock until the application write commits, so archive cannot race selection.
const activeResume = (version: string) => `SELECT 1 FROM resume_versions v
 JOIN resumes r ON r.owner_id=v.owner_id AND r.id=v.resume_id
 WHERE v.owner_id=$1 AND v.id=${version} AND NOT r.archived FOR SHARE OF r`;

export async function createApplication(
  owner: string,
  input: ApplicationInput,
  origin: Source,
) {
  // One statement keeps the record and its first event in one transaction.
  const { rows } = await pool.query<{ id: string; eventId: string }>(
    `
    WITH created AS (
      INSERT INTO applications (owner_id, company, role, url, normalized_url, description,
                                applied_at, resume_version_id, stage, outcome, next_action)
      SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11
      WHERE $8::uuid IS NULL OR EXISTS (${activeResume("$8")})
      RETURNING *
    )
    INSERT INTO application_events (owner_id, application_id, type, next,
                                    source, occurred_at, command_id)
    SELECT owner_id, id, 'created',
           jsonb_build_object('stage', stage, 'outcome', outcome),
           $12, applied_at, $13
    FROM created
    RETURNING application_id AS id, id AS "eventId"`,
    [
      owner,
      input.company,
      input.role,
      input.url,
      input.url && normalizeUrl(input.url),
      input.description,
      input.appliedAt,
      input.resumeVersionId,
      input.stage,
      input.outcome,
      input.nextAction,
      origin,
      input.commandId ?? null,
    ],
  );

  return rows[0];
}

const columnNames: Record<keyof Fields, string> = {
  company: "company",
  role: "role",
  url: "url",
  description: "description",
  appliedAt: "applied_at",
  resumeVersionId: "resume_version_id",
  stage: "stage",
  outcome: "outcome",
  nextAction: "next_action",
};
const names = Object.keys(columnNames) as (keyof Fields)[];

type Locked = Fields & { version: number };

async function lock(client: PoolClient, owner: string, id: string) {
  const { rows } = await client.query<
    Omit<Locked, "appliedAt"> & { appliedAt: Date }
  >(
    `
    SELECT version, ${names.map((n) => `${columnNames[n]} AS "${n}"`).join(", ")}
    FROM applications WHERE owner_id = $1 AND id = $2 FOR UPDATE`,
    [owner, id],
  );
  const row = rows[0];

  return row && { ...row, appliedAt: row.appliedAt.toISOString() };
}

async function write(
  client: PoolClient,
  owner: string,
  id: string,
  changes: Changes,
) {
  const changed = names.filter((name) => name in changes);
  const values = changed.map((name) => changes[name] ?? null);
  const assignments = changed.map((n, i) => `${columnNames[n]} = $${i + 3}`);

  if ("url" in changes) {
    values.push(changes.url ? normalizeUrl(changes.url) : null);
    assignments.push(`normalized_url = $${values.length + 2}`);
  }

  await client.query(
    `
    UPDATE applications SET ${assignments.join(", ")}, version = version + 1
    WHERE owner_id = $1 AND id = $2`,
    [owner, id, ...values],
  );
}

type Failure = "resume" | "missing" | "stale" | "superseded";
type Written = { eventId: string | null };

export function changeApplication(
  owner: string,
  id: string,
  input: ChangeInput,
  origin: Source,
): Promise<Written | Failure> {
  return transaction(async (client) => {
    const current = await lock(client, owner, id);

    if (!current) return "missing";

    if (input.commandId) {
      const { rows } = await client.query<{ id: string }>(
        `
        SELECT id FROM application_events
        WHERE owner_id = $1 AND command_id = $2 AND application_id = $3`,
        [owner, input.commandId, id],
      );

      // A retried command returns its original receipt.
      if (rows[0]) return { eventId: rows[0].id };
    }

    if (current.version !== input.version) return "stale";

    const wanted: Changes = { ...input.changes };

    if (wanted.appliedAt)
      wanted.appliedAt = new Date(wanted.appliedAt).toISOString();

    const changed = names.filter(
      (name) => name in wanted && wanted[name] !== current[name],
    );

    if (!changed.length) return { eventId: null };

    if (changed.includes("resumeVersionId") && wanted.resumeVersionId) {
      const active = await client.query(activeResume("$2"), [
        owner,
        wanted.resumeVersionId,
      ]);

      if (!active.rowCount) return "resume";
    }

    const pick = (from: Changes) =>
      Object.fromEntries(changed.map((name) => [name, from[name] ?? null]));
    const next = pick(wanted);

    await write(client, owner, id, next);

    const { rows } = await client.query<{ id: string }>(
      `
      INSERT INTO application_events (owner_id, application_id, type, previous, next,
                                      source, occurred_at, command_id)
      VALUES ($1, $2, 'updated', $3, $4, $5, coalesce($6, now()), $7)
      RETURNING id`,
      [
        owner,
        id,
        pick(current),
        next,
        origin,
        input.occurredAt ?? null,
        input.commandId ?? null,
      ],
    );

    return { eventId: rows[0]!.id };
  });
}

export function undoEvent(
  owner: string,
  id: string,
  eventId: string,
  version: number,
): Promise<Written | Failure> {
  return transaction(async (client) => {
    const current = await lock(client, owner, id);

    if (!current) return "missing";

    const { rows } = await client.query<{
      previous: Changes;
      next: Changes;
      corrected: boolean;
    }>(
      `
      SELECT previous, next,
             EXISTS (SELECT FROM application_events c
                     WHERE c.corrected_event_id = e.id) AS corrected
      FROM application_events e
      WHERE owner_id = $1 AND application_id = $2 AND id = $3
        AND type = 'updated'`,
      [owner, id, eventId],
    );
    const event = rows[0];

    if (!event) return "missing";

    if (current.version !== version) return "stale";

    // Never overwrite a newer change of the same field.
    const newer = names.some(
      (name) => name in event.next && event.next[name] !== current[name],
    );

    if (event.corrected || newer) return "superseded";

    await write(client, owner, id, event.previous);

    const undone = await client.query<{ id: string }>(
      `
      INSERT INTO application_events (owner_id, application_id, type, previous, next,
                                      source, occurred_at, corrected_event_id)
      VALUES ($1, $2, 'undone', $3, $4, 'manual', now(), $5)
      RETURNING id`,
      [owner, id, event.next, event.previous, eventId],
    );

    return { eventId: undone.rows[0]!.id };
  });
}

export async function listEvents(owner: string, applicationId: string) {
  const { rows } = await pool.query<ApplicationEvent>(
    `
    SELECT id, type, previous, next, source,
           occurred_at AS "occurredAt", recorded_at AS "recordedAt",
           EXISTS (SELECT FROM application_events c
                   WHERE c.corrected_event_id = e.id) AS corrected
    FROM application_events e
    WHERE owner_id = $1 AND application_id = $2
    ORDER BY recorded_at DESC, id`,
    [owner, applicationId],
  );

  return rows;
}
