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
