import { z } from "zod";
import { pool } from "../database.js";

const schedule = {
  stage: z.enum(["HR", "Technical", "Final"]),
  scheduledAt: z.iso.datetime({ offset: true }),
  note: z.string().trim().min(1).max(500).nullable(),
};

export const interviewInput = z.strictObject({
  ...schedule,
  note: schedule.note.default(null),
});
export const interviewChange = z.strictObject({
  ...schedule,
  result: z.enum(["Pending", "Passed", "Failed", "Cancelled"]),
  version: z.int32().positive(),
});

export type InterviewInput = z.infer<typeof interviewInput>;
export type InterviewChange = z.infer<typeof interviewChange>;
export type Interview = {
  id: string;
  applicationId: string;
  stage: string;
  scheduledAt: Date;
  result: string;
  note: string | null;
  version: number;
};

const columns = `
  i.id, i.application_id AS "applicationId", i.stage,
  i.scheduled_at AS "scheduledAt", i.result, i.note, i.version`;

export async function listInterviews(owner: string, applicationId: string) {
  const { rows } = await pool.query<Interview>(
    `
    SELECT ${columns} FROM interviews i
    WHERE i.owner_id = $1 AND i.application_id = $2
    ORDER BY i.scheduled_at, i.id`,
    [owner, applicationId],
  );

  return rows;
}

// Includes the last day, so a finished interview still asks for its result.
export async function listUpcoming(owner: string) {
  const { rows } = await pool.query<
    Interview & { company: string; role: string }
  >(
    `
    SELECT ${columns}, a.company, a.role
    FROM interviews i
    JOIN applications a ON a.owner_id = i.owner_id AND a.id = i.application_id
    WHERE i.owner_id = $1 AND i.result = 'Pending' AND a.outcome = 'Active'
      AND i.scheduled_at > now() - interval '1 day'
    ORDER BY i.scheduled_at, i.id
    LIMIT 5`,
    [owner],
  );

  return rows;
}

export async function createInterview(
  owner: string,
  applicationId: string,
  input: InterviewInput,
) {
  const { rows } = await pool.query<Interview>(
    `
    INSERT INTO interviews AS i (owner_id, application_id, stage, scheduled_at, note)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING ${columns}`,
    [owner, applicationId, input.stage, input.scheduledAt, input.note],
  );

  return rows[0]!;
}

export async function changeInterview(
  owner: string,
  id: string,
  input: InterviewChange,
) {
  const { rows } = await pool.query<Interview>(
    `
    UPDATE interviews AS i
    SET stage = $4, scheduled_at = $5, note = $6, result = $7,
        version = version + 1
    WHERE i.owner_id = $1 AND i.id = $2 AND i.version = $3
    RETURNING ${columns}`,
    [
      owner,
      id,
      input.version,
      input.stage,
      input.scheduledAt,
      input.note,
      input.result,
    ],
  );

  return rows[0];
}

export async function interviewExists(owner: string, id: string) {
  const result = await pool.query(
    "SELECT FROM interviews WHERE owner_id = $1 AND id = $2",
    [owner, id],
  );

  return result.rowCount === 1;
}

export async function deleteInterview(owner: string, id: string) {
  const result = await pool.query(
    "DELETE FROM interviews WHERE owner_id = $1 AND id = $2",
    [owner, id],
  );

  return result.rowCount === 1;
}
