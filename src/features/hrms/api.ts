export type Session = {
  email: string
  role: string
  company_name: string
  country: string
  currency: string
  time_zone: string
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

export type Department = { id: string; name: string }

export type EmployeeInput = {
  first_name: string
  last_name: string
  work_email: string
  job_title: string
  hire_date: string
  status: 'active' | 'inactive'
  department_id: string | null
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
    message: string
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
      data?.message ?? 'Could not reach TiTech HRMS.'
    )
  }
  return data
}
