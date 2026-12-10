export type Session = {
  email: string
  role: string
  company_name: string
  country: string
  currency: string
  time_zone: string
  employee_id: string | null
  admin: boolean
  must_change_password?: boolean
  mfa_enabled?: boolean
  resources: Record<string, { read: boolean; create: boolean; write: boolean }>
  access: {
    employee_read: boolean
    employee_write: boolean
    department_write: boolean
    contract_read: boolean
    contract_write: boolean
    leave_review: boolean
    leave_admin: boolean
    attendance_team: boolean
  }
}

export const EMPLOYEE_STATUSES = [
  'active',
  'onboarding',
  'probation',
  'on_leave',
  'notice_period',
  'inactive',
  'terminated',
] as const
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number]

export type Department = { id: string; name: string }

export type EmployeeInput = {
  first_name: string
  last_name: string
  work_email: string
  job_title: string
  hire_date: string
  status: EmployeeStatus
  department_id: string | null
  manager_id?: string | null
}

export type Employee = EmployeeInput & {
  id: string
  number: string
  department: string | null
  revision: number
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra: Record<string, unknown> = {}
  ) {
    super(message)
  }
}

export async function api<T>(
  path: string,
  method = 'GET',
  body?: unknown
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers:
      body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) {
    throw new ApiError(
      response.status,
      data?.message ?? 'Could not reach TiTech HRMS.',
      data ?? {}
    )
  }
  return data
}

export type { FieldDef, ResourceDef, ActionDef } from '@shared/resources.mjs'
export type RecordData = Record<string, unknown>
export type RecordAction = { to: string; label: string; note: boolean }
export type HistoryEntry = {
  at: string
  by: string
  role: string
  to: string
  note: string | null
  step?: number
  label?: string
}
export type RecordItem = {
  id: string
  kind: string
  status: string | null
  owner_employee_id: string | null
  owner_name: string | null
  data: RecordData
  history: HistoryEntry[]
  revision: number
  created_at: string
  updated_at: string
  actions: RecordAction[]
  can_edit: boolean
}
export type RecordPage = {
  items: RecordItem[]
  total: number
  page_size: number
}
export type EmployeeRef = {
  id: string
  name: string
  job_title: string
  status: string
  manager_id: string | null
  department: string | null
}
