CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE hr.contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('permanent', 'fixed_term', 'internship')),
  starts_on date NOT NULL,
  ends_on date,
  reference text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, company_id, employee_id) REFERENCES hr.employees (tenant_id, company_id, id),
  UNIQUE (tenant_id, company_id, reference),
  CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CHECK (kind = 'permanent' OR ends_on IS NOT NULL),
  EXCLUDE USING gist (employee_id WITH =, daterange(starts_on, ends_on, '[]') WITH &&)
);

CREATE INDEX contracts_expiry ON hr.contracts (tenant_id, company_id, ends_on) WHERE ends_on IS NOT NULL;
CREATE INDEX contracts_employee ON hr.contracts (tenant_id, company_id, employee_id, starts_on DESC);

ALTER TABLE hr.contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hr.contracts FORCE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON hr.contracts USING (
  tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
  AND company_id = nullif(current_setting('app.company_id', true), '')::uuid
);
GRANT SELECT, INSERT ON hr.contracts TO hr_app;
