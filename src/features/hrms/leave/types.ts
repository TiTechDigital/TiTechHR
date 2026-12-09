export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn'

export type LeaveRequest = {
  id: string
  type_name: string
  first_name: string
  last_name: string
  starts_on: string
  ends_on: string
  days: number
  status: LeaveStatus
}

export type LeaveBalance = {
  type_id: string
  name: string
  allocated: number
  pending: number
  approved: number
  available: number
}

export type OwnLeave = {
  linked: boolean
  can_request: boolean
  balances: LeaveBalance[]
}
