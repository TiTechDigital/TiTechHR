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

Remaining Phase 2 and 3 work includes administrative role lifecycle, MFA, internal legal entities and positions, deeper employee lifecycle and profile fields, private files, retention and expanded self-service. Phase 4 has started with leave and time clock workflows. Phases 5–9 remain planned. Original demonstration views and tests remain in the codebase; the main navigation exposes the implemented HR workflows.

## Verification for the first increment

- The migration runner applied both SQL migrations and accepted a repeat run with the same checksums.
- The PostgreSQL integration test exercised organization and employee writes, version conflicts, strict field validation, session revocation, cross-company and cross-tenant checks, database row-level policies, contract conflicts and audited reads, employee provisioning, and manager/self visibility.
- Chromium exercised sign-in, department creation, employee creation, contract creation, reload persistence, and logout through Vite and the API. Browser smoke fixtures were removed afterward.
- The existing browser test suite passed all 130 tests. The production build completes with a Vite warning for generated chunks over 500 kB.

## Phase 4 · Workforce workflows

- Leave includes company-defined types, annual allocations, balances, employee applications and withdrawals, HR and direct manager decisions, and scoped request history. The current policy uses calendar days, including holidays and weekends. Half days, accrual, carry-forward, work schedules, and configurable approval chains remain pending.
- Attendance includes server-timestamped clock-in/out, a single open entry per employee, filterable history in company time, and scoped team attendance. Breaks, corrections, shifts, timesheet submissions, and overtime policies remain pending.
- These screens reuse the existing Shadcn layout and require the Node API and PostgreSQL. Apply migrations 003 and 004 before starting the API. No new package dependencies were added.

- The workforce dashboard includes current clock-ins and pending leave approvals within the viewer's authorized scope.
- PostgreSQL tests cover concurrent leave reservations and clock-ins, request overlap, balance consistency, audit records, and cross-company and role boundaries. Chromium smoke checks cover HR setup, mobile employee requests and clock entries, manager approval and team attendance, and persistence after reload.
