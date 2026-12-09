import { z } from 'zod'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { attendanceAccess, attendanceApi } from './attendance.mjs'
import { currentSession, sessionInfo, signIn, signOut } from './auth.mjs'
import { database, transaction } from './db.mjs'
import { HttpError, json, readJson, validate } from './http.mjs'
import { leaveAccess, leaveApi } from './leave.mjs'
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
          ['POST', 'PATCH'].includes(method) &&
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
          return json(response, 200, {
            ...sessionInfo(session),
            access: {
              ...access(session.role),
              ...leaveAccess(session.role),
              ...attendanceAccess(session.role),
            },
          })
        }
        const employeeRoute = pathname.match(/^\/api\/employees\/([^/]+)$/)
        const contractRoute = pathname.match(
          /^\/api\/employees\/([^/]+)\/contracts$/
        )
        const body = ['POST', 'PATCH'].includes(method)
          ? await readJson(request)
          : undefined
        const result = await transaction(pool, session, async (db) => {
          if (pathname.startsWith('/api/attendance/')) {
            return attendanceApi(
              db,
              session,
              method,
              pathname.slice('/api/attendance/'.length),
              searchParams,
              body
            )
          }
          if (pathname.startsWith('/api/leave/')) {
            return leaveApi(
              db,
              session,
              method,
              pathname.slice('/api/leave/'.length),
              searchParams,
              body
            )
          }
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
        return json(response, method === 'POST' ? 201 : 200, result)
      } catch (error) {
        if (error instanceof HttpError)
          return json(response, error.status, { message: error.message })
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
