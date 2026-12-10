# Development and operations

## Local setup

Use Node.js 24, pnpm 12.23.0, and a PostgreSQL 17 development database. The database should listen on loopback or a private development network. Install dependencies with `pnpm install --frozen-lockfile`.

Create a database called `titechhr`, an administrator or migration role that owns it, and an application login named `hr_app`. Set the login password through your PostgreSQL client or secret manager. For example, use the following in a local `psql` admin session, then use its interactive password prompt.

```sql
CREATE ROLE hr_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
```

```text
\password hr_app
```

The migration role needs permission to install the trusted `btree_gist` extension and grant privileges to `hr_app`. The app role must have no membership in the owner role. Supply `DATABASE_ADMIN_URL` to `pnpm db:migrate` in a private environment, then rerun the command any time a migration is added. Applied migrations are checked for changes and run under a transaction and advisory lock.

Run `pnpm db:bootstrap` once for a new company with these variables in the process environment or a private, ignored env file. To use an env file with Node, run `node --env-file=/private/path/bootstrap.env server/bootstrap.mjs`.

| Variable                              | Purpose                                                       |
| ------------------------------------- | ------------------------------------------------------------- |
| `DATABASE_ADMIN_URL`                  | Connection string for provisioning                            |
| `HR_TENANT_SLUG`, `HR_COMPANY_SLUG`   | Sign-in codes using lowercase letters, digits and hyphens     |
| `HR_COMPANY_NAME`                     | Company display name                                          |
| `HR_COUNTRY`, `HR_CURRENCY`           | Uppercase ISO country and currency codes                      |
| `HR_TIME_ZONE`                        | IANA time zone such as `Europe/Rome`                          |
| `HR_ADMIN_EMAIL`, `HR_ADMIN_PASSWORD` | Initial admin login with a password of at least 14 characters |

Start the API with `DATABASE_URL` set to the **hr_app** connection string and `HR_ORIGIN=http://localhost:3000` using `pnpm dev:api`. Start Vite in another terminal with `pnpm dev --port 3000 --strictPort`. Use the exact configured origin in your browser. The API binds to loopback on port 3001 and Vite proxies `/api` to it. Sign in with the credentials you provisioned.

Optional environment variables for the API and worker: `HR_MFA_KEY` (64 hex characters, e.g. `openssl rand -hex 32`) enables two-factor enrolment; `SMTP_URL` (and optionally `HR_MAIL_FROM`) lets `pnpm worker` deliver queued email, including password-reset links; `HR_STORAGE_DIR` sets where uploaded files are kept.

Browser smoke test: with the API and Vite running and a seeded demo company, run `node e2e/seed-roles.mjs` once and then `NODE_PATH=$(npm root -g) node e2e/smoke.cjs` (set `E2E_CHROMIUM` to a Chromium binary if Playwright cannot find one). It signs in as each role and opens every page that role's sidebar offers.

`node e2e/workflows.cjs` runs the 12 required workflows plus a backend-permission check (`E2E_VIEWPORT=desktop|tablet|mobile`, `E2E_SHOTS=dir` saves screenshots on failure). `node e2e/ui-audit.cjs [--lang it|sq] [--role admin|employee|manager] [--viewport tablet|mobile] [--dark]` audits layout, accessibility and untranslated text; it sets the user's language preference. `pnpm i18n:check` verifies the translation dictionaries.

## Provision employees and managers

Use `pnpm db:member` with `DATABASE_ADMIN_URL`, tenant and company slugs, `HR_MEMBER_EMAIL`, and `HR_MEMBER_ROLE`. Pass `HR_MEMBER_PASSWORD` through the operator's private environment for a new account. An existing account can be granted another company membership without resetting its password. For roles `employee` and `department_manager`, supply `HR_EMPLOYEE_ID` from the employee profile URL. Set `HR_MANAGER_ID` to an employee record UUID in the same company to assign a direct reporting relationship during provisioning. The operator CLI provisions new memberships. Role changes, password recovery, and a web-based administration workflow are pending.

## Verification

Run `pnpm build`, `pnpm lint`, `pnpm format:check`, and `pnpm test` after installing Chromium with `pnpm test:browser:install` or configuring a compatible system Chromium for Vitest. Use a dedicated migrated database named `titechhr_test` and set `TEST_DATABASE_ADMIN_URL` and `TEST_DATABASE_URL` for `pnpm test:api`. The integration test adds isolated fixtures to that test database.

## Serving the application

Serve `dist/` through a TLS reverse proxy with an SPA fallback for frontend URLs. Route `/api/` to the loopback Node API without rewriting the path. Set `NODE_ENV=production` and an HTTPS `HR_ORIGIN` to enforce Secure session cookies and exact-origin mutation checks. Keep admin credentials out of the web process. The API's IP limit uses the directly connected peer. Behind a shared proxy, apply client-aware limits at the proxy and account for the shared backend limit. Use an encrypted, access-controlled database connection when PostgreSQL is remote.

Before storing employee data in a live deployment, complete operator procedures for credential recovery, user provisioning, database backups with tested restore, access review, session and audit retention, monitoring, and incident response. Contract history currently records metadata without document bytes. Multi-factor authentication, secure document storage, automated retention, and payroll processing are later phases.
