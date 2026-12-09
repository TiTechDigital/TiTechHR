CREATE TABLE hr.leave_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  name text NOT NULL,
  UNIQUE (tenant_id, company_id, id),
  UNIQUE (tenant_id, company_id, name),
  FOREIGN KEY (tenant_id, company_id) REFERENCES hr.companies (tenant_id, id)
);

CREATE TABLE hr.leave_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  type_id uuid NOT NULL,
  year integer NOT NULL CHECK (year BETWEEN 2000 AND 2200),
  days integer NOT NULL CHECK (days BETWEEN 0 AND 366),
  UNIQUE (tenant_id, company_id, employee_id, type_id, year),
  FOREIGN KEY (tenant_id, company_id, employee_id) REFERENCES hr.employees (tenant_id, company_id, id),
  FOREIGN KEY (tenant_id, company_id, type_id) REFERENCES hr.leave_types (tenant_id, company_id, id)
);

CREATE TABLE hr.leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  type_id uuid NOT NULL,
  year integer NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  days integer GENERATED ALWAYS AS (ends_on - starts_on + 1) STORED,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid REFERENCES hr.users,
  CHECK (ends_on >= starts_on AND extract(year FROM starts_on) = year AND extract(year FROM ends_on) = year),
  CHECK ((status = 'pending') = (decided_at IS NULL AND decided_by IS NULL)),
  FOREIGN KEY (tenant_id, company_id, employee_id, type_id, year)
    REFERENCES hr.leave_allocations (tenant_id, company_id, employee_id, type_id, year),
  EXCLUDE USING gist (employee_id WITH =, daterange(starts_on, ends_on, '[]') WITH &&)
    WHERE (status IN ('pending', 'approved'))
);
CREATE INDEX leave_request_scope ON hr.leave_requests (tenant_id, company_id, year, status, submitted_at DESC);
CREATE INDEX leave_request_balance ON hr.leave_requests (tenant_id, company_id, employee_id, type_id, year);

DO $$
DECLARE relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY['leave_types', 'leave_allocations', 'leave_requests'] LOOP
    EXECUTE format('ALTER TABLE hr.%I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE hr.%I FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format(
      'CREATE POLICY company_scope ON hr.%I USING (
        tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid
        AND company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid
      )', relation);
  END LOOP;
END $$;

GRANT SELECT, INSERT ON hr.leave_types TO hr_app;
GRANT SELECT, INSERT, UPDATE (days) ON hr.leave_allocations TO hr_app;
GRANT SELECT, INSERT, UPDATE (status, decided_at, decided_by) ON hr.leave_requests TO hr_app;
