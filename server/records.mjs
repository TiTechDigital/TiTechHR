import { z } from 'zod'
import { BY_KIND, ROLE_GROUPS, initialStatus } from '../shared/resources.mjs'
import { HttpError, validate } from './http.mjs'

const { ADM, HRM } = ROLE_GROUPS
const isAdmin = (role) => ADM.includes(role)

/** Employee row linked to the signed-in user (cached per request). */
export async function me(db, session) {
  if (session._me !== undefined) return session._me
  const { rows } = await db.query(
    'SELECT id, manager_id FROM hr.employees WHERE user_id = $1',
    [session.user_id]
  )
  session._me = rows[0] ?? null
  return session._me
}

export function resourceFor(kind) {
  const resource = BY_KIND[kind]
  if (!resource) throw new HttpError(404, 'Unknown resource')
  return resource
}

export async function audit(db, session, action, resourceId, detail = null) {
  await db.query(
    `INSERT INTO hr.audit_events (tenant_id, company_id, actor_id, action, resource_id, detail)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      session.tenant_id,
      session.company_id,
      session.user_id,
      action,
      resourceId,
      detail,
    ]
  )
}

/** Can this role read every record of the kind? */
const readsAll = (resource, role) => !!resource.access.all?.includes(role)

/** SQL predicate (alias r) limiting rows the user may read; values appended. */
export async function readScope(db, session, resource, values) {
  const access = resource.access
  if (readsAll(resource, session.role)) return 'TRUE'
  const employee = await me(db, session)
  const parts = []
  if (access.public) parts.push('TRUE')
  if (access.own && employee) {
    values.push(employee.id)
    parts.push(`r.owner_employee_id = $${values.length}`)
  }
  if (access.team && session.role === 'department_manager' && employee) {
    values.push(employee.id)
    parts.push(
      `r.owner_employee_id IN (SELECT id FROM hr.employees WHERE manager_id = $${values.length})`
    )
  }
  if (access.readStatus?.everyone) {
    values.push(access.readStatus.everyone)
    parts.push(`r.status = ANY($${values.length})`)
  }
  if (access.companyVisibleField) {
    parts.push(`r.data->>'${access.companyVisibleField}' = 'company'`)
  }
  if (access.authorOnly) {
    values.push(session.user_id)
    parts.push(`r.created_by = $${values.length}`)
  }
  return parts.length ? `(${parts.join(' OR ')})` : 'FALSE'
}

const roleList = (value) => (Array.isArray(value) ? value : [])

function approveRoles(resource) {
  return resource.access.approve ?? HRM
}

async function isTeamManager(db, session, ownerId) {
  if (session.role !== 'department_manager' || !ownerId) return false
  const employee = await me(db, session)
  if (!employee) return false
  const { rowCount } = await db.query(
    'SELECT 1 FROM hr.employees WHERE id = $1 AND manager_id = $2',
    [ownerId, employee.id]
  )
  return rowCount > 0
}

async function chainFor(db, kind) {
  const { rows } = await db.query(
    `SELECT data->>'steps' AS steps FROM hr.records
     WHERE kind = 'approval_chain' AND data->>'resource' = $1 ORDER BY created_at DESC LIMIT 1`,
    [kind]
  )
  return (
    rows[0]?.steps
      ?.split(',')
      .map((step) => step.trim())
      .filter(Boolean) ?? []
  )
}

/** Which transition actions may the user run right now on this record? */
export async function allowedActions(db, session, resource, record) {
  const employee = await me(db, session)
  const isOwner = !!employee && record.owner_employee_id === employee.id
  const out = []
  for (const action of resource.actions) {
    if (!action.from.includes(record.status)) continue
    let allowed = false
    if (action.roles === 'owner') allowed = isOwner || isAdmin(session.role)
    else if (action.roles === 'approver') {
      allowed =
        !isOwner &&
        (approveRoles(resource).includes(session.role) ||
          (resource.access.team &&
            (await isTeamManager(db, session, record.owner_employee_id))))
    } else allowed = roleList(action.roles).includes(session.role)
    if (
      allowed &&
      action.roles === 'approver' &&
      ['approved', 'completed'].includes(action.to)
    ) {
      const steps = await chainFor(db, resource.kind)
      if (steps.length) {
        const done = (record.history ?? []).filter((h) => h.step).length
        const needed = steps[Math.min(done, steps.length - 1)]
        allowed =
          isAdmin(session.role) ||
          session.role === needed ||
          (needed === 'department_manager' &&
            (await isTeamManager(db, session, record.owner_employee_id)))
      }
    }
    if (allowed)
      out.push({ to: action.to, label: action.label, note: !!action.note })
  }
  return out
}

async function canWrite(db, session, resource, record) {
  const access = resource.access
  if (roleList(access.write).includes(session.role)) return true
  const employee = await me(db, session)
  if (!employee) return false
  if (
    access.teamWrite &&
    (await isTeamManager(db, session, record.owner_employee_id))
  )
    return true
  const editableStatus = [
    null,
    initialStatus(resource),
    'draft',
    'open',
  ].includes(record.status)
  return (
    !!access.selfWrite &&
    record.owner_employee_id === employee.id &&
    editableStatus
  )
}

function visibleData(db, session, resource, record, employee) {
  const sees =
    readsAll(resource, session.role) ||
    (!!employee &&
      record.owner_employee_id === employee.id &&
      !!resource.access.own)
  if (sees) return record.data
  const data = { ...record.data }
  for (const f of resource.fields) if (f.sensitive) delete data[f.key]
  return data
}

function shape(session, resource, row, employee, can) {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    owner_employee_id: row.owner_employee_id,
    owner_name: row.owner_name ?? null,
    data: visibleData(null, session, resource, row, employee),
    history: row.history,
    revision: row.revision,
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...can,
  }
}

const SELECT = `r.id, r.kind, r.status, r.owner_employee_id, r.data, r.history, r.revision,
  r.created_by, r.created_at, r.updated_at,
  concat_ws(' ', e.first_name, e.last_name) AS owner_name
  FROM hr.records r LEFT JOIN hr.employees e ON e.id = r.owner_employee_id`

async function decorate(db, session, resource, rows) {
  const employee = await me(db, session)
  const out = []
  for (const row of rows) {
    const actions = await allowedActions(db, session, resource, row)
    const can_edit = await canWrite(db, session, resource, row)
    out.push(shape(session, resource, row, employee, { actions, can_edit }))
  }
  return out
}

export async function listRecords(db, session, kind, parameters) {
  const resource = resourceFor(kind)
  const input = validate(
    z.object({
      page: z.coerce.number().int().min(1).max(100_000).default(1),
      page_size: z.coerce.number().int().min(1).max(500).default(25),
      q: z.string().trim().max(120).default(''),
      status: z.string().max(40).optional(),
      owner: z.uuid().optional(),
      sort: z.string().max(40).default('created_at'),
      dir: z.enum(['asc', 'desc']).default('desc'),
    }),
    Object.fromEntries([...parameters].filter(([k]) => !k.startsWith('f_')))
  )
  const values = []
  const scope = await readScope(db, session, resource, values)
  const where = [scope, 'r.kind = $' + values.push(kind)]
  if (input.q)
    where.push(
      `strpos(lower(r.data::text), lower($${values.push(input.q)})) > 0`
    )
  if (input.status) where.push(`r.status = $${values.push(input.status)}`)
  if (input.owner)
    where.push(`r.owner_employee_id = $${values.push(input.owner)}`)
  for (const [key, value] of parameters) {
    if (!key.startsWith('f_')) continue
    const fieldKey = key.slice(2)
    if (!resource.fields.some((f) => f.key === fieldKey))
      throw new HttpError(400, 'Unknown filter')
    where.push(`r.data->>'${fieldKey}' = $${values.push(value)}`)
  }
  const sortField = resource.fields.find((f) => f.key === input.sort)
  const order =
    input.sort === 'status'
      ? 'r.status'
      : sortField
        ? `(r.data->>'${sortField.key}')${sortField.type === 'number' || sortField.type === 'money' ? '::numeric' : ''}`
        : 'r.created_at'
  const clause = where.join(' AND ')
  const {
    rows: [{ total }],
  } = await db.query(
    `SELECT count(*)::int AS total FROM hr.records r WHERE ${clause}`,
    values
  )
  const offset = values.push((input.page - 1) * input.page_size)
  const { rows } = await db.query(
    `SELECT ${SELECT} WHERE ${clause}
     ORDER BY ${order} ${input.dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, r.id
     LIMIT ${input.page_size} OFFSET $${offset}`.replace(
      'FROM hr.records r LEFT JOIN hr.employees e ON e.id = r.owner_employee_id WHERE',
      'FROM hr.records r LEFT JOIN hr.employees e ON e.id = r.owner_employee_id WHERE'
    ),
    values
  )
  if (resource.sensitive && rows.length)
    await audit(
      db,
      session,
      `${kind}.listed`,
      session.user_id,
      `${rows.length} rows`
    )
  return {
    items: await decorate(db, session, resource, rows),
    total,
    page_size: input.page_size,
    resource: kind,
  }
}

export async function getRecord(db, session, kind, id) {
  const resource = resourceFor(kind)
  const values = []
  const scope = await readScope(db, session, resource, values)
  const { rows } = await db.query(
    `SELECT ${SELECT} WHERE ${scope} AND r.kind = $${values.push(kind)} AND r.id = $${values.push(id)}`,
    values
  )
  if (!rows[0]) throw new HttpError(404, 'Record not found')
  if (resource.sensitive) await audit(db, session, `${kind}.viewed`, id)
  return {
    resource,
    row: rows[0],
    item: (await decorate(db, session, resource, rows))[0],
  }
}

function schemaFor(resource) {
  const shape = {}
  for (const f of resource.fields) {
    let s
    switch (f.type) {
      case 'text':
        s = z.string().trim().max(500)
        break
      case 'textarea':
        s = z.string().trim().max(8000)
        break
      case 'number':
      case 'money':
        s = z.coerce.number().finite().min(-1e12).max(1e12)
        break
      case 'date':
        s = z.iso.date()
        break
      case 'datetime':
        s = z.iso.datetime({ offset: true })
        break
      case 'select':
        s = z.enum(f.options.filter(Boolean))
        break
      case 'bool':
        s = z.boolean()
        break
      case 'email':
        s = z.string().trim().toLowerCase().pipe(z.email().max(254))
        break
      case 'employee':
      case 'file':
        s = z.uuid()
        break
      default:
        s = f.type.startsWith('ref:') ? z.uuid() : z.string().max(500)
    }
    shape[f.key] = f.required ? s : s.nullish()
  }
  return z.strictObject(shape)
}

function clean(data) {
  return Object.fromEntries(
    Object.entries(data).filter(
      ([, v]) => v !== null && v !== undefined && v !== ''
    )
  )
}

async function checkReferences(db, resource, data) {
  for (const f of resource.fields) {
    const value = data[f.key]
    if (!value) continue
    if (f.type === 'employee') {
      const { rowCount } = await db.query(
        'SELECT 1 FROM hr.employees WHERE id = $1',
        [value]
      )
      if (!rowCount)
        throw new HttpError(
          400,
          `${f.label}: choose an employee in this company`
        )
    } else if (f.type.startsWith('ref:')) {
      const { rowCount } = await db.query(
        'SELECT 1 FROM hr.records WHERE id = $1 AND kind = $2',
        [value, f.type.slice(4)]
      )
      if (!rowCount)
        throw new HttpError(400, `${f.label}: choose an existing record`)
    } else if (f.type === 'file') {
      const { rowCount } = await db.query(
        'SELECT 1 FROM hr.files WHERE id = $1',
        [value]
      )
      if (!rowCount)
        throw new HttpError(400, `${f.label}: upload the file again`)
    }
  }
}

const weekdays = (from, to, holidays) => {
  let n = 0
  for (
    let d = new Date(`${from}T00:00:00Z`);
    d <= new Date(`${to}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    const day = d.getUTCDay()
    if (day !== 0 && day !== 6 && !holidays.has(d.toISOString().slice(0, 10)))
      n += 1
  }
  return n
}

/** Server-side derived values so clients cannot spoof them. */
async function derive(db, resource, data) {
  if (resource.kind === 'leave_request') {
    if (data.to_date < data.from_date)
      throw new HttpError(400, 'to_date: must be on or after the start date')
    const { rows } = await db.query(
      `SELECT data->>'date' AS d FROM hr.records WHERE kind = 'holiday' AND data->>'date' BETWEEN $1 AND $2`,
      [data.from_date, data.to_date]
    )
    const days = weekdays(
      data.from_date,
      data.to_date,
      new Set(rows.map((r) => r.d))
    )
    data.days = data.half_day && days >= 1 ? days - 0.5 : days
    if (days === 0)
      throw new HttpError(400, 'The selected dates contain no working days')
  }
  if (resource.kind === 'mileage_claim')
    data.amount = Math.round(data.distance_km * data.rate * 100) / 100
  if (resource.kind === 'timesheet') {
    data.total = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].reduce(
      (s, k) => s + Number(data[k] ?? 0),
      0
    )
  }
  if (
    resource.kind === 'attendance_entry' &&
    data.clock_out &&
    data.clock_out <= data.clock_in
  ) {
    throw new HttpError(400, 'clock_out: must be after clock in')
  }
  if (resource.kind === 'payroll_period' && data.ends_on < data.starts_on) {
    throw new HttpError(400, 'ends_on: must be on or after the start date')
  }
}

export async function leaveBalance(db, employeeId, year) {
  const { rows } = await db.query(
    `WITH types AS (SELECT id, data->>'name' AS name FROM hr.records WHERE kind = 'leave_type'),
     alloc AS (SELECT data->>'leave_type' AS t, sum((data->>'days')::numeric) AS days FROM hr.records
       WHERE kind = 'leave_allocation' AND owner_employee_id = $1 AND (data->>'year')::int = $2 GROUP BY 1),
     used AS (SELECT data->>'leave_type' AS t, status, sum((data->>'days')::numeric) AS days FROM hr.records
       WHERE kind = 'leave_request' AND owner_employee_id = $1 AND status IN ('approved','submitted')
         AND left(data->>'from_date', 4)::int = $2 GROUP BY 1, 2)
     SELECT types.id, types.name, coalesce(alloc.days, 0)::float AS allocated,
       coalesce((SELECT days FROM used WHERE used.t = types.id::text AND status = 'approved'), 0)::float AS taken,
       coalesce((SELECT days FROM used WHERE used.t = types.id::text AND status = 'submitted'), 0)::float AS pending
     FROM types LEFT JOIN alloc ON alloc.t = types.id::text ORDER BY types.name`,
    [employeeId, year]
  )
  return rows.map((r) => ({
    ...r,
    available: r.allocated - r.taken - r.pending,
  }))
}

async function notify(
  db,
  session,
  userIds,
  title,
  body,
  link,
  category = 'approval'
) {
  for (const userId of new Set(userIds.filter(Boolean))) {
    await db.query(
      `INSERT INTO hr.notifications (tenant_id, company_id, user_id, title, body, link, category)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        session.tenant_id,
        session.company_id,
        userId,
        title,
        body,
        link,
        category,
      ]
    )
    await db.query(
      `INSERT INTO hr.email_outbox (tenant_id, company_id, user_id, subject, body) VALUES ($1,$2,$3,$4,$5)`,
      [session.tenant_id, session.company_id, userId, title, body]
    )
  }
}

async function approverUsers(db, session, ownerId) {
  const { rows } = await db.query(
    `SELECT m.user_id FROM hr.employees e
     JOIN hr.employees mgr ON mgr.id = e.manager_id
     JOIN hr.memberships m ON m.user_id = mgr.user_id AND m.company_id = e.company_id
     WHERE e.id = $1`,
    [ownerId]
  )
  if (rows.length) return rows.map((r) => r.user_id)
  const hr = await db.query(
    `SELECT user_id FROM hr.memberships WHERE role = ANY($1) AND user_id <> $2`,
    [['hr_manager', 'company_administrator'], session.user_id]
  )
  return hr.rows.map((r) => r.user_id)
}

async function ownerUser(db, ownerId) {
  if (!ownerId) return []
  const { rows } = await db.query(
    'SELECT user_id FROM hr.employees WHERE id = $1 AND user_id IS NOT NULL',
    [ownerId]
  )
  return rows.map((r) => r.user_id)
}

function ownerOf(resource, data) {
  const key =
    resource.access.ownerField ??
    (resource.fields.some((f) => f.key === 'employee') ? 'employee' : null)
  return key ? (data[key] ?? null) : null
}

export async function saveRecord(db, session, kind, body, id) {
  const resource = resourceFor(kind)
  if (resource.readonlyApi)
    throw new HttpError(405, 'This record is generated by the system')
  const employee = await me(db, session)
  let existing = null
  if (id) {
    const found = await getRecord(db, session, kind, id)
    existing = found.row
    if (!found.item.can_edit)
      throw new HttpError(
        403,
        'You do not have permission to change this record'
      )
    if (
      ['approved', 'completed', 'paid', 'closed', 'reimbursed'].includes(
        existing.status
      ) &&
      !isAdmin(session.role) &&
      resource.statuses.length
    ) {
      throw new HttpError(
        409,
        'This record is final and can no longer be edited'
      )
    }
  }
  const { revision, ...rest } = body ?? {}
  const ownerKey =
    resource.access.ownerField ??
    (resource.fields.some((f) => f.key === 'employee') ? 'employee' : null)
  if (
    !existing &&
    employee &&
    ownerKey &&
    !roleList(resource.access.write).includes(session.role) &&
    resource.access.selfWrite
  ) {
    rest[ownerKey] = employee.id
  }
  const input = clean(
    validate(schemaFor(resource), {
      ...(existing ? existing.data : {}),
      ...clean(rest),
    })
  )
  // Employees editing their own personal details may only change permitted fields.
  if (
    existing &&
    resource.selfEdit &&
    !roleList(resource.access.write).includes(session.role)
  ) {
    for (const f of resource.fields) {
      if (!resource.selfEdit.includes(f.key))
        input[f.key] = existing.data[f.key]
    }
  }
  let owner = existing?.owner_employee_id ?? ownerOf(resource, input)
  const writer = roleList(resource.access.write).includes(session.role)
  if (!existing && !writer) {
    if (
      resource.access.teamWrite &&
      (await isTeamManager(db, session, owner))
    ) {
      /* manager acting for team member */
    } else if (resource.access.selfWrite && employee) {
      owner = employee.id
      const key =
        resource.access.ownerField ??
        (resource.fields.some((f) => f.key === 'employee') ? 'employee' : null)
      if (key) input[key] = employee.id
    } else
      throw new HttpError(
        403,
        'You do not have permission to create this record'
      )
  }
  if (!existing && resource.kind === 'employee_detail' && !owner)
    throw new HttpError(400, 'Choose an employee')
  await checkReferences(db, resource, input)
  await derive(db, resource, input)
  if (resource.kind === 'leave_request') {
    const { rows } = await db.query(
      `SELECT 1 FROM hr.records WHERE kind = 'leave_request' AND owner_employee_id = $1 AND status IN ('submitted','approved')
       AND id <> coalesce($4::uuid, '00000000-0000-0000-0000-000000000000')
       AND data->>'from_date' <= $3 AND data->>'to_date' >= $2`,
      [owner, input.from_date, input.to_date, id ?? null]
    )
    if (rows.length)
      throw new HttpError(409, 'These dates overlap another leave request')
  }
  if (id) {
    const { rows, rowCount } = await db.query(
      `UPDATE hr.records SET data = $1, owner_employee_id = $2, revision = revision + 1, updated_at = now()
       WHERE id = $3 AND revision = $4 RETURNING id`,
      [input, owner, id, revision ?? existing.revision]
    )
    if (!rowCount)
      throw new HttpError(409, 'Record changed. Reload before editing again.')
    await audit(db, session, `${kind}.updated`, id)
    return { id: rows[0].id }
  }
  const status =
    kind === 'attendance_entry' && input.clock_out
      ? 'pending'
      : initialStatus(resource)
  const { rows } = await db.query(
    `INSERT INTO hr.records (tenant_id, company_id, kind, owner_employee_id, status, data, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [
      session.tenant_id,
      session.company_id,
      kind,
      owner,
      status,
      input,
      session.user_id,
    ]
  )
  if (kind === 'asset_assignment') {
    const claimed = await db.query(
      "UPDATE hr.records SET status = 'assigned', revision = revision + 1 WHERE id = $1 AND kind = 'asset' AND status = 'available' RETURNING id",
      [input.asset]
    )
    if (!claimed.rowCount)
      throw new HttpError(409, 'This asset is not available for assignment')
  }
  await audit(db, session, `${kind}.created`, rows[0].id)
  return { id: rows[0].id }
}

export async function deleteRecord(db, session, kind, id) {
  const { item, resource } = await getRecord(db, session, kind, id)
  const draft = [null, 'draft', 'open', initialStatus(resource)].includes(
    item.status
  )
  if (!item.can_edit || (!draft && !isAdmin(session.role))) {
    throw new HttpError(403, 'This record cannot be deleted')
  }
  if (resource.readonlyApi)
    throw new HttpError(405, 'This record is generated by the system')
  await db.query('DELETE FROM hr.records WHERE id = $1', [id])
  await audit(db, session, `${kind}.deleted`, id)
  return { deleted: true }
}

export async function transition(db, session, kind, id, body) {
  const { to, note } = validate(
    z.strictObject({
      to: z.string().max(40),
      note: z.string().trim().max(1000).optional(),
      acknowledge: z.boolean().optional(),
    }),
    body
  )
  const { resource, row, item } = await getRecord(db, session, kind, id)
  const action = item.actions.find((a) => a.to === to)
  if (!action)
    throw new HttpError(
      403,
      'This action is not available for you on this record'
    )
  if (action.note && !note)
    throw new HttpError(400, 'Add a note explaining this decision')
  const def = resource.actions.find(
    (a) => a.to === to && a.from.includes(row.status)
  )
  if (
    def.roles === 'approver' &&
    ['approved', 'completed'].includes(to) &&
    row.status === 'submitted'
  ) {
    const steps = await chainFor(db, kind)
    const done = (row.history ?? []).filter((h) => h.step).length
    if (steps.length && done + 1 < steps.length) {
      const entry = {
        at: new Date().toISOString(),
        by: session.email,
        role: session.role,
        to: row.status,
        note: note ?? null,
        step: done + 1,
        label: `Step ${done + 1} of ${steps.length} approved`,
      }
      await db.query(
        'UPDATE hr.records SET history = history || $1::jsonb, revision = revision + 1, updated_at = now() WHERE id = $2',
        [JSON.stringify([entry]), id]
      )
      await audit(db, session, `${kind}.approval_step`, id)
      return { id, status: row.status, step: done + 1, of: steps.length }
    }
  }
  if (kind === 'leave_request' && to === 'submitted') {
    const year = Number(row.data.from_date.slice(0, 4))
    const balances = await leaveBalance(db, row.owner_employee_id, year)
    const type = await db.query(
      "SELECT data->>'paid' AS paid, data->>'category' AS category, data->>'annual_days' AS annual FROM hr.records WHERE id = $1",
      [row.data.leave_type]
    )
    const track =
      type.rows[0] &&
      type.rows[0].category !== 'unpaid' &&
      Number(type.rows[0].annual ?? 0) > 0
    const balance = balances.find((b) => b.id === row.data.leave_type)
    if (track && (!balance || balance.available < row.data.days))
      throw new HttpError(409, 'Insufficient leave balance for this request')
  }
  if (kind === 'payroll_period' && to === 'approved') {
    const { approvePeriod } = await import('./payroll.mjs')
    await approvePeriod(db, session, row, body?.acknowledge === true)
  }
  if (kind === 'resignation' && to === 'approved' && row.owner_employee_id) {
    await db.query(
      "UPDATE hr.employees SET status = 'notice_period', revision = revision + 1 WHERE id = $1",
      [row.owner_employee_id]
    )
  }
  if (kind === 'termination' && to === 'approved' && row.owner_employee_id) {
    await db.query(
      "UPDATE hr.employees SET status = 'terminated', revision = revision + 1 WHERE id = $1",
      [row.owner_employee_id]
    )
  }
  if (kind === 'asset_assignment' && ['assigned', 'returned'].includes(to)) {
    await db.query(
      "UPDATE hr.records SET status = $1 WHERE id = $2 AND kind = 'asset'",
      [to === 'returned' ? 'available' : 'assigned', row.data.asset]
    )
  }
  const entry = {
    at: new Date().toISOString(),
    by: session.email,
    role: session.role,
    to,
    note: note ?? null,
  }
  const patch =
    to === 'returned'
      ? { returned_on: new Date().toISOString().slice(0, 10) }
      : {}
  await db.query(
    `UPDATE hr.records SET status = $1, data = data || $2::jsonb, history = history || $3::jsonb, revision = revision + 1, updated_at = now() WHERE id = $4`,
    [to, patch, JSON.stringify([entry]), id]
  )
  await audit(db, session, `${kind}.${to}`, id, note ?? null)
  const label = `${resource.label}: ${to.replace('_', ' ')}`
  const link = `/m/${kind}`
  if (to === 'submitted')
    await notify(
      db,
      session,
      await approverUsers(db, session, row.owner_employee_id),
      `${label} — approval needed`,
      `${row.owner_name ?? 'An employee'} submitted a request.`,
      link
    )
  else if (
    ['approved', 'rejected', 'completed', 'reimbursed', 'paid'].includes(to)
  )
    await notify(
      db,
      session,
      await ownerUser(db, row.owner_employee_id),
      label,
      note ?? '',
      link
    )
  return { id, status: to }
}

export async function recordHistoryForOwner(db, session, kind, employeeId) {
  const resource = resourceFor(kind)
  const values = [employeeId]
  const scope = await readScope(db, session, resource, values)
  const { rows } = await db.query(
    `SELECT ${SELECT} WHERE ${scope} AND r.kind = $${values.push(kind)} AND r.owner_employee_id = $1 ORDER BY r.created_at DESC LIMIT 200`,
    values
  )
  return decorate(db, session, resource, rows)
}
