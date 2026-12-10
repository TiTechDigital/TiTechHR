import { z } from 'zod'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { RESOURCES, ROLE_GROUPS } from '../shared/resources.mjs'
import { actions, clockState } from './actions.mjs'
import { auditLog, changeRole, createMember, members } from './admin.mjs'
import { currentSession, sessionInfo, signIn, signOut } from './auth.mjs'
import { database, transaction } from './db.mjs'
import { download, upload } from './files.mjs'
import { HttpError, json, readJson, validate } from './http.mjs'
import {
  deleteRecord,
  getRecord,
  listRecords,
  me,
  saveRecord,
  transition,
} from './records.mjs'
import {
  balances,
  insights,
  lookupEmployees,
  markRead,
  notifications,
  report,
} from './reports.mjs'
import {
  access,
  createContract,
  createDepartment,
  dashboard,
  departments,
  employeeContracts,
  employeeProfile,
  employees,
  saveEmployee,
} from './workforce.mjs'

function capabilities(session, employee) {
  const dm = session.role === 'department_manager'
  const caps = {}
  for (const r of RESOURCES) {
    const a = r.access
    const read = !!(
      a.all?.includes(session.role) ||
      a.public ||
      (a.own && employee) ||
      (a.team && dm) ||
      a.readStatus ||
      a.companyVisibleField
    )
    const create =
      !r.readonlyApi &&
      !!(
        a.write?.includes(session.role) ||
        (a.selfWrite && employee) ||
        (a.teamWrite && dm)
      )
    if (read || create)
      caps[r.kind] = { read, create, write: !!a.write?.includes(session.role) }
  }
  return caps
}

export function createApi(pool, { origin }) {
  const secure = origin.startsWith('https://')
  return createServer(
    { requestTimeout: 15_000, headersTimeout: 10_000 },
    async (request, response) => {
      try {
        const { pathname, searchParams } = new URL(
          request.url,
          'http://localhost'
        )
        const method = request.method
        if (
          ['POST', 'PATCH', 'DELETE'].includes(method) &&
          request.headers.origin !== origin
        ) {
          throw new HttpError(403, 'Request origin is not allowed')
        }
        if (method === 'POST' && pathname === '/api/session') {
          return json(
            response,
            200,
            await signIn(pool, request, response, secure)
          )
        }
        if (method === 'POST' && pathname === '/api/session/logout') {
          await signOut(pool, request, response, secure)
          return json(response, 200, { signed_out: true })
        }

        const session = await currentSession(pool, request)
        if (method === 'GET' && pathname === '/api/session') {
          const employee = await transaction(pool, session, (db) =>
            me(db, session)
          )
          return json(response, 200, {
            ...sessionInfo(session),
            access: access(session.role),
            employee_id: employee?.id ?? null,
            resources: capabilities(session, employee),
            admin: ROLE_GROUPS.ADM.includes(session.role),
          })
        }
        const employeeRoute = pathname.match(/^\/api\/employees\/([^/]+)$/)
        const contractRoute = pathname.match(
          /^\/api\/employees\/([^/]+)\/contracts$/
        )
        const fileRoute = pathname.match(/^\/api\/files(?:\/([^/]+))?$/)
        if (fileRoute && method === 'POST' && !fileRoute[1]) {
          return json(
            response,
            201,
            await transaction(pool, session, (db) =>
              upload(db, session, request)
            )
          )
        }
        if (fileRoute?.[1] && method === 'GET') {
          const id = validate(z.uuid(), fileRoute[1])
          return await transaction(pool, session, (db) =>
            download(db, session, id, response)
          )
        }
        const body =
          ['POST', 'PATCH', 'DELETE'].includes(method) && method !== 'DELETE'
            ? await readJson(request)
            : undefined
        const result = await transaction(pool, session, async (db) => {
          const recordRoute = pathname.match(
            /^\/api\/records\/([a-z_]+)(?:\/([^/]+)(?:\/(transition))?)?$/
          )
          if (recordRoute) {
            const [, kind, rid, sub] = recordRoute
            const id = rid ? validate(z.uuid(), rid) : undefined
            if (!id && method === 'GET')
              return listRecords(db, session, kind, searchParams)
            if (!id && method === 'POST')
              return saveRecord(db, session, kind, body)
            if (id && !sub && method === 'GET')
              return (await getRecord(db, session, kind, id)).item
            if (id && !sub && method === 'PATCH')
              return saveRecord(db, session, kind, body, id)
            if (id && !sub && method === 'DELETE')
              return deleteRecord(db, session, kind, id)
            if (id && sub && method === 'POST')
              return transition(db, session, kind, id, body)
          }
          const actionRoute = pathname.match(/^\/api\/actions\/([a-z-]+)$/)
          if (actionRoute && method === 'POST' && actions[actionRoute[1]])
            return actions[actionRoute[1]](db, session, body)
          if (method === 'GET' && pathname === '/api/clock')
            return clockState(db, session)
          if (method === 'GET' && pathname === '/api/lookup/employees')
            return lookupEmployees(db)
          if (method === 'GET' && pathname === '/api/notifications')
            return notifications(db, session)
          if (method === 'POST' && pathname === '/api/notifications/read')
            return markRead(db, session, body)
          if (method === 'GET' && pathname === '/api/leave/balances')
            return balances(db, session, searchParams)
          if (method === 'GET' && pathname === '/api/insights')
            return insights(db, session)
          const reportRoute = pathname.match(/^\/api\/reports\/([a-z_]+)$/)
          if (reportRoute && method === 'GET')
            return report(db, session, reportRoute[1], searchParams)
          if (method === 'GET' && pathname === '/api/admin/members')
            return members(db, session)
          if (method === 'POST' && pathname === '/api/admin/members')
            return createMember(db, session, body)
          const memberRoute = pathname.match(/^\/api\/admin\/members\/([^/]+)$/)
          if (memberRoute && method === 'PATCH')
            return changeRole(
              db,
              session,
              validate(z.uuid(), memberRoute[1]),
              body
            )
          if (method === 'GET' && pathname === '/api/audit')
            return auditLog(db, session, searchParams)
          if (method === 'GET' && pathname === '/api/dashboard')
            return dashboard(db, session)
          if (method === 'GET' && pathname === '/api/employees')
            return employees(db, session, searchParams)
          if (method === 'POST' && pathname === '/api/employees')
            return saveEmployee(db, session, body)
          if (employeeRoute && method === 'GET') {
            return employeeProfile(
              db,
              session,
              validate(z.uuid(), employeeRoute[1])
            )
          }
          if (contractRoute) {
            const id = validate(z.uuid(), contractRoute[1])
            if (method === 'GET') return employeeContracts(db, session, id)
            if (method === 'POST') return createContract(db, session, id, body)
          }
          if (method === 'PATCH' && employeeRoute) {
            return saveEmployee(
              db,
              session,
              body,
              validate(z.uuid(), employeeRoute[1])
            )
          }
          if (method === 'GET' && pathname === '/api/departments')
            return departments(db, session)
          if (method === 'POST' && pathname === '/api/departments')
            return createDepartment(db, session, body)
          throw new HttpError(404, 'Endpoint not found')
        })
        return json(
          response,
          method === 'POST' &&
            !pathname.startsWith('/api/actions') &&
            !pathname.endsWith('/transition') &&
            pathname !== '/api/notifications/read'
            ? 201
            : 200,
          result
        )
      } catch (error) {
        if (error instanceof HttpError)
          return json(response, error.status, { message: error.message })
        if (error.code === '23505')
          return json(response, 409, {
            message: 'A record with that email or name already exists',
          })
        if (error.code === '23P01')
          return json(response, 409, {
            message: 'This contract overlaps an existing contract',
          })
        if (error.code === '23503')
          return json(response, 409, {
            message: 'A referenced record is unavailable',
          })
        console.error('HR API request failed', {
          code: error.code ?? error.name,
        })
        return json(response, 500, {
          message: 'The service could not complete the request',
        })
      }
    }
  )
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const origin = new URL(process.env.HR_ORIGIN ?? 'http://localhost:3000')
    .origin
  if (process.env.NODE_ENV === 'production' && !origin.startsWith('https://')) {
    throw new Error(
      'Production requires an HTTPS HR_ORIGIN and a same-origin reverse proxy'
    )
  }
  const pool = database(process.env.DATABASE_URL)
  const {
    rows: [role],
  } = await pool.query(
    'SELECT current_user AS name, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user'
  )
  if (role.name !== 'hr_app' || role.rolsuper || role.rolbypassrls) {
    await pool.end()
    throw new Error('The API requires the restricted hr_app database role')
  }
  const port = Number(process.env.HR_API_PORT ?? '3001')
  const server = createApi(pool, { origin })
  server.listen(port, '127.0.0.1', () =>
    console.log(`TiTech HR API listening on port ${port}`)
  )
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => void pool.end()))
  }
}
