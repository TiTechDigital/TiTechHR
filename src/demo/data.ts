export type Role = 'hr' | 'employee' | 'manager'
export type Decision = 'In attesa' | 'Approvata' | 'Respinta'
export type Employee = {
  id: string
  name: string
  title: string
  team: string
  hire: string
}
export type Leave = {
  id: string
  from: string
  to: string
  days: number
  status: Decision
}
export type Shift = { id: string; start: number; end: number | null }
export type Candidate = {
  id: string
  name: string
  title: string
  stage: number
}
export type Expense = {
  id: string
  title: string
  amount: number
  status: Decision
}
export type DemoData = {
  employees: Employee[]
  leave: Leave[]
  shifts: Shift[]
  candidates: Candidate[]
  expenses: Expense[]
}

export const roles: Record<Role, { title: string; name: string }> = {
  hr: { title: 'Responsabile HR', name: 'Giulia Riva' },
  employee: { title: 'Dipendente', name: 'Marco Bianchi' },
  manager: { title: 'Manager', name: 'Elena Rossi' },
}
export const stages = ['Candidatura', 'Colloquio', 'Offerta', 'Assunto']
export const allocation = 20
export const storageKey = 'titech-hrms-presentation-v1'
export const id = () => crypto.randomUUID()
export const italianDate = (date: string | number) =>
  new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium' }).format(
    typeof date === 'string' ? new Date(date + 'T12:00:00') : new Date(date)
  )
export const euro = (amount: number) =>
  new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(
    amount
  )

export function dateAtOffset(offset: number) {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

export function remaining(data: DemoData) {
  return (
    allocation -
    data.leave
      .filter((record) => record.status === 'Approvata')
      .reduce((total, record) => total + record.days, 0)
  )
}

export function initialData(): DemoData {
  return {
    employees: [
      {
        id: 'manager',
        name: 'Elena Rossi',
        title: 'Engineering Manager',
        team: 'Engineering',
        hire: '2022-05-16',
      },
      {
        id: 'employee',
        name: 'Marco Bianchi',
        title: 'Software Engineer',
        team: 'Engineering',
        hire: '2023-02-13',
      },
      {
        id: 'hr',
        name: 'Giulia Riva',
        title: 'HR Manager',
        team: 'People & Culture',
        hire: '2021-10-04',
      },
      {
        id: 'qa',
        name: 'Arta Hoxha',
        title: 'QA Engineer',
        team: 'Engineering',
        hire: dateAtOffset(-8),
      },
    ],
    leave: [
      {
        id: 'used',
        from: dateAtOffset(-14),
        to: dateAtOffset(-12),
        days: 3,
        status: 'Approvata',
      },
    ],
    shifts: [
      {
        id: 'previous',
        start: Date.now() - 24 * 3600000,
        end: Date.now() - 16 * 3600000,
      },
    ],
    candidates: [
      { id: 'sara', name: 'Sara Leka', title: 'Frontend Engineer', stage: 1 },
      { id: 'luca', name: 'Luca Conti', title: 'People Operations', stage: 0 },
    ],
    expenses: [
      {
        id: 'travel',
        title: 'Trasferta Milano',
        amount: 48.5,
        status: 'In attesa',
      },
    ],
  }
}

export function loadDemo(): { data: DemoData; role: Role } {
  try {
    const saved = JSON.parse(
      localStorage.getItem(storageKey) ?? 'null'
    ) as ReturnType<typeof loadDemo> | null
    if (
      saved &&
      Object.prototype.hasOwnProperty.call(roles, saved.role) &&
      saved.data &&
      ['employees', 'leave', 'shifts', 'candidates', 'expenses'].every((key) =>
        Array.isArray(saved.data[key as keyof DemoData])
      )
    )
      return saved
  } catch {
    // The demo can still be used with browser storage disabled.
  }
  return { data: initialData(), role: 'hr' }
}
