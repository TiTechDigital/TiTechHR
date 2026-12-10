import { useEffect, useState, type FormEvent } from 'react'
import { Building2, RotateCcw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  dateAtOffset,
  euro,
  id,
  initialData,
  italianDate,
  loadDemo,
  remaining,
  roles,
  stages,
  storageKey,
  type Role,
} from './data'
import {
  DecisionButtons,
  Employees,
  LeaveDesk,
  Status,
  type Change,
} from './workforce'

const sections = [
  'Panoramica',
  'Persone',
  'Ferie',
  'Presenze',
  'Spese',
  'Recruiting',
  'Payroll',
] as const
const time = (value: number) =>
  new Intl.DateTimeFormat('it-IT', { timeStyle: 'short' }).format(value)

export function Demo() {
  const [{ data, role }, setDemo] = useState(loadDemo)
  const [active, setActive] = useState<(typeof sections)[number]>('Panoramica')
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ data, role }))
    } catch {
      // The current session remains usable if browser storage is disabled.
    }
  }, [data, role])
  const change: Change = (action) =>
    setDemo((state) => ({ ...state, data: action(state.data) }))
  const props = { data, role, change }
  const visible = sections.filter(
    (section) =>
      role === 'hr' || (section !== 'Recruiting' && section !== 'Payroll')
  )
  const selected = visible.includes(active) ? active : 'Panoramica'
  const running = data.shifts.find((shift) => shift.end === null)

  function clock() {
    const now = Date.now()
    const entryId = id()
    change((state) => ({
      ...state,
      shifts: running
        ? state.shifts.map((shift) =>
            shift.id === running.id ? { ...shift, end: now } : shift
          )
        : [{ id: entryId, start: now, end: null }, ...state.shifts],
    }))
  }

  function submitExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const title = String(values.get('title')).trim()
    const amount = Number(values.get('amount'))
    if (!title || !Number.isFinite(amount) || amount <= 0) return
    const expense = { id: id(), title, amount, status: 'In attesa' as const }
    change((state) => ({ ...state, expenses: [expense, ...state.expenses] }))
    event.currentTarget.reset()
  }

  function advance(candidate: (typeof data.candidates)[number]) {
    const next = candidate.stage + 1
    const employee = {
      id: id(),
      name: candidate.name,
      title: candidate.title,
      team: 'Engineering',
      hire: dateAtOffset(0),
    }
    change((state) => ({
      ...state,
      candidates: state.candidates.map((item) =>
        item.id === candidate.id ? { ...item, stage: next } : item
      ),
      employees:
        next === stages.length - 1
          ? [...state.employees, employee]
          : state.employees,
    }))
  }

  return (
    <div className='min-h-svh bg-muted/35'>
      <header className='border-b bg-background'>
        <div className='mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-7'>
          <div className='flex items-center gap-3'>
            <div className='grid size-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground'>
              <Building2 className='size-5' aria-hidden />
            </div>
            <div>
              <p className='font-semibold'>TiTech HRMS</p>
              <p className='text-xs text-muted-foreground'>TiTech Digital</p>
            </div>
            <Badge variant='secondary'>Demo</Badge>
          </div>
          <div className='flex flex-wrap items-end gap-3'>
            <div className='space-y-1'>
              <Label htmlFor='demo-role'>Profilo demo</Label>
              <select
                id='demo-role'
                className='h-9 max-w-full rounded-md border bg-background px-2 text-sm'
                value={role}
                onChange={(event) => {
                  const next = event.target.value as Role
                  setDemo((previous) => ({ ...previous, role: next }))
                }}
              >
                {(Object.keys(roles) as Role[]).map((key) => (
                  <option key={key} value={key}>
                    {roles[key].title} · {roles[key].name}
                  </option>
                ))}
              </select>
            </div>
            <Button
              variant='outline'
              onClick={() => {
                if (
                  window.confirm(
                    'Ripristinare i dati iniziali della demo su questo browser?'
                  )
                ) {
                  setDemo({ data: initialData(), role: 'hr' })
                  setActive('Panoramica')
                }
              }}
            >
              <RotateCcw aria-hidden /> Ripristina demo
            </Button>
          </div>
        </div>
      </header>
      <div className='mx-auto grid max-w-7xl gap-5 px-4 py-5 sm:px-7 lg:grid-cols-[12rem_minmax(0,1fr)]'>
        <nav
          aria-label='Navigazione demo'
          className='flex flex-wrap content-start gap-1 lg:flex-col'
        >
          {visible.map((name) => (
            <Button
              key={name}
              type='button'
              variant={selected === name ? 'secondary' : 'ghost'}
              aria-current={selected === name ? 'page' : undefined}
              className='justify-start'
              onClick={() => setActive(name)}
            >
              {name}
            </Button>
          ))}
        </nav>
        <main className='min-w-0 space-y-5'>
          <div>
            <h1 className='text-3xl font-semibold tracking-tight'>
              {selected}
            </h1>
            <p className='mt-1 text-sm text-muted-foreground'>
              I dati sono fittizi e le modifiche rimangono in questo browser.
            </p>
          </div>
          <div key={role + selected}>
            {selected === 'Panoramica' && (
              <div className='space-y-4'>
                <div className='grid gap-4 sm:grid-cols-3'>
                  {[
                    { label: 'Dipendenti demo', value: data.employees.length },
                    {
                      label: 'Ferie di Marco · giorni residui',
                      value: remaining(data),
                    },
                    {
                      label: 'Richieste in attesa',
                      value:
                        data.leave.filter((row) => row.status === 'In attesa')
                          .length +
                        data.expenses.filter(
                          (row) => row.status === 'In attesa'
                        ).length,
                    },
                  ].map(({ label, value }) => (
                    <Card key={label}>
                      <CardHeader>
                        <CardTitle className='text-sm'>{label}</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <p className='text-3xl font-semibold tabular-nums'>
                          {value}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <Card>
                  <CardHeader>
                    <CardTitle>
                      Mostra il percorso di una richiesta ferie
                    </CardTitle>
                  </CardHeader>
                  <CardContent className='space-y-3'>
                    <ol className='list-decimal space-y-1 ps-5 text-sm text-muted-foreground'>
                      <li>
                        Passa al profilo Dipendente e invia una richiesta.
                      </li>
                      <li>Cambia profilo in Manager e approvala.</li>
                      <li>
                        Torna al profilo Dipendente per mostrare il saldo
                        aggiornato.
                      </li>
                    </ol>
                    <Button onClick={() => setActive('Ferie')}>
                      Apri Ferie
                    </Button>
                  </CardContent>
                </Card>
              </div>
            )}
            {selected === 'Persone' && <Employees {...props} />}
            {selected === 'Ferie' && <LeaveDesk {...props} />}
            {selected === 'Presenze' && (
              <Card>
                <CardHeader>
                  <CardTitle>Presenze · Marco Bianchi</CardTitle>
                </CardHeader>
                <CardContent className='space-y-4'>
                  {role === 'employee' && (
                    <Button onClick={clock}>
                      {running ? 'Timbra uscita' : 'Timbra entrata'}
                    </Button>
                  )}
                  <ul className='divide-y rounded-lg border'>
                    {data.shifts.map((shift) => (
                      <li
                        key={shift.id}
                        className='flex flex-wrap justify-between gap-2 p-3 text-sm'
                      >
                        <span>{italianDate(shift.start)}</span>
                        <span>
                          {time(shift.start)} →{' '}
                          {shift.end === null ? 'In corso' : time(shift.end)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
            {selected === 'Spese' && (
              <Card>
                <CardHeader>
                  <CardTitle>Note spese · Marco Bianchi</CardTitle>
                </CardHeader>
                <CardContent className='space-y-4'>
                  {role === 'employee' && (
                    <form
                      className='flex flex-wrap items-end gap-3'
                      onSubmit={submitExpense}
                    >
                      <div className='space-y-1'>
                        <Label htmlFor='expense-title'>
                          Descrizione fittizia
                        </Label>
                        <Input
                          id='expense-title'
                          name='title'
                          required
                          maxLength={70}
                        />
                      </div>
                      <div className='space-y-1'>
                        <Label htmlFor='expense-amount'>Importo in euro</Label>
                        <Input
                          id='expense-amount'
                          name='amount'
                          type='number'
                          min='0.01'
                          max='10000'
                          step='0.01'
                          required
                        />
                      </div>
                      <Button>Invia nota spese</Button>
                    </form>
                  )}
                  <ul className='divide-y rounded-lg border'>
                    {data.expenses.map((item) => (
                      <li
                        key={item.id}
                        className='flex flex-wrap items-center justify-between gap-3 p-3 text-sm'
                      >
                        <span className='font-medium'>
                          {item.title} · {euro(item.amount)}
                        </span>
                        <Status value={item.status} />
                        {role === 'manager' && item.status === 'In attesa' && (
                          <DecisionButtons
                            decide={(status) =>
                              change((state) => ({
                                ...state,
                                expenses: state.expenses.map((expense) =>
                                  expense.id === item.id
                                    ? { ...expense, status }
                                    : expense
                                ),
                              }))
                            }
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
            {selected === 'Recruiting' && (
              <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
                {stages.map((stage, index) => (
                  <Card key={stage}>
                    <CardHeader>
                      <CardTitle>{stage}</CardTitle>
                    </CardHeader>
                    <CardContent className='space-y-3'>
                      {data.candidates
                        .filter((candidate) => candidate.stage === index)
                        .map((candidate) => (
                          <div
                            key={candidate.id}
                            className='space-y-2 rounded-lg border p-3'
                          >
                            <p className='font-medium'>{candidate.name}</p>
                            <p className='text-sm text-muted-foreground'>
                              {candidate.title}
                            </p>
                            {index < stages.length - 1 && (
                              <Button
                                variant='outline'
                                size='sm'
                                onClick={() => advance(candidate)}
                              >
                                {index === stages.length - 2
                                  ? 'Assumi'
                                  : `Sposta a ${stages[index + 1]}`}
                              </Button>
                            )}
                          </div>
                        ))}
                      {!data.candidates.some(
                        (candidate) => candidate.stage === index
                      ) && (
                        <p className='text-sm text-muted-foreground'>
                          Nessuna candidatura in questa fase.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
            {selected === 'Payroll' && (
              <Card>
                <CardHeader>
                  <CardTitle>Compenso di esempio · Marco Bianchi</CardTitle>
                </CardHeader>
                <CardContent className='space-y-4'>
                  <Badge variant='outline'>Simulazione pre-fiscale</Badge>
                  <dl className='grid gap-4 sm:grid-cols-3'>
                    {[
                      { label: 'Retribuzione base', amount: 2900 },
                      { label: 'Indennità', amount: 100 },
                      { label: 'Totale lordo di esempio', amount: 3000 },
                    ].map(({ label, amount }) => (
                      <div key={label} className='rounded-lg border p-4'>
                        <dt className='text-sm text-muted-foreground'>
                          {label}
                        </dt>
                        <dd className='mt-1 text-xl font-semibold'>
                          {euro(amount)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className='text-sm text-muted-foreground'>
                    Importi fittizi. Imposte, contributi e netto richiedono un
                    motore normativo.
                  </p>
                </CardContent>
              </Card>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
