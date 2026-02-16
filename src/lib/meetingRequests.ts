import {
  addDoc,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
} from 'firebase/firestore'
import { firestoreDb } from './firebase'
import type { Expense, MeetingLocation, Participant, Trip } from '../types'
import { normalizeUsername } from './username'

interface CreateMeetingRequestsInput {
  inviterUserId: string
  inviterEmail?: string
  sourceTripId: string
  invitedUsers: Array<{ uid: string; username: string }>
  participantNames: string[]
  participantRecords?: Participant[]
  expenseRecords?: Expense[]
  trip: Trip
}

interface MeetingRequestDocument {
  inviterUserId: string
  inviterEmail?: string
  sourceTripId: string
  invitedUserId: string
  invitedUsername: string
  participantNames: string[]
  meetingName: string
  meetingDescription?: string
  meetingBaseCurrency: string
  meetingScheduledAt?: string
  meetingLocation?: MeetingLocation
  meetingParticipants?: Participant[]
  meetingExpenses?: Expense[]
  meetingSnapshotUpdatedAt?: number
  createdAt: number
  status: 'pending' | 'accepted'
  acceptedAt?: number
  acceptedByUserId?: string
}

export interface MeetingRequest {
  id: string
  inviterUserId: string
  inviterEmail?: string
  sourceTripId: string
  invitedUserId: string
  invitedUsername: string
  participantNames: string[]
  meetingName: string
  meetingDescription?: string
  meetingBaseCurrency: string
  meetingScheduledAt?: string
  meetingLocation?: MeetingLocation
  meetingParticipants: Participant[]
  meetingExpenses: Expense[]
  meetingSnapshotUpdatedAt?: number
  createdAt: number
  status: 'pending' | 'accepted'
}

function normalizeNonEmpty(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))]
}

function normalizeParticipantRecords(participants: Participant[] | undefined, tripId: string): Participant[] {
  if (!participants) {
    return []
  }

  return participants
    .map((participant) => ({
      id: participant.id,
      tripId,
      name: participant.name.trim(),
    }))
    .filter((participant) => participant.name.length > 0)
}

function normalizeExpenseRecords(expenses: Expense[] | undefined, tripId: string): Expense[] {
  if (!expenses) {
    return []
  }

  return expenses.map((expense) => ({
    ...expense,
    tripId,
  }))
}

function mapRequestDocument(id: string, request: MeetingRequestDocument): MeetingRequest {
  return {
    id,
    inviterUserId: request.inviterUserId,
    inviterEmail: request.inviterEmail,
    sourceTripId: request.sourceTripId,
    invitedUserId: request.invitedUserId,
    invitedUsername: request.invitedUsername,
    participantNames: request.participantNames ?? [],
    meetingName: request.meetingName,
    meetingDescription: request.meetingDescription,
    meetingBaseCurrency: request.meetingBaseCurrency,
    meetingScheduledAt: request.meetingScheduledAt,
    meetingLocation: request.meetingLocation,
    meetingParticipants: normalizeParticipantRecords(request.meetingParticipants, request.sourceTripId),
    meetingExpenses: normalizeExpenseRecords(request.meetingExpenses, request.sourceTripId),
    meetingSnapshotUpdatedAt: request.meetingSnapshotUpdatedAt,
    createdAt: request.createdAt,
    status: request.status,
  }
}

export async function createMeetingRequestsForInvitedUsers(input: CreateMeetingRequestsInput): Promise<void> {
  const inviterEmail = input.inviterEmail ? input.inviterEmail.trim().toLowerCase() : undefined
  const invitedUsers = input.invitedUsers.filter(
    (invitedUser) => invitedUser.uid !== input.inviterUserId,
  )

  if (invitedUsers.length === 0) {
    return
  }

  const participantNames = normalizeNonEmpty(input.participantNames)
  const meetingParticipants = normalizeParticipantRecords(input.participantRecords, input.sourceTripId)
  const meetingExpenses = normalizeExpenseRecords(input.expenseRecords, input.sourceTripId)
  const meetingSnapshotUpdatedAt = Date.now()

  const requestsCollection = collection(firestoreDb, 'meetingRequests')
  const baseDocument: Omit<MeetingRequestDocument, 'invitedUserId' | 'invitedUsername'> = {
    inviterUserId: input.inviterUserId,
    inviterEmail,
    sourceTripId: input.sourceTripId,
    participantNames,
    meetingName: input.trip.name,
    meetingDescription: input.trip.notes,
    meetingBaseCurrency: input.trip.baseCurrency,
    meetingScheduledAt: input.trip.scheduledAt,
    meetingLocation: input.trip.location,
    meetingParticipants,
    meetingExpenses,
    meetingSnapshotUpdatedAt,
    createdAt: Date.now(),
    status: 'pending',
  }

  await Promise.all(
    invitedUsers.map((invitedUser) =>
      addDoc(requestsCollection, {
        ...baseDocument,
        invitedUserId: invitedUser.uid,
        invitedUsername: normalizeUsername(invitedUser.username),
      } satisfies MeetingRequestDocument),
    ),
  )
}

export async function syncMeetingRequestsForSourceTrip(input: {
  inviterUserId: string
  sourceTripId: string
  trip: Trip
  participants: Participant[]
  expenses: Expense[]
}): Promise<void> {
  if (!input.inviterUserId.trim() || !input.sourceTripId.trim()) {
    return
  }

  const requestsCollection = collection(firestoreDb, 'meetingRequests')
  const sourceTripQuery = query(
    requestsCollection,
    where('sourceTripId', '==', input.sourceTripId),
  )
  const snapshot = await getDocs(sourceTripQuery)
  if (snapshot.empty) {
    return
  }

  const participantNames = normalizeNonEmpty(input.participants.map((participant) => participant.name))
  const meetingParticipants = normalizeParticipantRecords(input.participants, input.sourceTripId)
  const meetingExpenses = normalizeExpenseRecords(input.expenses, input.sourceTripId)
  const meetingSnapshotUpdatedAt = Date.now()

  const updates = snapshot.docs.map(async (item) => {
    const request = item.data() as MeetingRequestDocument
    if (request.inviterUserId !== input.inviterUserId) {
      return
    }

    await updateDoc(item.ref, {
      participantNames,
      meetingName: input.trip.name,
      meetingDescription: input.trip.notes ?? deleteField(),
      meetingBaseCurrency: input.trip.baseCurrency,
      meetingScheduledAt: input.trip.scheduledAt ?? deleteField(),
      meetingLocation: input.trip.location ?? deleteField(),
      meetingParticipants,
      meetingExpenses,
      meetingSnapshotUpdatedAt,
    })
  })

  await Promise.all(updates)
}

export async function getMeetingRequestsForUser(userId: string): Promise<MeetingRequest[]> {
  if (!userId.trim()) {
    return []
  }

  const requestsCollection = collection(firestoreDb, 'meetingRequests')
  const userRequestsQuery = query(requestsCollection, where('invitedUserId', '==', userId))

  const snapshot = await getDocs(userRequestsQuery)

  return snapshot.docs
    .map((item) => mapRequestDocument(item.id, item.data() as MeetingRequestDocument))
    .sort((a, b) => b.createdAt - a.createdAt)
}

export async function getMeetingRequestForUserById(
  requestId: string,
  userId: string,
): Promise<MeetingRequest | undefined> {
  if (!requestId.trim() || !userId.trim()) {
    return undefined
  }

  const snapshot = await getDoc(doc(firestoreDb, 'meetingRequests', requestId))
  if (!snapshot.exists()) {
    return undefined
  }

  const request = snapshot.data() as MeetingRequestDocument
  if (request.invitedUserId !== userId && request.inviterUserId !== userId) {
    return undefined
  }

  return mapRequestDocument(snapshot.id, request)
}

export async function getPendingMeetingRequestsForUser(userId: string): Promise<MeetingRequest[]> {
  const requests = await getMeetingRequestsForUser(userId)
  return requests.filter((request) => request.status === 'pending')
}

export async function markMeetingRequestAccepted(requestId: string, acceptedByUserId: string): Promise<void> {
  await updateDoc(doc(firestoreDb, 'meetingRequests', requestId), {
    status: 'accepted',
    acceptedAt: Date.now(),
    acceptedByUserId,
  })
}
