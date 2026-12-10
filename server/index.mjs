import { z } from 'zod'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { RESOURCES, ROLE_GROUPS } from '../shared/resources.mjs'
import { actions, clockState } from './actions.mjs'
import { auditLog, changeRole, createMember, members } from './admin.mjs'
import { attendanceAccess, attendanceApi } from './attendance.mjs'
import { currentSession, sessionInfo, signIn, signOut } from './auth.mjs'
import { database, transaction } from './db.mjs'
import { download, upload } from './files.mjs'
import { HttpError, json, readJson, validate } from './http.mjs'
import { leaveAccess, leaveApi } from './leave.mjs'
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
  availableReports,
} from './reports.mjs'
import {
  adminResetMfa,
  adminResetPassword,
  adminSetDisabled,
  changePassword,
  companies,
  forgotPassword,
  getPreferences,
  mfaDisable,
  mfaEnable,
  mfaSetup,
  resetPassword,
  setPreferences,
  switchCompany,
} from './security.mjs'
import {
  access,
  changeContract,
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
          ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) &&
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

        if (method === 'POST' && pathname === '/api/password/forgot')
          return json(
            response,
            200,
            await forgotPassword(pool, origin, await readJson(request))
          )
        if (method === 'POST' && pathname === '/api/password/reset')
          return json(
            response,
            200,
            await resetPassword(pool, await readJson(request))
          )

        const session = await currentSession(pool, request)
        if (
          session.must_change_password &&
          !['/api/session', '/api/me/password', '/api/session/logout'].includes(
            pathname
          )
        ) {
          throw new HttpError(403, 'Change your password to continue', {
            must_change_password: true,
          })
        }
        if (method === 'POST' && pathname === '/api/me/password')
          return json(
            response,
            200,
            await changePassword(
              pool,
              session,
              request,
              await readJson(request)
            )
          )
        if (method === 'POST' && pathname === '/api/me/mfa/setup')
          return json(response, 200, await mfaSetup(pool, session))
        if (method === 'POST' && pathname === '/api/me/mfa/enable')
          return json(
            response,
            200,
            await mfaEnable(pool, session, await readJson(request))
          )
        if (method === 'POST' && pathname === '/api/me/mfa/disable')
          return json(
            response,
            200,
            await mfaDisable(pool, session, await readJson(request))
          )
        if (method === 'GET' && pathname === '/api/preferences')
          return json(response, 200, await getPreferences(pool, session))
        if (method === 'PUT' && pathname === '/api/preferences')
          return json(
            response,
            200,
            await setPreferences(pool, session, await readJson(request))
          )
        if (method === 'GET' && pathname === '/api/session/companies')
          return json(response, 200, await companies(pool, session))
        if (method === 'POST' && pathname === '/api/session/switch')
          return json(
            response,
            200,
            await switchCompany(
              pool,
              session,
              request,
              response,
              secure,
              await readJson(request)
            )
          )
        if (method === 'GET' && pathname === '/api/session') {
          const employee = await transaction(pool, session, (db) =>
            me(db, session)
          )
          return json(response, 200, {
            ...sessionInfo(session),
            access: {
              ...access(session.role),
              ...leaveAccess(session.role),
              ...attendanceAccess(session.role),
            },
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
          if (method === 'GET' && pathname === '/api/leave/balances/summary')
            return balances(db, session, searchParams)
          if (pathname.startsWith('/api/attendance/'))
            return attendanceApi(
              db,
              session,
              method,
              pathname.slice('/api/attendance/'.length),
              searchParams,
              body
            )
          if (pathname.startsWith('/api/leave/'))
            return leaveApi(
              db,
              session,
              method,
              pathname.slice('/api/leave/'.length),
              searchParams,
              body
            )
          if (method === 'GET' && pathname === '/api/insights')
            return insights(db, session)
          if (method === 'GET' && pathname === '/api/reports')
            return { items: availableReports(session) }
          const reportRoute = pathname.match(/^\/api\/reports\/([a-z_]+)$/)
          if (reportRoute && method === 'GET')
            return report(db, session, reportRoute[1], searchParams)
          if (method === 'GET' && pathname === '/api/admin/members')
            return members(db, session)
          if (method === 'POST' && pathname === '/api/admin/members')
            return createMember(db, session, body)
          const memberRoute = pathname.match(/^\/api\/admin\/members\/([^/]+)$/)
          const memberAction = pathname.match(
            /^\/api\/admin\/members\/([^/]+)\/(reset-password|mfa-reset|status)$/
          )
          if (memberAction && method === 'POST') {
            const uid = validate(z.uuid(), memberAction[1])
            if (memberAction[2] === 'reset-password')
              return adminResetPassword(db, session, uid, body)
            if (memberAction[2] === 'mfa-reset')
              return adminResetMfa(db, session, uid)
            return adminSetDisabled(db, session, uid, body)
          }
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
          const contractItem = pathname.match(
            /^\/api\/employees\/([^/]+)\/contracts\/([^/]+)$/
          )
          if (contractItem && method === 'PATCH')
            return changeContract(
              db,
              session,
              validate(z.uuid(), contractItem[1]),
              validate(z.uuid(), contractItem[2]),
              body
            )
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
            pathname !== '/api/notifications/read' &&
            !/\/(reset-password|mfa-reset|status)$/.test(pathname)
            ? 201
            : 200,
          result
        )
      } catch (error) {
        if (error instanceof HttpError)
          return json(response, error.status, {
            message: error.message,
            ...error.extra,
          })
        if (error.code === '23505')
          return json(response, 409, {
            message: 'A record with that email or name already exists',
          })
        if (error.code === '23P01')
          return json(response, 409, {
            message:
              error.table === 'leave_requests'
                ? 'These dates overlap active leave.'
                : 'This contract overlaps an existing contract',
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
