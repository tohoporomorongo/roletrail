import { pool } from "../database.js";

export type Analytics = {
  from: string;
  to: string;
  cohort: {
    total: number;
    offers: number;
    outcomes: Record<string, number>;
    losses: Record<string, number>;
  };
  // Applications by application date, rejections by the date they happened.
  activity: { month: string; applied: number; rejected: number }[];
  // Decided interviews only. Repeat attempts count separately.
  interviews: Record<
    string,
    { passed: number; failed: number; pending: number }
  >;
  resumes: {
    versionId: string;
    label: string;
    version: number;
    applications: number;
    progressed: number;
    technical: number;
    offers: number;
  }[];
};

export async function readAnalytics(
  owner: string,
  timeZone: string,
  months: number,
) {
  const { rows } = await pool.query<Analytics>(
    `
    WITH period AS (
      SELECT (date_trunc('month', now() AT TIME ZONE $2)
              - make_interval(months => $3 - 1))::date AS first,
             (date_trunc('month', now() AT TIME ZONE $2)
              + interval '1 month - 1 day')::date AS last
    ),
    -- Undone changes and the undo itself never count.
    facts AS (
      SELECT e.application_id, e.next->>'stage' AS stage,
             e.next->>'outcome' AS outcome,
             (e.occurred_at AT TIME ZONE $2)::date AS day
      FROM application_events e
      WHERE e.owner_id = $1 AND e.type <> 'undone'
        AND NOT EXISTS (SELECT FROM application_events c
                        WHERE c.corrected_event_id = e.id)
    ),
    cohort AS (
      SELECT a.id, a.stage, a.outcome, a.resume_version_id,
             (a.applied_at AT TIME ZONE $2)::date AS day,
             ARRAY(SELECT f.stage FROM facts f
                   WHERE f.application_id = a.id AND f.stage IS NOT NULL)
               || a.stage AS reached
      FROM applications a, period
      WHERE a.owner_id = $1
        AND (a.applied_at AT TIME ZONE $2)::date BETWEEN first AND last
    ),
    calendar AS (
      SELECT generate_series(first, last, interval '1 month')::date AS month
      FROM period
    )
    SELECT first::text AS "from", last::text AS "to",
      json_build_object(
        'total', (SELECT count(*) FROM cohort),
        'offers', (SELECT count(*) FROM cohort WHERE stage = 'Offer'),
        'outcomes', (SELECT coalesce(json_object_agg(outcome, n), '{}')
                     FROM (SELECT outcome, count(*) AS n FROM cohort
                           GROUP BY outcome) o),
        'losses', (SELECT coalesce(json_object_agg(stage, n), '{}')
                   FROM (SELECT stage, count(*) AS n FROM cohort
                         WHERE outcome = 'Rejected' GROUP BY stage) l)
      ) AS cohort,
      (SELECT json_agg(json_build_object(
          'month', to_char(month, 'YYYY-MM'),
          'applied', (SELECT count(*) FROM cohort
                      WHERE date_trunc('month', day) = month),
          'rejected', (SELECT count(DISTINCT application_id) FROM facts
                       WHERE outcome = 'Rejected'
                         AND date_trunc('month', day) = month)
        ) ORDER BY month) FROM calendar) AS activity,
      (SELECT coalesce(json_object_agg(stage, counts), '{}')
       FROM (
         SELECT i.stage, json_build_object(
                  'passed', count(*) FILTER (WHERE i.result = 'Passed'),
                  'failed', count(*) FILTER (WHERE i.result = 'Failed'),
                  'pending', count(*) FILTER (WHERE i.result = 'Pending')
                ) AS counts
         FROM interviews i JOIN cohort c ON c.id = i.application_id
         WHERE i.owner_id = $1
         GROUP BY i.stage
       ) p) AS interviews,
      (SELECT coalesce(json_agg(row_to_json(s) ORDER BY s.applications DESC, s.label, s.version DESC), '[]')
       FROM (
         SELECT v.id AS "versionId", r.label, v.version,
                count(*) AS applications,
                count(*) FILTER (WHERE reached && ARRAY['HR', 'Technical', 'Final', 'Offer']) AS progressed,
                count(*) FILTER (WHERE reached && ARRAY['Technical', 'Final', 'Offer']) AS technical,
                count(*) FILTER (WHERE stage = 'Offer') AS offers
         FROM cohort c
         JOIN resume_versions v ON v.id = c.resume_version_id AND v.owner_id = $1
         JOIN resumes r ON r.id = v.resume_id AND r.owner_id = $1
         GROUP BY v.id, r.label, v.version
       ) s) AS resumes
    FROM period`,
    [owner, timeZone, months],
  );

  return rows[0]!;
}
