-- Roles, grants and Row-Level Security. Must run as a superuser/owner role.
-- Dev passwords are placeholders; scripts/migrate.ts re-sets them from DATABASE_URL / DATABASE_ADMIN_URL.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN PASSWORD 'app_pass' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_user') THEN
    CREATE ROLE admin_user LOGIN PASSWORD 'admin_pass' NOSUPERUSER BYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

-- Enforce attributes even if the roles pre-existed.
ALTER ROLE app_user NOSUPERUSER NOBYPASSRLS;
ALTER ROLE admin_user NOSUPERUSER BYPASSRLS;

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO app_user, admin_user', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO app_user, admin_user;

-- Tenant-owned tables: RLS enabled AND forced, one isolation policy each.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tenant_domains','tenant_config','users','memberships','invites','markup_rules','bookings','audit_log']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;

-- tenants: the row itself is the tenant, keyed by id.
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenants
  USING (id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- app_user: least privilege. Tenant lifecycle (create/suspend/domains) is the audited admin path.
GRANT SELECT ON tenants, tenant_domains TO app_user;
GRANT SELECT, INSERT, UPDATE ON tenant_config TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON users, memberships, invites, markup_rules, bookings TO app_user;
GRANT SELECT, INSERT ON audit_log TO app_user;  -- append-only for the app role

-- admin_user: audited super-admin path (BYPASSRLS), full DML.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO admin_user;
REVOKE ALL ON TABLE _prisma_migrations FROM admin_user, app_user;
