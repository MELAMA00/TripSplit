export type MeetingLocationMode = 'manual' | 'map'

export interface MeetingLocation {
  mode: MeetingLocationMode
  label: string
  latitude?: number
  longitude?: number
}

export interface Trip {
  id: string
  name: string
  baseCurrency: string
  notes?: string
  type?: 'group' | 'meeting'
  scheduledAt?: string
  location?: MeetingLocation
  invitedUserEmails?: string[]
  invitedUsernames?: string[]
  sourceMeetingRequestId?: string
  lastMeetingSyncAt?: number
  createdAt: number
}

export interface Participant {
  id: string
  tripId: string
  name: string
}

export type SplitType = 'equal' | 'custom' | 'percent'

export interface Expense {
  id: string
  tripId: string
  description: string
  amountCents: number
  currency: string
  date: string
  paidById: string
  splitType: SplitType
  includedParticipantIds: string[]
  customSplits?: Record<string, number>
  percentSplits?: Record<string, number>
}

export interface ParticipantBalance {
  participantId: string
  totalPaidCents: number
  totalOwedCents: number
  netBalanceCents: number
}

export interface SettlementTransaction {
  fromId: string
  toId: string
  amountCents: number
  currency: string
}

export interface TripExportBundle {
  version: 1
  exportedAt: number
  trip: Trip
  participants: Participant[]
  expenses: Expense[]
}
