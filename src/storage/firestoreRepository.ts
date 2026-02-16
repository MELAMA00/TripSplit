import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
  type CollectionReference,
  type DocumentReference,
} from 'firebase/firestore'
import { firestoreDb } from '../lib/firebase'
import type { Expense, Participant, Trip } from '../types'
import type { TripSplitRepository } from './repository'

const BATCH_DELETE_LIMIT = 450

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as T
  }

  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {}

    for (const [key, nestedValue] of Object.entries(value)) {
      if (nestedValue !== undefined) {
        result[key] = stripUndefined(nestedValue)
      }
    }

    return result as T
  }

  return value
}

function userCollection<T extends Trip | Participant | Expense>(
  userId: string,
  collectionName: 'trips' | 'participants' | 'expenses',
): CollectionReference<T> {
  return collection(firestoreDb, 'users', userId, collectionName) as CollectionReference<T>
}

function tripDoc(userId: string, tripId: string): DocumentReference<Trip> {
  return doc(firestoreDb, 'users', userId, 'trips', tripId) as DocumentReference<Trip>
}

function participantDoc(userId: string, participantId: string): DocumentReference<Participant> {
  return doc(
    firestoreDb,
    'users',
    userId,
    'participants',
    participantId,
  ) as DocumentReference<Participant>
}

function expenseDoc(userId: string, expenseId: string): DocumentReference<Expense> {
  return doc(firestoreDb, 'users', userId, 'expenses', expenseId) as DocumentReference<Expense>
}

async function deleteMany(documentRefs: DocumentReference[]): Promise<void> {
  for (let index = 0; index < documentRefs.length; index += BATCH_DELETE_LIMIT) {
    const batch = writeBatch(firestoreDb)
    const chunk = documentRefs.slice(index, index + BATCH_DELETE_LIMIT)
    for (const ref of chunk) {
      batch.delete(ref)
    }
    await batch.commit()
  }
}

export function createFirestoreRepository(userId: string): TripSplitRepository {
  const trips = userCollection<Trip>(userId, 'trips')
  const participants = userCollection<Participant>(userId, 'participants')
  const expenses = userCollection<Expense>(userId, 'expenses')

  return {
    async getTrips() {
      const snapshot = await getDocs(trips)
      return snapshot.docs
        .map((item) => item.data())
        .sort((a, b) => b.createdAt - a.createdAt)
    },

    async getTrip(id) {
      const snapshot = await getDoc(tripDoc(userId, id))
      if (!snapshot.exists()) {
        return undefined
      }
      return snapshot.data()
    },

    async addTrip(trip) {
      await setDoc(tripDoc(userId, trip.id), stripUndefined(trip))
    },

    async updateTrip(trip) {
      await setDoc(tripDoc(userId, trip.id), stripUndefined(trip))
    },

    async deleteTrip(tripId) {
      const participantsSnapshot = await getDocs(
        query(participants, where('tripId', '==', tripId)),
      )
      const expensesSnapshot = await getDocs(query(expenses, where('tripId', '==', tripId)))

      const refs: DocumentReference[] = [
        tripDoc(userId, tripId),
        ...participantsSnapshot.docs.map((item) => item.ref),
        ...expensesSnapshot.docs.map((item) => item.ref),
      ]

      await deleteMany(refs)
    },

    async getParticipants(tripId) {
      const snapshot = await getDocs(query(participants, where('tripId', '==', tripId)))
      return snapshot.docs
        .map((item) => item.data())
        .sort((a, b) => a.name.localeCompare(b.name))
    },

    async addParticipant(participant) {
      await setDoc(participantDoc(userId, participant.id), stripUndefined(participant))
    },

    async updateParticipant(participant) {
      await setDoc(participantDoc(userId, participant.id), stripUndefined(participant))
    },

    async deleteParticipant(participantId) {
      await deleteDoc(participantDoc(userId, participantId))
    },

    async getExpenses(tripId) {
      const snapshot = await getDocs(query(expenses, where('tripId', '==', tripId)))
      return snapshot.docs
        .map((item) => item.data())
        .sort((a, b) => b.date.localeCompare(a.date))
    },

    async addExpense(expense) {
      await setDoc(expenseDoc(userId, expense.id), stripUndefined(expense))
    },

    async updateExpense(expense) {
      await setDoc(expenseDoc(userId, expense.id), stripUndefined(expense))
    },

    async deleteExpense(expenseId) {
      await deleteDoc(expenseDoc(userId, expenseId))
    },
  }
}
