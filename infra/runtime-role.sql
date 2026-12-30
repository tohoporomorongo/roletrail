-- Run after schema.sql as the schema owner, inside the same transaction.
-- The password is supplied on stdin via psql, never as a process argument.
SELECT 'CREATE ROLE roletrail_app LOGIN'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'roletrail_app') \gexec
ALTER ROLE roletrail_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD :'runtime_password';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO roletrail_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO roletrail_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO roletrail_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO roletrail_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE ON SEQUENCES TO roletrail_app;
