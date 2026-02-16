import type { Expense, Participant, Trip } from '../types'
import type { TripSplitRepository } from './repository'

const STORAGE_KEY = 'tripsplit-local-v1'

interface LocalStoreData {
  trips: Trip[]
  participants: Participant[]
  expenses: Expense[]
}

const EMPTY_STORE: LocalStoreData = {
  trips: [],
  participants: [],
  expenses: [],
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStore(): LocalStoreData {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    return deepClone(EMPTY_STORE)
  }

  try {
    const parsed = JSON.parse(raw) as LocalStoreData
    if (!parsed.trips || !parsed.participants || !parsed.expenses) {
      return deepClone(EMPTY_STORE)
    }
    return parsed
  } catch {
    return deepClone(EMPTY_STORE)
  }
}

function writeStore(data: LocalStoreData): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

function upsertById<T extends { id: string }>(items: T[], nextItem: T): T[] {
  const existingIndex = items.findIndex((item) => item.id === nextItem.id)
  if (existingIndex === -1) {
    return [...items, nextItem]
  }

  return items.map((item, index) => (index === existingIndex ? nextItem : item))
}

export function createLocalStorageRepository(): TripSplitRepository {
  return {
    async getTrips() {
      const data = readStore()
      return deepClone(data.trips).sort((a, b) => b.createdAt - a.createdAt)
    },

    async getTrip(id) {
      const data = readStore()
      return deepClone(data.trips.find((trip) => trip.id === id))
    },

    async addTrip(trip) {
      const data = readStore()
      data.trips = upsertById(data.trips, trip)
      writeStore(data)
    },

    async updateTrip(trip) {
      const data = readStore()
      data.trips = upsertById(data.trips, trip)
      writeStore(data)
    },

    async deleteTrip(tripId) {
      const data = readStore()
      data.trips = data.trips.filter((trip) => trip.id !== tripId)
      data.participants = data.participants.filter((participant) => participant.tripId !== tripId)
      data.expenses = data.expenses.filter((expense) => expense.tripId !== tripId)
      writeStore(data)
    },

    async getParticipants(tripId) {
      const data = readStore()
      return deepClone(data.participants)
        .filter((participant) => participant.tripId === tripId)
        .sort((a, b) => a.name.localeCompare(b.name))
    },

    async addParticipant(participant) {
      const data = readStore()
      data.participants = upsertById(data.participants, participant)
      writeStore(data)
    },

    async updateParticipant(participant) {
      const data = readStore()
      data.participants = upsertById(data.participants, participant)
      writeStore(data)
    },

    async deleteParticipant(participantId) {
      const data = readStore()
      data.participants = data.participants.filter((participant) => participant.id !== participantId)
      writeStore(data)
    },

    async getExpenses(tripId) {
      const data = readStore()
      return deepClone(data.expenses)
        .filter((expense) => expense.tripId === tripId)
        .sort((a, b) => b.date.localeCompare(a.date))
    },

    async addExpense(expense) {
      const data = readStore()
      data.expenses = upsertById(data.expenses, expense)
      writeStore(data)
    },

    async updateExpense(expense) {
      const data = readStore()
      data.expenses = upsertById(data.expenses, expense)
      writeStore(data)
    },

    async deleteExpense(expenseId) {
      const data = readStore()
      data.expenses = data.expenses.filter((expense) => expense.id !== expenseId)
      writeStore(data)
    },
  }
}
