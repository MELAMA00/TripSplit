import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Expense, Participant, Trip } from '../types'
import type { TripSplitRepository } from './repository'

interface TripSplitDb extends DBSchema {
  trips: {
    key: string
    value: Trip
    indexes: {
      createdAt: number
    }
  }
  participants: {
    key: string
    value: Participant
    indexes: {
      tripId: string
    }
  }
  expenses: {
    key: string
    value: Expense
    indexes: {
      tripId: string
    }
  }
}

const DB_NAME = 'tripsplit'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<TripSplitDb>> | null = null

function getDb(): Promise<IDBPDatabase<TripSplitDb>> {
  if (!dbPromise) {
    dbPromise = openDB<TripSplitDb>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('trips')) {
          const tripsStore = db.createObjectStore('trips', { keyPath: 'id' })
          tripsStore.createIndex('createdAt', 'createdAt')
        }

        if (!db.objectStoreNames.contains('participants')) {
          const participantsStore = db.createObjectStore('participants', { keyPath: 'id' })
          participantsStore.createIndex('tripId', 'tripId')
        }

        if (!db.objectStoreNames.contains('expenses')) {
          const expensesStore = db.createObjectStore('expenses', { keyPath: 'id' })
          expensesStore.createIndex('tripId', 'tripId')
        }
      },
    })
  }

  return dbPromise
}

export function createIndexedDbRepository(): TripSplitRepository {
  return {
    async getTrips() {
      const db = await getDb()
      const trips = await db.getAll('trips')
      return trips.sort((a, b) => b.createdAt - a.createdAt)
    },

    async getTrip(id) {
      const db = await getDb()
      return db.get('trips', id)
    },

    async addTrip(trip) {
      const db = await getDb()
      await db.add('trips', trip)
    },

    async updateTrip(trip) {
      const db = await getDb()
      await db.put('trips', trip)
    },

    async deleteTrip(tripId) {
      const db = await getDb()
      const tx = db.transaction(['trips', 'participants', 'expenses'], 'readwrite')

      await tx.objectStore('trips').delete(tripId)

      const participantStore = tx.objectStore('participants')
      const participantIds = await participantStore.index('tripId').getAllKeys(tripId)
      await Promise.all(participantIds.map((participantId) => participantStore.delete(participantId)))

      const expenseStore = tx.objectStore('expenses')
      const expenseIds = await expenseStore.index('tripId').getAllKeys(tripId)
      await Promise.all(expenseIds.map((expenseId) => expenseStore.delete(expenseId)))

      await tx.done
    },

    async getParticipants(tripId) {
      const db = await getDb()
      const participants = await db.getAllFromIndex('participants', 'tripId', tripId)
      return participants.sort((a, b) => a.name.localeCompare(b.name))
    },

    async addParticipant(participant) {
      const db = await getDb()
      await db.add('participants', participant)
    },

    async updateParticipant(participant) {
      const db = await getDb()
      await db.put('participants', participant)
    },

    async deleteParticipant(participantId) {
      const db = await getDb()
      await db.delete('participants', participantId)
    },

    async getExpenses(tripId) {
      const db = await getDb()
      const expenses = await db.getAllFromIndex('expenses', 'tripId', tripId)
      return expenses.sort((a, b) => b.date.localeCompare(a.date))
    },

    async addExpense(expense) {
      const db = await getDb()
      await db.add('expenses', expense)
    },

    async updateExpense(expense) {
      const db = await getDb()
      await db.put('expenses', expense)
    },

    async deleteExpense(expenseId) {
      const db = await getDb()
      await db.delete('expenses', expenseId)
    },
  }
}
