-- Creates a non-superuser role for the application's runtime connection, distinct from the
-- POSTGRES_USER bootstrap role (which the official postgres image always makes a superuser).
-- Postgres unconditionally bypasses Row-Level Security for superusers, FORCE ROW LEVEL SECURITY
-- included — see docs/ARCHITECTURE.md §4 and the RLS policies in prisma/migrations. Migrations
-- and seeding still run as the bootstrap owner role; only the app's runtime queries use this one.
--
-- This only runs on a brand-new Postgres data volume (docker-entrypoint-initdb.d convention). If
-- your local volume predates this file, run its statements manually once via `docker exec`.

CREATE ROLE appointment_os_app WITH LOGIN PASSWORD 'appointment_os_app_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO appointment_os_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO appointment_os_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO appointment_os_app;
ALTER DEFAULT PRIVILEGES FOR ROLE appointment_os IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO appointment_os_app;
ALTER DEFAULT PRIVILEGES FOR ROLE appointment_os IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO appointment_os_app;
