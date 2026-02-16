import type { Expense, Participant, Trip } from '../types'

export interface TripSplitRepository {
  getTrips: () => Promise<Trip[]>
  getTrip: (id: string) => Promise<Trip | undefined>
  addTrip: (trip: Trip) => Promise<void>
  updateTrip: (trip: Trip) => Promise<void>
  deleteTrip: (tripId: string) => Promise<void>

  getParticipants: (tripId: string) => Promise<Participant[]>
  addParticipant: (participant: Participant) => Promise<void>
  updateParticipant: (participant: Participant) => Promise<void>
  deleteParticipant: (participantId: string) => Promise<void>

  getExpenses: (tripId: string) => Promise<Expense[]>
  addExpense: (expense: Expense) => Promise<void>
  updateExpense: (expense: Expense) => Promise<void>
  deleteExpense: (expenseId: string) => Promise<void>
}
