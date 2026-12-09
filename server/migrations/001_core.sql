CREATE SCHEMA hr;
REVOKE ALL ON SCHEMA hr FROM PUBLIC;

CREATE TABLE hr.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL
);
CREATE TABLE hr.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hr.tenants,
  slug text NOT NULL,
  name text NOT NULL,
  country char(2) NOT NULL,
  currency char(3) NOT NULL,
  time_zone text NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, slug)
);
CREATE TABLE hr.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  disabled_at timestamptz
);
CREATE TABLE hr.memberships (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES hr.users,
  role text NOT NULL CHECK (role IN (
    'super_administrator', 'company_administrator', 'hr_manager', 'hr_employee',
    'payroll_manager', 'finance_manager', 'department_manager', 'employee', 'recruiter'
  )),
  PRIMARY KEY (tenant_id, company_id, user_id),
  FOREIGN KEY (tenant_id, company_id) REFERENCES hr.companies (tenant_id, id)
);
CREATE TABLE hr.sessions (
  token_hash text PRIMARY KEY,
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (tenant_id, company_id, user_id) REFERENCES hr.memberships ON DELETE CASCADE
);
CREATE INDEX sessions_expiry ON hr.sessions (expires_at);
CREATE TABLE hr.sign_in_limits (
  key text PRIMARY KEY,
  window_starts_at timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts > 0)
);

CREATE TABLE hr.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  name text NOT NULL,
  UNIQUE (tenant_id, company_id, id),
  UNIQUE (tenant_id, company_id, name),
  FOREIGN KEY (tenant_id, company_id) REFERENCES hr.companies (tenant_id, id)
);
CREATE TABLE hr.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  department_id uuid,
  user_id uuid,
  manager_id uuid,
  first_name text NOT NULL,
  last_name text NOT NULL,
  work_email text NOT NULL,
  job_title text NOT NULL,
  hire_date date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  revision integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, company_id, id),
  UNIQUE (tenant_id, company_id, work_email),
  UNIQUE (tenant_id, company_id, user_id),
  FOREIGN KEY (tenant_id, company_id) REFERENCES hr.companies (tenant_id, id),
  FOREIGN KEY (tenant_id, company_id, department_id) REFERENCES hr.departments (tenant_id, company_id, id),
  FOREIGN KEY (tenant_id, company_id, manager_id) REFERENCES hr.employees (tenant_id, company_id, id),
  FOREIGN KEY (tenant_id, company_id, user_id) REFERENCES hr.memberships (tenant_id, company_id, user_id),
  CHECK (manager_id <> id)
);
CREATE INDEX employees_directory ON hr.employees (tenant_id, company_id, last_name, first_name, id);
CREATE INDEX employees_manager ON hr.employees (tenant_id, company_id, manager_id);
CREATE TABLE hr.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES hr.users,
  action text NOT NULL,
  resource_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, company_id) REFERENCES hr.companies (tenant_id, id)
);
CREATE INDEX audit_scope_time ON hr.audit_events (tenant_id, company_id, occurred_at DESC);

DO $$
DECLARE relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY['departments', 'employees', 'audit_events'] LOOP
    EXECUTE format('ALTER TABLE hr.%I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE hr.%I FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format(
      'CREATE POLICY company_scope ON hr.%I USING (
        tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid
        AND company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid
      )', relation);
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA hr TO hr_app;
GRANT SELECT ON hr.tenants, hr.companies, hr.users, hr.memberships TO hr_app;
GRANT SELECT, INSERT, DELETE ON hr.sessions TO hr_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON hr.sign_in_limits TO hr_app;
GRANT SELECT, INSERT, UPDATE ON hr.employees TO hr_app;
GRANT SELECT, INSERT ON hr.departments TO hr_app;
GRANT INSERT ON hr.audit_events TO hr_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA hr TO hr_app;
