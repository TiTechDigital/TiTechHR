# TiTech HRMS development progress

## Phase 1 · Repository audit

The existing project is a React 19 and TypeScript SPA built with Vite 8, TanStack Router, Query and Table, Shadcn UI and Radix primitives, Tailwind 4, Lucide, React Hook Form and Zod. File routes and layouts live in `src/routes` and `src/components/layout`. UI primitives, searchable and paginated tables, dialogs, theming, keyboard navigation and RTL preferences are reusable.

The existing browser suite exercises UI behavior. Tasks and users use generated records and simulated mutations. Dashboard charts, chat, integrations and settings are demonstrations or browser-local behavior. The template's auth forms simulate authentication, its auth store uses a JavaScript-readable cookie, and the authenticated route had no guard. The original checkout had no API, database, migrations, background jobs, real document storage or server-side permissions.

The imported code is MIT. Installed direct package metadata was checked. All direct packages report MIT except Lucide and Knip (ISC), and class-variance-authority, the import-sorting Prettier plugin, Playwright and TypeScript (Apache-2.0). The first backend dependency, node-postgres, is MIT. PostgreSQL uses the PostgreSQL License. The local Linux dependency tree contains 482 installed package versions with declared licenses. Review attribution for `caniuse-lite` (CC-BY-4.0), the MPL-2.0 terms for Lightning CSS and its native binding, and both notices from `victory-vendor` (MIT and ISC) if shipping those packages. The metadata audit did not cover optional binaries for other platforms or complete distribution notice collection.

## Implementation architecture

Use one same-origin web application with a Vite frontend and a modular Node API. Vite proxies API requests in development. PostgreSQL is the source of truth. Run migrations with an owner account and the API with a separate non-owner role. Put both tenant and company on scoped records and enforce them with PostgreSQL row-level policies and composite foreign keys. Authorize every operation in the API, with company membership, role, and employee or manager scope. Use opaque database-backed sessions and redact sensitive fields through explicit response schemas. Move sensitive data into dedicated tables with narrower grants. Use transactional audit and outbox writes for consequential mutations.

Add private object storage with quarantine, scanning, versioning and authorized download, then a background worker for retention, reminders, notifications and exports. Keep hosting, backups and recovery separate from the application and test restoration before rollout. Record country, locale, currency and time zone with the employment entity. Use decimal amounts or integer minor units with currency, and use dates or timestamp-with-time-zone according to the domain.

## Delivery roadmap

| Phase | Deliverable and release check                                                                                                                                                           |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Audit routes, data flows, licenses, and CI. Select the integration architecture.                                                                                                        |
| 2     | Sessions, role and membership checks, database migrations, isolated scope, audit events, and shared UI. Test unauthenticated, unauthorized and cross-company access against PostgreSQL. |
| 3     | Employees, organization, reporting lines, contracts, documents and self-service. Test employee lifecycle, document authorization and scoped imports/exports.                            |
| 4     | Attendance, shifts, timesheets, leave rules and approvals. Test overlapping entries, concurrent approvals, time zones, holiday calendars and balances.                                  |
| 5     | Compensation records, payroll periods, approvals, immutable payslips, payments and exports. Require a reviewed effective-dated country package before calculating a payroll run.        |
| 6     | Candidate pipeline, interviews, hiring conversion, onboarding and offboarding. Test conversion and lifecycle transitions with restricted candidate data.                                |
| 7     | Expenses, performance, training and assets. Test approval authority, receipts, review visibility, certifications and asset assignment history.                                          |
| 8     | Scoped analytics, CSV and Excel, notifications and configurable approval chains. Test export visibility, delivery retries, reminder deduplication and workflow audit history.           |
| 9     | Security and privacy review, accessibility, restore drills, load testing and end-to-end coverage. Review release readiness with an operator and jurisdiction specialists.               |

### Payroll boundary

Separate company compensation policy from statutory rules. Key each supported package by country, regulatory version and effective date range. Italy and Albania are the first integration targets. Each package needs authoritative source references, required input fields, reporting formats, rounding rules, and verified fixtures for tax and employee/employer contributions. Evaluate existing engines for API fit, version reproducibility, geographic coverage and commercial licensing. Store the package version and calculation inputs with every approved run. Countries without a validated package must remain unavailable for statutory calculation. No statutory rates are assumed.

## Implementation status

Phase 1 is complete for the existing application. Phase 2 delivers the session system, company-scoped permission checks, migration runner, transactional audit, operator provisioning, and reuse of the Shadcn layout and form primitives. Phase 3 delivers employee create/edit/search/filter/pagination, profile reads, departments, contract creation and history, self and manager profile scope, and headcount/hiring/contract-expiry indicators. Contracts currently record metadata and reject overlaps. They have no amendment/termination or document workflow.

Remaining Phase 2 and 3 work includes administrative role lifecycle, MFA, internal legal entities and positions, deeper employee lifecycle and profile fields, private files, retention and expanded self-service. Phases 4–9 remain planned. Original demonstration views and tests remain in the codebase; the main navigation exposes the implemented HR workflows.

## Second increment: full module frontend and API

Every module in the brief now has a working screen backed by the database and server-side permissions. Resources are declared once in `shared/resources.mjs` (fields, statuses, transitions, per-role access) and rendered by shared components in `src/features/hrms/kit`: a searchable, sortable, paginated table with filters, bulk actions and CSV export; create/edit dialogs; approval timeline; status badges; month calendars; charts; document upload.

| Area                                    | What exists                                                                                                                                                                                                             |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell                                   | Role-aware navigation, notifications bell, session context, dashboard with customizable widgets (saved in the browser).                                                                                                 |
| Employees                               | Tabbed profile (personal, contacts, bank, contracts, compensation, documents, leave, assets, training, performance, lifecycle, custom fields), lifecycle statuses, reporting lines, CSV import and export.              |
| Organization                            | Departments, org chart from reporting lines, legal entities, branches, locations, teams, positions, cost centers, policies.                                                                                             |
| Recruitment                             | Openings, candidates, drag-and-drop pipeline, interviews with feedback, communication log, hire-to-employee conversion, analytics.                                                                                      |
| Lifecycle                               | Onboarding and offboarding checklists, resignations and terminations (approval and status effects), exit interviews.                                                                                                    |
| Time                                    | Clock in/out with breaks and opt-in location, entries and approvals, corrections, timesheets, shifts and roster, schedules, holidays, reports.                                                                          |
| Leave                                   | Types, accrual with carry-forward, balances, requests with server-computed working days, overlap and balance checks, approvals, calendar.                                                                               |
| Payroll                                 | Structures, components, compensation, periods, run, adjustments, approval, payslips, payments, regulatory package registry for the 27 EU states and Albania, reports.                                                   |
| Expenses, performance, training, assets | Claims and mileage with receipts and reimbursement; cycles, reviews, OKRs, competencies, feedback; courses, sessions, enrolments, certifications, skills, plans, budgets; inventory, assignments, maintenance, returns. |
| Portals                                 | `My space` for employees and `My team` plus an approvals inbox for managers.                                                                                                                                            |
| Control                                 | Users and roles, audit log, approval chains, reminders worker (`pnpm worker`), retention purge.                                                                                                                         |

### Payroll boundary (unchanged by this increment)

No statutory rate is built in and no calculation engine is connected. A payroll run produces **pre-statutory** figures from company-defined components and records `statutory = no_verified_package` (or `package_<version>_engine_not_connected` when a verified package exists). Approving such a run needs an explicit acknowledgement, and payslips are labelled accordingly. Connecting Italy and Albania means adding a versioned engine adapter that consumes a verified `regulatory_package` and fills the statutory lines.

### Third increment: security, preferences and cleanup

- Sign-in has a two-factor step and a password-recovery flow (`/forgot-password`, `/reset-password`). Administrators can reset passwords, disable users and reset two-factor from the Administration page. A reset password forces a change before anything else loads.
- Settings now holds Preferences (language en/it/sq, date and number format, time zone), Security (password, authenticator with QR code) and the existing Appearance and Display pages. The dashboard layout is stored with the user's preferences on the server.
- A company switcher appears in the sidebar for users with several memberships, and Ctrl+K opens a global search over pages and employees.
- Contracts can be amended, terminated with a reason and renewed from the employee profile.
- Translations cover navigation, shell, common actions and statuses; record content and module pages that are not in the dictionary stay in English.
- Removed the demo template features (tasks, apps, chats, users, help centre, template sign-up/OTP/sign-in-2, template profile/account/notification settings) and their unused components and dependencies.
- `e2e/` holds a seeding script and `smoke.cjs`, which signs in as each role and opens every page of that role's sidebar.

### Known gaps

- No country payroll engine: payroll stays pre-statutory (see the boundary above).
- Uploaded files are checked by type and signature but not scanned for malware.
- Email is sent only when `SMTP_URL` is configured; otherwise the outbox just queues.
- Two-factor needs `HR_MFA_KEY` set on the API.
- Server error messages and seeded sample data (for example default checklist tasks) are English; the interface itself is translated.
- The e2e scripts (`smoke.cjs`, `workflows.cjs`, `ui-audit.cjs`) are not yet wired into CI.

## Verification for the first increment

- The migration runner applied both SQL migrations and accepted a repeat run with the same checksums.
- The PostgreSQL integration test exercised organization and employee writes, version conflicts, strict field validation, session revocation, cross-company and cross-tenant checks, database row-level policies, contract conflicts and audited reads, employee provisioning, and manager/self visibility.
- Chromium exercised sign-in, department creation, employee creation, contract creation, reload persistence, and logout through Vite and the API. Browser smoke fixtures were removed afterward.
- The existing browser test suite passed all 130 tests. The production build completes with a Vite warning for generated chunks over 500 kB.

## Frontend audit

- English, Italian and Albanian cover every module. One system: English text is the key (`src/features/hrms/i18n`), `<T>`/`tr()`/`trf()` at the point of use. `pnpm i18n:check` fails on missing keys, one-sided keys and unwrapped literals; a Vitest test checks key parity and placeholders.
- `e2e/workflows.cjs` runs the 12 required workflows and a backend-permission check at desktop, tablet and mobile (`E2E_VIEWPORT`).
- `e2e/ui-audit.cjs` walks every page per role, viewport, language and theme: horizontal overflow, accessible names, one h1, duplicate ids, contrast, keyboard focus, leftover English, console and API errors.
- Fixed: recruitment analytics called a report the role may not open (403); permission-message contrast; section headers overflowing on mobile; chart legend and muted-text contrast; onboarding strings; calendar month locale; template leftovers removed.
- Not covered: screen-reader testing by hand, and axe-core (MPL-2.0, not adopted).

## Integration note

The demonstration frontend uses the resource-based leave and attendance modules. The earlier dedicated API routes and migration files remain available for existing clients. Demo databases should be seeded independently of operational data.
