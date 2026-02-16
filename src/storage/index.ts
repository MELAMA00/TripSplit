import { createFirestoreRepository } from './firestoreRepository'
import { createIndexedDbRepository } from './indexedDbRepository'
import { createLocalStorageRepository } from './localStorageRepository'
import type { TripSplitRepository } from './repository'

const indexedDbRepository = createIndexedDbRepository()
const localStorageRepository = createLocalStorageRepository()
const firestoreRepositoriesByUserId = new Map<string, TripSplitRepository>()

let shouldUseLocalStorage = false
let activeUserId: string | null = null

function getFirestoreRepository(userId: string): TripSplitRepository {
  const existing = firestoreRepositoriesByUserId.get(userId)
  if (existing) {
    return existing
  }

  const created = createFirestoreRepository(userId)
  firestoreRepositoriesByUserId.set(userId, created)
  return created
}

function getCurrentRepository(): TripSplitRepository {
  if (activeUserId) {
    return getFirestoreRepository(activeUserId)
  }

  if (shouldUseLocalStorage) {
    return localStorageRepository
  }

  return indexedDbRepository
}

async function withFallback<T>(operation: (repository: TripSplitRepository) => Promise<T>): Promise<T> {
  if (activeUserId) {
    return operation(getCurrentRepository())
  }

  if (shouldUseLocalStorage) {
    return operation(localStorageRepository)
  }

  try {
    return await operation(indexedDbRepository)
  } catch {
    shouldUseLocalStorage = true
    return operation(localStorageRepository)
  }
}

export function setStorageUser(userId: string | null): void {
  activeUserId = userId
}

export const repository: TripSplitRepository = {
  getTrips: () => withFallback((repo) => repo.getTrips()),
  getTrip: (id) => withFallback((repo) => repo.getTrip(id)),
  addTrip: (trip) => withFallback((repo) => repo.addTrip(trip)),
  updateTrip: (trip) => withFallback((repo) => repo.updateTrip(trip)),
  deleteTrip: (tripId) => withFallback((repo) => repo.deleteTrip(tripId)),

  getParticipants: (tripId) => withFallback((repo) => repo.getParticipants(tripId)),
  addParticipant: (participant) => withFallback((repo) => repo.addParticipant(participant)),
  updateParticipant: (participant) => withFallback((repo) => repo.updateParticipant(participant)),
  deleteParticipant: (participantId) => withFallback((repo) => repo.deleteParticipant(participantId)),

  getExpenses: (tripId) => withFallback((repo) => repo.getExpenses(tripId)),
  addExpense: (expense) => withFallback((repo) => repo.addExpense(expense)),
  updateExpense: (expense) => withFallback((repo) => repo.updateExpense(expense)),
  deleteExpense: (expenseId) => withFallback((repo) => repo.deleteExpense(expenseId)),
}
