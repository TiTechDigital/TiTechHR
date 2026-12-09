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

## Leave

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

## Attendance

| Method and path              | Request and result                                                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /attendance/entries`    | Returns the caller's time entries and current clock state. Accepts optional `page`, `from`, and `through` filters on the start date in the company's time zone. |
| `GET /attendance/team`       | Returns entries for direct reports or the company for authorized HR staff. Accepts the same filters.                                                            |
| `POST /attendance/clock-in`  | Opens one time entry for the signed-in active employee using the server timestamp. Takes an empty JSON object.                                                  |
| `POST /attendance/clock-out` | Closes the caller's open `entry_id` with the server timestamp.                                                                                                  |

These routes use the session's tenant and company scope and record attendance and leave mutations in the audit log.
