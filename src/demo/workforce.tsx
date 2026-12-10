import { useState, type FormEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  dateAtOffset,
  id,
  italianDate,
  remaining,
  type DemoData,
  type Decision,
  type Role,
} from './data'

export type Change = (action: (state: DemoData) => DemoData) => void

export function Status({ value }: { value: Decision }) {
  return (
    <Badge
      variant={
        value === 'Approvata'
          ? 'default'
          : value === 'Respinta'
            ? 'destructive'
            : 'secondary'
      }
    >
      {value}
    </Badge>
  )
}

export function DecisionButtons({
  decide,
}: {
  decide: (status: Decision) => void
}) {
  return (
    <div className='flex justify-end gap-2'>
      <Button size='sm' variant='outline' onClick={() => decide('Respinta')}>
        Respingi
      </Button>
      <Button size='sm' onClick={() => decide('Approvata')}>
        Approva
      </Button>
    </div>
  )
}

export function Employees({
  data,
  change,
  role,
}: {
  data: DemoData
  change: Change
  role: Role
}) {
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [selected, setSelected] = useState('')
  const people =
    role === 'employee'
      ? data.employees.filter((item) => item.id === 'employee')
      : role === 'manager'
        ? data.employees.filter((item) => item.team === 'Engineering')
        : data.employees
  const person = people.find((item) => item.id === selected)
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const name = String(fields.get('name')).trim()
    const title = String(fields.get('title')).trim()
    if (!name || !title) return
    const employee = {
      id: id(),
      name,
      title,
      team: 'Engineering',
      hire: dateAtOffset(0),
    }
    change((state) => ({ ...state, employees: [...state.employees, employee] }))
    setAdding(false)
    setQuery('')
    setSelected(employee.id)
  }
  return (
    <div className='grid gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]'>
      <Card>
        <CardHeader className='flex flex-wrap items-center justify-between gap-3 sm:flex-row'>
          <CardTitle>
            {role === 'employee'
              ? 'Il mio profilo'
              : role === 'manager'
                ? 'Il mio team'
                : 'Elenco dipendenti'}
          </CardTitle>
          {role === 'hr' && (
            <Button onClick={() => setAdding(!adding)}>
              {adding ? 'Chiudi modulo' : 'Aggiungi dipendente'}
            </Button>
          )}
        </CardHeader>
        <CardContent className='space-y-4'>
          {adding && (
            <form
              className='grid items-end gap-3 rounded-lg border p-4 sm:grid-cols-[1fr_1fr_auto]'
              onSubmit={add}
            >
              <div className='space-y-2'>
                <Label htmlFor='demo-name'>Nome e cognome fittizi</Label>
                <Input id='demo-name' name='name' maxLength={70} required />
              </div>
              <div className='space-y-2'>
                <Label htmlFor='demo-title'>Ruolo</Label>
                <Input id='demo-title' name='title' maxLength={60} required />
              </div>
              <Button>Salva</Button>
            </form>
          )}
          {role !== 'employee' && (
            <Input
              aria-label='Cerca dipendenti'
              className='max-w-sm'
              placeholder='Cerca per nome o reparto'
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Ruolo</TableHead>
                <TableHead>Reparto</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {people
                .filter((item) =>
                  `${item.name} ${item.team}`
                    .toLowerCase()
                    .includes(query.trim().toLowerCase())
                )
                .map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <Button
                        variant='link'
                        className='h-auto px-0'
                        onClick={() => setSelected(item.id)}
                      >
                        {item.name}
                      </Button>
                    </TableCell>
                    <TableCell>{item.title}</TableCell>
                    <TableCell>{item.team}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{person?.name ?? 'Dettagli dipendente'}</CardTitle>
        </CardHeader>
        <CardContent className='space-y-3 text-sm'>
          {person ? (
            <dl className='space-y-3'>
              <div>
                <dt className='text-muted-foreground'>Ruolo</dt>
                <dd className='font-medium'>{person.title}</dd>
              </div>
              <div>
                <dt className='text-muted-foreground'>Reparto</dt>
                <dd className='font-medium'>{person.team}</dd>
              </div>
              <div>
                <dt className='text-muted-foreground'>Data di ingresso</dt>
                <dd className='font-medium'>{italianDate(person.hire)}</dd>
              </div>
              <div>
                <dt className='text-muted-foreground'>Contratto di esempio</dt>
                <dd className='font-medium'>Tempo indeterminato</dd>
              </div>
            </dl>
          ) : (
            <p className='text-muted-foreground'>
              Seleziona un nome per consultare la scheda.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export function LeaveDesk({
  data,
  role,
  change,
}: {
  data: DemoData
  role: Role
  change: Change
}) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const from = dateAtOffset(1)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const from = String(fields.get('from'))
    const to = String(fields.get('to'))
    const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1
    const pending = data.leave
      .filter((row) => row.status === 'In attesa')
      .reduce((total, row) => total + row.days, 0)
    setMessage('')
    if (
      !Number.isInteger(days) ||
      days < 1 ||
      days + pending > remaining(data)
    ) {
      setError('Verifica le date e i giorni ancora disponibili.')
      return
    }
    if (
      data.leave.some(
        (row) => row.status !== 'Respinta' && from <= row.to && to >= row.from
      )
    ) {
      setError('Le date si sovrappongono a una richiesta esistente.')
      return
    }
    setError('')
    const record = { id: id(), from, to, days, status: 'In attesa' as const }
    change((state) => ({ ...state, leave: [record, ...state.leave] }))
    setMessage('Richiesta inviata. Passa al profilo Manager per approvarla.')
  }
  return (
    <div className='space-y-4'>
      <Card>
        <CardHeader className='flex flex-wrap items-center justify-between gap-2 sm:flex-row'>
          <CardTitle>Saldo ferie · Marco Bianchi</CardTitle>
          <Badge variant='outline'>{remaining(data)} giorni residui</Badge>
        </CardHeader>
        {role === 'employee' && (
          <CardContent>
            <form className='space-y-3' onSubmit={submit}>
              <div className='flex flex-wrap items-end gap-3'>
                <div className='space-y-1'>
                  <Label htmlFor='demo-leave-from'>Dal</Label>
                  <Input
                    id='demo-leave-from'
                    name='from'
                    type='date'
                    defaultValue={from}
                    min={dateAtOffset(0)}
                    required
                  />
                </div>
                <div className='space-y-1'>
                  <Label htmlFor='demo-leave-to'>Al</Label>
                  <Input
                    id='demo-leave-to'
                    name='to'
                    type='date'
                    defaultValue={dateAtOffset(2)}
                    min={dateAtOffset(0)}
                    required
                  />
                </div>
                <Button>Invia richiesta</Button>
              </div>
              {error && (
                <p role='alert' className='text-sm text-destructive'>
                  {error}
                </p>
              )}
              {message && (
                <p role='status' className='text-sm'>
                  {message}
                </p>
              )}
            </form>
          </CardContent>
        )}
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            {role === 'employee' ? 'Le mie richieste' : 'Richieste del team'}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Periodo</TableHead>
                <TableHead>Giorni</TableHead>
                <TableHead>Stato</TableHead>
                {role === 'manager' && (
                  <TableHead className='text-end'>Decisione</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.leave.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    {italianDate(row.from)} – {italianDate(row.to)}
                  </TableCell>
                  <TableCell>{row.days}</TableCell>
                  <TableCell>
                    <Status value={row.status} />
                  </TableCell>
                  {role === 'manager' && (
                    <TableCell>
                      {row.status === 'In attesa' && (
                        <DecisionButtons
                          decide={(status) =>
                            change((state) => ({
                              ...state,
                              leave: state.leave.map((item) =>
                                item.id === row.id ? { ...item, status } : item
                              ),
                            }))
                          }
                        />
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
