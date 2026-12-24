-- Resolve pgcrypto digest() from the extensions schema in the audit trigger.
-- Already applied and verified on the original staging and production projects.
alter function public.set_audit_hash() set search_path = pg_catalog, extensions, public;
