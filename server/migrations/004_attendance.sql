CREATE TABLE hr.attendance_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ended_at timestamptz,
  CHECK (ended_at IS NULL OR ended_at >= started_at),
  FOREIGN KEY (tenant_id, company_id, employee_id) REFERENCES hr.employees (tenant_id, company_id, id)
);
CREATE UNIQUE INDEX attendance_one_open_entry ON hr.attendance_entries (employee_id) WHERE ended_at IS NULL;
CREATE INDEX attendance_company_history ON hr.attendance_entries (tenant_id, company_id, started_at DESC, id DESC);
CREATE INDEX attendance_employee_history ON hr.attendance_entries (employee_id, started_at DESC, id DESC);

ALTER TABLE hr.attendance_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE hr.attendance_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON hr.attendance_entries USING (
  tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
  AND company_id = nullif(current_setting('app.company_id', true), '')::uuid
);
GRANT SELECT, INSERT, UPDATE (ended_at) ON hr.attendance_entries TO hr_app;
