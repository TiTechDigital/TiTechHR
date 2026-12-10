import { createContext, useContext } from 'react'
import { type Session } from '../api'

const SessionContext = createContext<Session | null>(null)
export const SessionProvider = SessionContext.Provider

export function useSession(): Session {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession must be used inside the HR layout')
  return session
}

/** True when the signed-in user may read / create / write the resource kind. */
export function useCan(kind: string) {
  const session = useSession()
  const caps = session.resources[kind]
  return {
    read: !!caps?.read,
    create: !!caps?.create,
    write: !!caps?.write,
  }
}

export const HR_ROLES = [
  'super_administrator',
  'company_administrator',
  'hr_manager',
  'hr_employee',
]
export const isHr = (role: string) => HR_ROLES.includes(role)
export const isAdminRole = (role: string) =>
  ['super_administrator', 'company_administrator'].includes(role)
