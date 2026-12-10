ALTER TABLE hr.users
  ADD COLUMN totp_secret text,
  ADD COLUMN totp_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN totp_last_step bigint,
  ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;
GRANT UPDATE (password_hash, totp_secret, totp_enabled, totp_last_step, must_change_password, disabled_at) ON hr.users TO hr_app;

CREATE TABLE hr.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES hr.users ON DELETE CASCADE,
  data jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(data) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON hr.user_preferences TO hr_app;

CREATE TABLE hr.password_resets (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES hr.users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_resets_user ON hr.password_resets (user_id);
GRANT SELECT, INSERT, DELETE ON hr.password_resets TO hr_app;

ALTER TABLE hr.contracts
  ADD COLUMN terminated_on date,
  ADD COLUMN termination_reason text;
GRANT UPDATE (reference, kind, ends_on, terminated_on, termination_reason) ON hr.contracts TO hr_app;
