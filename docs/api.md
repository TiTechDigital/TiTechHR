# HRMS API

All endpoints are same-origin JSON under `/api`. Responses include `Cache-Control: no-store`. Use the session cookie returned by sign-in. Mutations require the configured Origin header, and request bodies use `application/json`.

| Method and path                  | Request and result                                                                                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /session`                  | `tenant`, `company`, `email`, `password`. Sets an eight-hour HTTP-only session cookie and returns company context, email and role.                                                           |
| `GET /session`                   | Returns company context and capabilities for the current membership.                                                                                                                         |
| `POST /session/logout`           | Revokes the current session and clears its cookie.                                                                                                                                           |
| `GET /dashboard`                 | Returns total, active, inactive and recent hires for the caller's authorized scope. Includes expiring contract counts where permitted.                                                       |
| `GET /employees`                 | Optional `q`, `status` and one-based `page`. Returns `items`, `total` and `page_size`.                                                                                                       |
| `POST /employees`                | Creates an employee. Takes `first_name`, `last_name`, `work_email`, `job_title`, `hire_date` (ISO date), `status` (active or inactive), and nullable `department_id`. Returns the record ID. |
| `GET /employees/{id}`            | Reads the employee's profile within the caller's scope.                                                                                                                                      |
| `PATCH /employees/{id}`          | Takes the employee fields and the current `revision`. Returns the record ID or a conflict if another update won.                                                                             |
| `GET /employees/{id}/contracts`  | Returns contract history for a permitted staff member or the employee themselves. Writes an audit event.                                                                                     |
| `POST /employees/{id}/contracts` | Takes `reference`, `kind` (permanent, fixed_term or internship), `starts_on`, and nullable `ends_on`. End dates are inclusive. Overlapping records are rejected.                             |
| `GET /departments`               | Returns company department IDs and names for HR workforce administrators.                                                                                                                    |
| `POST /departments`              | Takes a department `name` and returns its ID and name.                                                                                                                                       |

Responses use `{ "message": "…" }` for errors. Expect 400 for invalid input, 401 for a missing session or rejected credentials, 403 for denied permissions or origin, 404 for absent or out-of-scope records, 409 for conflicting changes, and 429 for excessive sign-in attempts.

Company administrators, HR managers, and explicitly company-assigned super administrators can manage employees, departments and contracts. HR employees can manage basic employee records. Department managers have read access to their own and direct report profiles. Employees can view their linked profile and contracts. Payroll, finance and recruitment roles have no workforce API access in this phase. Company scope comes from the session's database membership, with PostgreSQL row-level policies on workforce data.

## Module API (resource records)

Every module beyond core employees, departments and contracts (organization, documents, recruitment, onboarding, attendance, leave, payroll, expenses, performance, training, assets, workflow) is a **resource kind** defined once in `shared/resources.mjs`. The same definition drives API validation, permissions and workflow on the server and the tables and forms in the frontend. Records live in `hr.records` (JSONB `data`, `status`, `history`), protected by row-level security on tenant and company.

| Method and path                                                      | Purpose                                                                                                                                                                            |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /records/{kind}`                                                | Query `page`, `page_size` (≤500), `q`, `status`, `owner`, `sort`, `dir`, `f_{field}`. Each item includes `actions` (transitions you may run now), `can_edit` and `history`.        |
| `POST /records/{kind}`                                               | Creates a record. Self-service kinds force the owner to the caller. Validation is derived from the field definitions.                                                              |
| `GET/PATCH/DELETE /records/{kind}/{id}`                              | Read, update (with `revision`) or delete within scope. Final records are immutable except for administrators.                                                                      |
| `POST /records/{kind}/{id}/transition`                               | `to`, optional `note`, `acknowledge`. Enforces allowed transitions, approver rules (never the owner), team-manager scope, approval chains and notes where required.                |
| `GET /session`                                                       | Also returns `employee_id`, `admin` and `resources` (per-kind `read`, `create`, `write`) so the UI only offers what the API will allow.                                            |
| `POST /actions/clock`                                                | `action`: `in`, `out`, `break_start`, `break_end`; optional opt-in `location`. `GET /clock` returns the open entry.                                                                |
| `POST /actions/start-process`                                        | `employee_id`, `process` (onboarding or offboarding). Creates the checklist with due dates.                                                                                        |
| `POST /actions/hire`                                                 | `application_id`, `work_email`, `hire_date`. Converts an application in the offer stage into an employee and starts onboarding.                                                    |
| `POST /actions/accrue-leave`                                         | `year`. Idempotently allocates leave from each leave type's accrual policy, with carry-forward caps. HR managers and administrators.                                               |
| `POST /actions/payroll-run`                                          | `period_id`. Calculates payroll entries in one transaction. See the payroll boundary in `development-progress.md`.                                                                 |
| `POST /actions/reminders`, `/retention`                              | Run reminder generation or the 24-month candidate retention purge on demand.                                                                                                       |
| `GET /leave/balances/summary`                                        | `year`, optional `employee`. Allocated, taken, pending and available days per leave type, scoped to self, team or HR.                                                              |
| `GET /insights`                                                      | Role-scoped dashboard data: birthdays, anniversaries, attendance today, absence trend, departments, turnover, payroll, pending approvals.                                          |
| `GET /reports/{name}`                                                | `headcount`, `departments`, `recruitment`, `attendance`, `absence`, `leave`, `turnover`, `payroll`, `salary`, `training`, `expenses`, `accounting_export`. Role-scoped.            |
| `GET /lookup/employees`                                              | Minimal directory (id, name, title, department, manager, status) for pickers and the org chart.                                                                                    |
| `GET /notifications`, `POST /notifications/read`                     | In-app inbox and mark-as-read. Each notification also queues an email in `hr.email_outbox`.                                                                                        |
| `POST /files`, `GET /files/{id}`                                     | Raw upload (≤5 MB; PDF, PNG, JPEG, DOCX, XLSX, TXT, CSV; magic bytes checked) and authorised download. Download is allowed only if you can read a record that references the file. |
| `GET/POST /admin/members`, `PATCH /admin/members/{id}`, `GET /audit` | Company administrators: users, roles and the audit log.                                                                                                                            |

## Security, preferences and company switching

All routes are origin-checked for state changes and need a session cookie unless noted.

| Route                                                                 | Purpose                                                                                                                                                                                  |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/session`                                                   | Sign in. When the user has two-factor authentication on, a request without `code` returns 401 with `{ "mfa_required": true }`; resend with the 6-digit `code`. Codes cannot be replayed. |
| `POST /api/password/forgot` (no session)                              | Body `tenant`, `company`, `email`. Always answers 200. A one-hour, single-use token is queued in the email outbox with a link to `/reset-password?token=`.                               |
| `POST /api/password/reset` (no session)                               | Body `token`, `password` (14+ characters). Revokes every session of the user.                                                                                                            |
| `POST /api/me/password`                                               | Change own password; signs out other devices.                                                                                                                                            |
| `POST /api/me/mfa/setup`, `/enable`, `/disable`                       | TOTP enrolment (RFC 6238). The secret is sealed with AES-256-GCM using `HR_MFA_KEY` (64 hex characters); without the key these routes answer 503.                                        |
| `GET` / `PUT /api/preferences`                                        | Per-user `language` (`en`, `it`, `sq`), `locale`, `time_zone` and `dashboard` layout.                                                                                                    |
| `GET /api/session/companies`, `POST /api/session/switch`              | List the user's companies and switch; switching issues a new session.                                                                                                                    |
| `POST /api/admin/members/:id/reset-password`, `/status`, `/mfa-reset` | Administrators only. Reset sets a temporary password and forces a change at next sign-in; `status` takes `{ "disabled": boolean }`. All are audited.                                     |
| `PATCH /api/employees/:id/contracts/:contractId`                      | `{ "action": "amend", ... }` or `{ "action": "terminate", "terminated_on", "reason" }`. Renewal is a new contract through `POST`.                                                        |

While `must_change_password` is set, every route except `/api/session`, `/api/me/password` and logout answers 403 with `{ "must_change_password": true }`.

Email in the outbox is delivered by `pnpm worker` through SMTP only when `SMTP_URL` is set (`HR_MAIL_FROM` is optional). Without it messages stay queued.

## Legacy leave API

All dates are ISO calendar dates. Allocations cover one calendar year and use whole calendar days. Pending requests reserve days. Approval consumes the reservation, and rejection or withdrawal releases it.

| Method and path                                     | Request and result                                                                                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /leave/balances?year=YYYY`                     | Returns the signed-in employee's balances and whether an active employee record is available.                                                                                  |
| `GET /leave/requests?year=YYYY`                     | Returns the signed-in employee's requests. Supports `page` and `status` filters.                                                                                               |
| `POST /leave/requests`                              | Submits `type_id`, `starts_on`, and `ends_on` for the signed-in employee. Rejects insufficient balance and overlapping active requests.                                        |
| `GET /leave/review?year=YYYY`                       | Lists requests available to an HR approver or direct manager. Supports `page` and `status` filters.                                                                            |
| `PATCH /leave/requests/{id}`                        | Sets `status` to `approved`, `rejected`, or `withdrawn` on a pending request. Employees withdraw their own requests and authorized approvers decide other employees' requests. |
| `GET /leave/types`, `POST /leave/types`             | Lists company leave types or creates a type with `name`. Available to HR administrators.                                                                                       |
| `GET /leave/allocations`, `POST /leave/allocations` | Reads balances for `employee_id` and `year`, or sets the total `days` for `employee_id`, `type_id`, and `year`. Available to HR administrators.                                |

## Legacy attendance API

| Method and path              | Request and result                                                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /attendance/entries`    | Returns the caller's time entries and current clock state. Accepts optional `page`, `from`, and `through` filters on the start date in the company's time zone. |
| `GET /attendance/team`       | Returns entries for direct reports or the company for authorized HR staff. Accepts the same filters.                                                            |
| `POST /attendance/clock-in`  | Opens one time entry for the signed-in active employee using the server timestamp. Takes an empty JSON object.                                                  |
| `POST /attendance/clock-out` | Closes the caller's open `entry_id` with the server timestamp.                                                                                                  |

These routes use the session's tenant and company scope and record attendance and leave mutations in the audit log.
