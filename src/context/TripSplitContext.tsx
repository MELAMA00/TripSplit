/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react'
import { useAuth } from './AuthContext'
import { buildTripExportBundle, expensesToCsv } from '../lib/exportImport'
import {
  getMeetingRequestForUserById,
  getMeetingRequestsForUser,
  markMeetingRequestAccepted,
  syncMeetingRequestsForSourceTrip,
  type MeetingRequest,
} from '../lib/meetingRequests'
import { buildExpenseShares } from '../lib/split'
import { repository, setStorageUser } from '../storage'
import type { Expense, MeetingLocation, Participant, Trip, TripExportBundle } from '../types'

interface CreateTripInput {
  name: string
  baseCurrency: string
  notes?: string
  type?: 'group' | 'meeting'
  scheduledAt?: string
  location?: MeetingLocation
  invitedUserEmails?: string[]
  invitedUsernames?: string[]
}

interface TripSplitContextValue {
  loading: boolean
  error: string | null
  trips: Trip[]
  getTrip: (tripId: string) => Trip | undefined
  getParticipants: (tripId: string) => Participant[]
  getExpenses: (tripId: string) => Expense[]
  ensureTripData: (tripId: string) => Promise<void>

  createTrip: (input: CreateTripInput) => Promise<Trip>
  updateTrip: (trip: Trip) => Promise<void>
  deleteTrip: (tripId: string) => Promise<void>
  duplicateTrip: (tripId: string) => Promise<Trip>

  addParticipant: (tripId: string, name: string) => Promise<Participant>
  updateParticipant: (participant: Participant) => Promise<void>
  removeParticipant: (tripId: string, participantId: string) => Promise<void>

  addExpense: (expense: Omit<Expense, 'id'>) => Promise<Expense>
  updateExpense: (expense: Expense) => Promise<void>
  deleteExpense: (tripId: string, expenseId: string) => Promise<void>

  exportTripBundle: (tripId: string) => Promise<TripExportBundle>
  exportTripExpensesCsv: (tripId: string) => Promise<string>
}

const TripSplitContext = createContext<TripSplitContextValue | undefined>(undefined)

function ensureValidExpense(expense: Expense): Expense {
  buildExpenseShares(expense)
  return expense
}

function remapRecord(
  source: Record<string, number> | undefined,
  participantIdMap: Record<string, string>,
): Record<string, number> | undefined {
  if (!source) {
    return undefined
  }

  const remappedEntries = Object.entries(source)
    .map(([participantId, value]) => {
      const mappedId = participantIdMap[participantId]
      if (!mappedId) {
        return null
      }
      return [mappedId, value] as const
    })
    .filter((entry): entry is readonly [string, number] => entry !== null)

  if (remappedEntries.length === 0) {
    return undefined
  }

  return Object.fromEntries(remappedEntries)
}

function dedupeParticipantIds(participantIds: string[]): string[] {
  return [...new Set(participantIds)]
}

function normalizeInvitedUserEmails(invitedUserEmails: string[] | undefined): string[] | undefined {
  if (!invitedUserEmails) {
    return undefined
  }

  const normalized = [...new Set(invitedUserEmails.map((email) => email.trim().toLowerCase()))]
    .filter((email) => email.length > 0)

  return normalized.length > 0 ? normalized : undefined
}

function normalizeInvitedUsernames(invitedUsernames: string[] | undefined): string[] | undefined {
  if (!invitedUsernames) {
    return undefined
  }

  const normalized = [...new Set(invitedUsernames.map((username) => username.trim().toLowerCase()))].filter(
    (username) => username.length > 0,
  )

  return normalized.length > 0 ? normalized : undefined
}

function normalizeNonEmptyValues(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))]
}

function toTripParticipants(
  participants: Participant[],
  tripId: string,
): Participant[] {
  return participants
    .map((participant) => ({
      ...participant,
      tripId,
      name: participant.name.trim(),
    }))
    .filter((participant) => participant.name.length > 0)
}

function toTripExpenses(expenses: Expense[], tripId: string): Expense[] {
  const normalized: Expense[] = []

  for (const expense of expenses) {
    const nextExpense: Expense = {
      ...expense,
      tripId,
    }

    try {
      normalized.push(ensureValidExpense(nextExpense))
    } catch {
      // Ignore invalid synced expenses instead of breaking the whole meeting sync.
    }
  }

  return normalized
}

export function TripSplitProvider({ children }: PropsWithChildren) {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [trips, setTrips] = useState<Trip[]>([])
  const [participantsByTrip, setParticipantsByTrip] = useState<Record<string, Participant[]>>({})
  const [expensesByTrip, setExpensesByTrip] = useState<Record<string, Expense[]>>({})
  const [loadedTripIds, setLoadedTripIds] = useState<Record<string, boolean>>({})

  const applyMeetingRequestToTrip = useCallback(
    async (
      trip: Trip,
      request: MeetingRequest,
    ): Promise<{ trip: Trip; participants: Participant[] | null; expenses: Expense[] | null }> => {
      const snapshotTimestamp = request.meetingSnapshotUpdatedAt ?? request.createdAt
      const alreadySyncedAt = trip.lastMeetingSyncAt ?? 0
      const hasSnapshot = request.meetingParticipants.length > 0 || request.meetingExpenses.length > 0
      const shouldApplySnapshot = hasSnapshot && snapshotTimestamp > alreadySyncedAt

      const nextNotes = request.meetingDescription || undefined
      const nextScheduledAt = request.meetingScheduledAt || undefined
      const nextLocation = request.meetingLocation
      const nextLastSyncAt = shouldApplySnapshot ? snapshotTimestamp : trip.lastMeetingSyncAt

      const tripNeedsUpdate =
        trip.name !== request.meetingName ||
        trip.baseCurrency !== request.meetingBaseCurrency ||
        (trip.notes || undefined) !== nextNotes ||
        (trip.scheduledAt || undefined) !== nextScheduledAt ||
        JSON.stringify(trip.location ?? null) !== JSON.stringify(nextLocation ?? null) ||
        trip.lastMeetingSyncAt !== nextLastSyncAt

      const nextTrip: Trip = tripNeedsUpdate
        ? {
            ...trip,
            name: request.meetingName,
            baseCurrency: request.meetingBaseCurrency,
            notes: nextNotes,
            type: 'meeting',
            scheduledAt: nextScheduledAt,
            location: nextLocation,
            lastMeetingSyncAt: nextLastSyncAt,
          }
        : trip

      if (tripNeedsUpdate) {
        await repository.updateTrip(nextTrip)
      }

      if (!shouldApplySnapshot) {
        return {
          trip: nextTrip,
          participants: null,
          expenses: null,
        }
      }

      const snapshotParticipants = toTripParticipants(request.meetingParticipants, trip.id)
      const fallbackParticipantNames = normalizeNonEmptyValues([
        ...request.participantNames,
        request.invitedUsername,
      ])
      const nextParticipants =
        snapshotParticipants.length > 0
          ? snapshotParticipants
          : fallbackParticipantNames.map((name) => ({
              id: crypto.randomUUID(),
              tripId: trip.id,
              name,
            }))

      const nextExpenses = toTripExpenses(request.meetingExpenses, trip.id)

      const [currentParticipants, currentExpenses] = await Promise.all([
        repository.getParticipants(trip.id),
        repository.getExpenses(trip.id),
      ])

      await Promise.all(currentExpenses.map((expense) => repository.deleteExpense(expense.id)))
      await Promise.all(currentParticipants.map((participant) => repository.deleteParticipant(participant.id)))
      await Promise.all(nextParticipants.map((participant) => repository.addParticipant(participant)))
      await Promise.all(nextExpenses.map((expense) => repository.addExpense(expense)))

      return {
        trip: nextTrip,
        participants: [...nextParticipants].sort((a, b) => a.name.localeCompare(b.name)),
        expenses: [...nextExpenses].sort((a, b) => b.date.localeCompare(a.date)),
      }
    },
    [],
  )

  const syncMeetingRequestsForOwnedTrip = useCallback(
    async (trip: Trip, participants: Participant[], expenses: Expense[]) => {
      const currentUserId = user?.uid
      if (!currentUserId) {
        return
      }

      if (trip.type !== 'meeting') {
        return
      }

      if (trip.sourceMeetingRequestId) {
        return
      }

      await syncMeetingRequestsForSourceTrip({
        inviterUserId: currentUserId,
        sourceTripId: trip.id,
        trip,
        participants: toTripParticipants(participants, trip.id),
        expenses: expenses.map((expense) => ({
          ...expense,
          tripId: trip.id,
        })),
      }).catch(() => {})
    },
    [user?.uid],
  )

  useEffect(() => {
    const userId = user?.uid ?? null
    setStorageUser(userId)

    setTrips([])
    setParticipantsByTrip({})
    setExpensesByTrip({})
    setLoadedTripIds({})
    setError(null)
    setLoading(true)

    let cancelled = false

    async function syncMeetingRequests(currentUserId: string) {
      const requests = await getMeetingRequestsForUser(currentUserId)
      if (requests.length === 0) {
        return
      }

      const existingTrips = await repository.getTrips()
      const tripByRequestId = new Map(
        existingTrips
          .filter((trip) => Boolean(trip.sourceMeetingRequestId))
          .map((trip) => [trip.sourceMeetingRequestId as string, trip]),
      )

      for (const request of requests) {
        const existingTrip = tripByRequestId.get(request.id)

        if (!existingTrip) {
          const importedTrip: Trip = {
            id: crypto.randomUUID(),
            name: request.meetingName,
            baseCurrency: request.meetingBaseCurrency,
            notes: request.meetingDescription || undefined,
            type: 'meeting',
            scheduledAt: request.meetingScheduledAt,
            location: request.meetingLocation,
            sourceMeetingRequestId: request.id,
            lastMeetingSyncAt: request.meetingSnapshotUpdatedAt ?? request.createdAt,
            createdAt: request.createdAt || Date.now(),
          }

          await repository.addTrip(importedTrip)

          const snapshotParticipants = toTripParticipants(request.meetingParticipants, importedTrip.id)
          const fallbackParticipants = normalizeNonEmptyValues([
            ...request.participantNames,
            request.invitedUsername,
          ]).map((name) => ({
            id: crypto.randomUUID(),
            tripId: importedTrip.id,
            name,
          }))
          const participantsToImport =
            snapshotParticipants.length > 0 ? snapshotParticipants : fallbackParticipants
          const expensesToImport = toTripExpenses(request.meetingExpenses, importedTrip.id)

          await Promise.all(participantsToImport.map((participant) => repository.addParticipant(participant)))
          await Promise.all(expensesToImport.map((expense) => repository.addExpense(expense)))

          tripByRequestId.set(request.id, importedTrip)
        } else {
          const syncedTripData = await applyMeetingRequestToTrip(existingTrip, request)
          tripByRequestId.set(request.id, syncedTripData.trip)
        }

        if (request.status === 'pending') {
          await markMeetingRequestAccepted(request.id, currentUserId).catch(() => {})
        }
      }
    }

    async function bootstrap() {
      if (!userId) {
        if (!cancelled) {
          setLoading(false)
        }
        return
      }

      try {
        await syncMeetingRequests(userId).catch(() => {})

        const storedTrips = await repository.getTrips()
        if (!cancelled) {
          setTrips(storedTrips)
        }
      } catch {
        if (!cancelled) {
          setError('Failed to load your trip data.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void bootstrap()

    return () => {
      cancelled = true
    }
  }, [applyMeetingRequestToTrip, user?.uid])

  const getTrip = useCallback(
    (tripId: string) => trips.find((trip) => trip.id === tripId),
    [trips],
  )

  const getParticipants = useCallback(
    (tripId: string) => participantsByTrip[tripId] ?? [],
    [participantsByTrip],
  )

  const getExpenses = useCallback(
    (tripId: string) => expensesByTrip[tripId] ?? [],
    [expensesByTrip],
  )

  const ensureTripData = useCallback(
    async (tripId: string) => {
      const currentUserId = user?.uid
      const currentTrip = trips.find((trip) => trip.id === tripId)

      if (currentTrip?.sourceMeetingRequestId && currentUserId) {
        const meetingRequest = await getMeetingRequestForUserById(
          currentTrip.sourceMeetingRequestId,
          currentUserId,
        ).catch(() => undefined)

        if (meetingRequest) {
          const syncedData = await applyMeetingRequestToTrip(currentTrip, meetingRequest)
          if (syncedData.trip !== currentTrip) {
            setTrips((prev) =>
              prev.map((trip) => (trip.id === syncedData.trip.id ? syncedData.trip : trip)),
            )
          }

          const syncedParticipants = syncedData.participants
          const syncedExpenses = syncedData.expenses
          if (syncedParticipants && syncedExpenses) {
            setParticipantsByTrip((prev) => ({ ...prev, [tripId]: syncedParticipants }))
            setExpensesByTrip((prev) => ({ ...prev, [tripId]: syncedExpenses }))
            setLoadedTripIds((prev) => ({ ...prev, [tripId]: true }))
            return
          }
        }
      }

      if (loadedTripIds[tripId]) {
        return
      }

      const [participants, expenses] = await Promise.all([
        repository.getParticipants(tripId),
        repository.getExpenses(tripId),
      ])

      setParticipantsByTrip((prev) => ({ ...prev, [tripId]: participants }))
      setExpensesByTrip((prev) => ({ ...prev, [tripId]: expenses }))
      setLoadedTripIds((prev) => ({ ...prev, [tripId]: true }))
    },
    [applyMeetingRequestToTrip, loadedTripIds, trips, user?.uid],
  )

  const createTrip = useCallback(async (input: CreateTripInput) => {
    const nextType = input.type ?? 'group'

    const trip: Trip = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      baseCurrency: input.baseCurrency.trim().toUpperCase(),
      notes: input.notes?.trim() || undefined,
      type: nextType,
      scheduledAt: nextType === 'meeting' ? input.scheduledAt : undefined,
      location: nextType === 'meeting' ? input.location : undefined,
      invitedUserEmails: nextType === 'meeting' ? normalizeInvitedUserEmails(input.invitedUserEmails) : undefined,
      invitedUsernames: nextType === 'meeting' ? normalizeInvitedUsernames(input.invitedUsernames) : undefined,
      createdAt: Date.now(),
    }

    await repository.addTrip(trip)

    setTrips((prev) => [trip, ...prev].sort((a, b) => b.createdAt - a.createdAt))
    setParticipantsByTrip((prev) => ({ ...prev, [trip.id]: [] }))
    setExpensesByTrip((prev) => ({ ...prev, [trip.id]: [] }))
    setLoadedTripIds((prev) => ({ ...prev, [trip.id]: true }))

    return trip
  }, [])

  const updateTrip = useCallback(async (trip: Trip) => {
    await repository.updateTrip(trip)
    setTrips((prev) => prev.map((existingTrip) => (existingTrip.id === trip.id ? trip : existingTrip)))

    const [participants, expenses] = await Promise.all([
      participantsByTrip[trip.id] ? Promise.resolve(participantsByTrip[trip.id]) : repository.getParticipants(trip.id),
      expensesByTrip[trip.id] ? Promise.resolve(expensesByTrip[trip.id]) : repository.getExpenses(trip.id),
    ])

    await syncMeetingRequestsForOwnedTrip(trip, participants, expenses)
  }, [expensesByTrip, participantsByTrip, syncMeetingRequestsForOwnedTrip])

  const deleteTrip = useCallback(async (tripId: string) => {
    await repository.deleteTrip(tripId)

    setTrips((prev) => prev.filter((trip) => trip.id !== tripId))
    setParticipantsByTrip((prev) => {
      const remaining = { ...prev }
      delete remaining[tripId]
      return remaining
    })
    setExpensesByTrip((prev) => {
      const remaining = { ...prev }
      delete remaining[tripId]
      return remaining
    })
    setLoadedTripIds((prev) => {
      const remaining = { ...prev }
      delete remaining[tripId]
      return remaining
    })
  }, [])

  const duplicateTrip = useCallback(
    async (tripId: string) => {
      await ensureTripData(tripId)

      const sourceTrip = trips.find((trip) => trip.id === tripId)
      if (!sourceTrip) {
        throw new Error('Trip not found.')
      }

      const sourceParticipants = participantsByTrip[tripId] ?? []
      const sourceExpenses = expensesByTrip[tripId] ?? []

      const clonedTrip: Trip = {
        ...sourceTrip,
        id: crypto.randomUUID(),
        name: `${sourceTrip.name} (Copy)`,
        sourceMeetingRequestId: undefined,
        lastMeetingSyncAt: undefined,
        createdAt: Date.now(),
      }

      const participantIdMap: Record<string, string> = {}
      const clonedParticipants = sourceParticipants.map((participant) => {
        const nextId = crypto.randomUUID()
        participantIdMap[participant.id] = nextId
        return {
          ...participant,
          id: nextId,
          tripId: clonedTrip.id,
        }
      })

      const clonedExpenses: Expense[] = []
      for (const expense of sourceExpenses) {
        const includedParticipantIds = dedupeParticipantIds(
          expense.includedParticipantIds
            .map((participantId) => participantIdMap[participantId])
            .filter((participantId): participantId is string => Boolean(participantId)),
        )

        if (includedParticipantIds.length === 0) {
          continue
        }

        const paidById = participantIdMap[expense.paidById] ?? includedParticipantIds[0]

        const clonedExpense: Expense = {
          ...expense,
          id: crypto.randomUUID(),
          tripId: clonedTrip.id,
          paidById,
          includedParticipantIds,
          customSplits: remapRecord(expense.customSplits, participantIdMap),
          percentSplits: remapRecord(expense.percentSplits, participantIdMap),
        }

        try {
          clonedExpenses.push(ensureValidExpense(clonedExpense))
        } catch {
          clonedExpenses.push({
            ...clonedExpense,
            splitType: 'equal',
            customSplits: undefined,
            percentSplits: undefined,
          })
        }
      }

      await repository.addTrip(clonedTrip)
      await Promise.all(clonedParticipants.map((participant) => repository.addParticipant(participant)))
      await Promise.all(clonedExpenses.map((expense) => repository.addExpense(expense)))

      setTrips((prev) => [clonedTrip, ...prev].sort((a, b) => b.createdAt - a.createdAt))
      setParticipantsByTrip((prev) => ({ ...prev, [clonedTrip.id]: clonedParticipants }))
      setExpensesByTrip((prev) => ({ ...prev, [clonedTrip.id]: clonedExpenses }))
      setLoadedTripIds((prev) => ({ ...prev, [clonedTrip.id]: true }))

      return clonedTrip
    },
    [ensureTripData, expensesByTrip, participantsByTrip, trips],
  )

  const addParticipant = useCallback(
    async (tripId: string, name: string) => {
      await ensureTripData(tripId)

      const participant: Participant = {
        id: crypto.randomUUID(),
        tripId,
        name: name.trim(),
      }

      await repository.addParticipant(participant)

      const nextParticipants = [...(participantsByTrip[tripId] ?? []), participant].sort((a, b) =>
        a.name.localeCompare(b.name),
      )
      setParticipantsByTrip((prev) => ({ ...prev, [tripId]: nextParticipants }))

      const trip = trips.find((item) => item.id === tripId)
      if (trip) {
        await syncMeetingRequestsForOwnedTrip(
          trip,
          nextParticipants,
          expensesByTrip[tripId] ?? [],
        )
      }

      return participant
    },
    [ensureTripData, expensesByTrip, participantsByTrip, syncMeetingRequestsForOwnedTrip, trips],
  )

  const updateParticipant = useCallback(async (participant: Participant) => {
    await repository.updateParticipant(participant)

    const nextParticipants = (participantsByTrip[participant.tripId] ?? [])
      .map((existingParticipant) =>
        existingParticipant.id === participant.id ? participant : existingParticipant,
      )
      .sort((a, b) => a.name.localeCompare(b.name))

    setParticipantsByTrip((prev) => ({ ...prev, [participant.tripId]: nextParticipants }))

    const trip = trips.find((item) => item.id === participant.tripId)
    if (trip) {
      await syncMeetingRequestsForOwnedTrip(
        trip,
        nextParticipants,
        expensesByTrip[participant.tripId] ?? [],
      )
    }
  }, [expensesByTrip, participantsByTrip, syncMeetingRequestsForOwnedTrip, trips])

  const removeParticipant = useCallback(
    async (tripId: string, participantId: string) => {
      await ensureTripData(tripId)

      const currentParticipants = participantsByTrip[tripId] ?? []
      const nextParticipants = currentParticipants.filter((participant) => participant.id !== participantId)

      await repository.deleteParticipant(participantId)

      setParticipantsByTrip((prev) => ({
        ...prev,
        [tripId]: nextParticipants,
      }))

      const currentExpenses = expensesByTrip[tripId] ?? []
      const nextExpenses: Expense[] = []

      for (const expense of currentExpenses) {
        if (nextParticipants.length === 0) {
          await repository.deleteExpense(expense.id)
          continue
        }

        const includedParticipantIds = dedupeParticipantIds(
          expense.includedParticipantIds.filter((id) => id !== participantId),
        )

        if (includedParticipantIds.length === 0) {
          await repository.deleteExpense(expense.id)
          continue
        }

        const nextPaidById =
          expense.paidById === participantId ||
          !nextParticipants.some((participant) => participant.id === expense.paidById)
            ? includedParticipantIds[0]
            : expense.paidById

        const didChange =
          nextPaidById !== expense.paidById ||
          includedParticipantIds.length !== expense.includedParticipantIds.length

        if (!didChange) {
          nextExpenses.push(expense)
          continue
        }

        const updatedExpense: Expense = {
          ...expense,
          paidById: nextPaidById,
          includedParticipantIds,
          splitType: 'equal',
          customSplits: undefined,
          percentSplits: undefined,
        }

        await repository.updateExpense(updatedExpense)
        nextExpenses.push(updatedExpense)
      }

      const sortedNextExpenses = nextExpenses.sort((a, b) => b.date.localeCompare(a.date))
      setExpensesByTrip((prev) => ({
        ...prev,
        [tripId]: sortedNextExpenses,
      }))

      const trip = trips.find((item) => item.id === tripId)
      if (trip) {
        await syncMeetingRequestsForOwnedTrip(trip, nextParticipants, sortedNextExpenses)
      }
    },
    [ensureTripData, expensesByTrip, participantsByTrip, syncMeetingRequestsForOwnedTrip, trips],
  )

  const addExpense = useCallback(
    async (expense: Omit<Expense, 'id'>) => {
      await ensureTripData(expense.tripId)

      const nextExpense = ensureValidExpense({
        ...expense,
        id: crypto.randomUUID(),
      })

      await repository.addExpense(nextExpense)

      const nextExpenses = [...(expensesByTrip[expense.tripId] ?? []), nextExpense].sort((a, b) =>
        b.date.localeCompare(a.date),
      )
      setExpensesByTrip((prev) => ({ ...prev, [expense.tripId]: nextExpenses }))

      const trip = trips.find((item) => item.id === expense.tripId)
      if (trip) {
        await syncMeetingRequestsForOwnedTrip(
          trip,
          participantsByTrip[expense.tripId] ?? [],
          nextExpenses,
        )
      }

      return nextExpense
    },
    [ensureTripData, expensesByTrip, participantsByTrip, syncMeetingRequestsForOwnedTrip, trips],
  )

  const updateExpense = useCallback(async (expense: Expense) => {
    const nextExpense = ensureValidExpense(expense)
    await repository.updateExpense(nextExpense)

    const nextExpenses = (expensesByTrip[nextExpense.tripId] ?? [])
      .map((existingExpense) =>
        existingExpense.id === nextExpense.id ? nextExpense : existingExpense,
      )
      .sort((a, b) => b.date.localeCompare(a.date))

    setExpensesByTrip((prev) => ({ ...prev, [nextExpense.tripId]: nextExpenses }))

    const trip = trips.find((item) => item.id === nextExpense.tripId)
    if (trip) {
      await syncMeetingRequestsForOwnedTrip(
        trip,
        participantsByTrip[nextExpense.tripId] ?? [],
        nextExpenses,
      )
    }
  }, [expensesByTrip, participantsByTrip, syncMeetingRequestsForOwnedTrip, trips])

  const deleteExpense = useCallback(async (tripId: string, expenseId: string) => {
    await repository.deleteExpense(expenseId)

    const nextExpenses = (expensesByTrip[tripId] ?? []).filter((expense) => expense.id !== expenseId)
    setExpensesByTrip((prev) => ({ ...prev, [tripId]: nextExpenses }))

    const trip = trips.find((item) => item.id === tripId)
    if (trip) {
      await syncMeetingRequestsForOwnedTrip(
        trip,
        participantsByTrip[tripId] ?? [],
        nextExpenses,
      )
    }
  }, [expensesByTrip, participantsByTrip, syncMeetingRequestsForOwnedTrip, trips])

  const exportTripBundle = useCallback(
    async (tripId: string) => {
      await ensureTripData(tripId)

      const trip = trips.find((item) => item.id === tripId)
      if (!trip) {
        throw new Error('Trip not found.')
      }

      return buildTripExportBundle(
        trip,
        participantsByTrip[tripId] ?? [],
        expensesByTrip[tripId] ?? [],
      )
    },
    [ensureTripData, expensesByTrip, participantsByTrip, trips],
  )

  const exportTripExpensesCsv = useCallback(
    async (tripId: string) => {
      await ensureTripData(tripId)
      return expensesToCsv(expensesByTrip[tripId] ?? [], participantsByTrip[tripId] ?? [])
    },
    [ensureTripData, expensesByTrip, participantsByTrip],
  )

  const value = useMemo<TripSplitContextValue>(
    () => ({
      loading,
      error,
      trips,
      getTrip,
      getParticipants,
      getExpenses,
      ensureTripData,
      createTrip,
      updateTrip,
      deleteTrip,
      duplicateTrip,
      addParticipant,
      updateParticipant,
      removeParticipant,
      addExpense,
      updateExpense,
      deleteExpense,
      exportTripBundle,
      exportTripExpensesCsv,
    }),
    [
      addExpense,
      addParticipant,
      createTrip,
      deleteExpense,
      deleteTrip,
      duplicateTrip,
      ensureTripData,
      error,
      exportTripBundle,
      exportTripExpensesCsv,
      getExpenses,
      getParticipants,
      getTrip,
      loading,
      removeParticipant,
      trips,
      updateExpense,
      updateParticipant,
      updateTrip,
    ],
  )

  return <TripSplitContext.Provider value={value}>{children}</TripSplitContext.Provider>
}

export function useTripSplit(): TripSplitContextValue {
  const context = useContext(TripSplitContext)

  if (!context) {
    throw new Error('useTripSplit must be used within TripSplitProvider.')
  }

  return context
}


