export type FieldType = string
export type FieldDef = {
  key: string
  label: string
  type: FieldType
  required: boolean
  list: boolean
  filter: boolean
  sensitive: boolean
  options?: string[]
}
export type ActionDef = {
  to: string
  label: string
  from: string[]
  roles: 'owner' | 'approver' | string[]
  note?: boolean
}
export type ResourceDef = {
  kind: string
  module: string
  label: string
  plural: string
  labelField: string
  fields: FieldDef[]
  statuses: string[]
  actions: ActionDef[]
  initial?: string
  stages?: boolean
  calendar?: boolean
  unique?: boolean
  sensitive?: boolean
  readonlyApi?: boolean
  selfEdit?: string[]
  access: Record<string, unknown>
}
export const ROLES: string[]
export const RESOURCES: ResourceDef[]
export const BY_KIND: Record<string, ResourceDef>
export const MODULES: Record<string, string>
export function initialStatus(resource: ResourceDef): string | null
