
-- Only loaded by restore-check.sh inside its disposable database.
WITH owner AS (
  INSERT INTO users (email, password_hash, time_zone)
  VALUES ('fixture@example.test', 'fixture', 'UTC') RETURNING id
), resume AS (
  INSERT INTO resumes (owner_id, label)
  SELECT id, 'Backend' FROM owner RETURNING id, owner_id
), version AS (
  INSERT INTO resume_versions (owner_id, resume_id, version, checksum, content)
  SELECT owner_id, id, 1, sha256(bytes), bytes
  FROM resume CROSS JOIN (VALUES (convert_to('%PDF-1.4 fixture %%EOF', 'UTF8'))) content(bytes)
  RETURNING id, owner_id
), application AS (
  INSERT INTO applications (owner_id, company, role, applied_at, resume_version_id, stage, outcome)
  SELECT owner_id, 'Kite Labs', 'Developer', now(), id, 'Applied', 'Active'
  FROM version RETURNING id, owner_id
)
INSERT INTO application_events (owner_id, application_id, type, next, source, occurred_at)
SELECT owner_id, id, 'created', '{"stage":"Applied"}', 'manual', now() FROM application;

RESET ROLE;
CREATE VIEW restore_probe AS
SELECT u.id, u.email, a.id AS job, a.role, a.stage, e.id AS event, e.next,
       r.label, v.id AS resume_version, v.version, v.checksum
FROM users u
JOIN applications a ON a.owner_id=u.id
JOIN application_events e ON e.application_id=a.id AND e.owner_id=u.id
JOIN resume_versions v ON v.id=a.resume_version_id AND v.owner_id=u.id
JOIN resumes r ON r.id=v.resume_id AND r.owner_id=u.id
WHERE sha256(v.content)=v.checksum;
