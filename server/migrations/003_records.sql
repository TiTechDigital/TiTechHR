-- Generic company-scoped resource store, files, notifications and email outbox.
ALTER TABLE hr.employees DROP CONSTRAINT employees_status_check;
ALTER TABLE hr.employees ADD CONSTRAINT employees_status_check CHECK (status IN (
  'active', 'inactive', 'onboarding', 'probation', 'on_leave', 'notice_period', 'terminated'));
ALTER TABLE hr.audit_events ADD COLUMN detail text;
GRANT UPDATE (department_id) ON hr.employees TO hr_app;
GRANT SELECT ON hr.audit_events TO hr_app;
GRANT INSERT ON hr.users TO hr_app;
GRANT INSERT, UPDATE ON hr.memberships TO hr_app;
GRANT UPDATE (user_id) ON hr.employees TO hr_app;

CREATE TABLE hr.records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  kind text NOT NULL,
  owner_employee_id uuid,
  status text,
  data jsonb NOT NULL DEFAULT '{}',
  history jsonb NOT NULL DEFAULT '[]',
  created_by uuid NOT NULL REFERENCES hr.users,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 1,
  FOREIGN KEY (tenant_id, company_id) REFERENCES hr.companies (tenant_id, id),
  FOREIGN KEY (tenant_id, company_id, owner_employee_id) REFERENCES hr.employees (tenant_id, company_id, id),
  CHECK (jsonb_typeof(data) = 'object')
);
CREATE INDEX records_kind ON hr.records (tenant_id, company_id, kind, created_at DESC);
CREATE INDEX records_owner ON hr.records (tenant_id, company_id, owner_employee_id, kind);
CREATE UNIQUE INDEX records_one_detail ON hr.records (tenant_id, company_id, owner_employee_id)
  WHERE kind = 'employee_detail';

CREATE TABLE hr.files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  name text NOT NULL,
  mime text NOT NULL,
  size integer NOT NULL CHECK (size > 0),
  sha256 text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  uploaded_by uuid NOT NULL REFERENCES hr.users,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, company_id) REFERENCES hr.companies (tenant_id, id)
);

CREATE TABLE hr.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES hr.users,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  link text,
  category text NOT NULL DEFAULT 'general',
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, company_id) REFERENCES hr.companies (tenant_id, id)
);
CREATE UNIQUE INDEX notifications_dedupe ON hr.notifications (tenant_id, company_id, user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX notifications_user ON hr.notifications (tenant_id, company_id, user_id, created_at DESC);

CREATE TABLE hr.email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES hr.users,
  subject text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, company_id) REFERENCES hr.companies (tenant_id, id)
);

DO $$
DECLARE relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY['records', 'files', 'notifications', 'email_outbox'] LOOP
    EXECUTE format('ALTER TABLE hr.%I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE hr.%I FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format(
      'CREATE POLICY company_scope ON hr.%I USING (
        tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid
        AND company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid
      )', relation);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON hr.records TO hr_app;
GRANT SELECT, INSERT ON hr.files TO hr_app;
GRANT SELECT, INSERT, UPDATE ON hr.notifications TO hr_app;
GRANT SELECT, INSERT, UPDATE ON hr.email_outbox TO hr_app;
