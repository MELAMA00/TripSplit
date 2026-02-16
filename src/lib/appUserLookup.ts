import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { firestoreDb } from './firebase'
import { isValidUsername, normalizeUsername } from './username'

interface UsernameIndexRecord {
  uid: string
  username: string
  usernameNormalized: string
  updatedAt: number
}

export interface ResolvedAppUser {
  uid: string
  username: string
}

export interface AvailableAppUser extends ResolvedAppUser {
  usernameNormalized: string
}

export async function listAvailableAppUsers(): Promise<AvailableAppUser[]> {
  const snapshot = await getDocs(collection(firestoreDb, 'usernames'))
  const usersByUid = new Map<string, AvailableAppUser>()

  for (const item of snapshot.docs) {
    const data = item.data() as Partial<UsernameIndexRecord>
    if (!data.uid || typeof data.uid !== 'string') {
      continue
    }

    const usernameCandidate =
      typeof data.username === 'string' && data.username.trim().length > 0
        ? data.username.trim()
        : typeof data.usernameNormalized === 'string' && data.usernameNormalized.trim().length > 0
          ? data.usernameNormalized.trim()
          : ''

    if (!usernameCandidate) {
      continue
    }

    const normalized = normalizeUsername(usernameCandidate)
    if (!isValidUsername(normalized)) {
      continue
    }

    usersByUid.set(data.uid, {
      uid: data.uid,
      username: usernameCandidate,
      usernameNormalized: normalized,
    })
  }

  return [...usersByUid.values()].sort((a, b) =>
    a.usernameNormalized.localeCompare(b.usernameNormalized),
  )
}

export async function resolveInvitedUsernames(usernames: string[]): Promise<{
  resolvedUsers: ResolvedAppUser[]
  missingUsernames: string[]
  invalidUsernames: string[]
}> {
  const uniqueByNormalized = new Map<string, string>()
  for (const username of usernames) {
    const raw = username.trim()
    if (!raw) {
      continue
    }
    uniqueByNormalized.set(normalizeUsername(raw), raw)
  }

  const uniqueUsernames = [...uniqueByNormalized.entries()].map(([normalized, raw]) => ({
    normalized,
    raw,
  }))
  const invalidUsernames = uniqueUsernames
    .filter((username) => !isValidUsername(username.raw))
    .map((username) => username.raw)
  const validUsernames = uniqueUsernames.filter((username) => isValidUsername(username.raw))

  const checks = await Promise.all(
    validUsernames.map(async (username) => {
      const snapshot = await getDoc(
        doc(firestoreDb, 'usernames', encodeURIComponent(username.normalized)),
      )

      if (!snapshot.exists()) {
        return { requested: username.raw, resolved: null as ResolvedAppUser | null }
      }

      const data = snapshot.data() as Partial<UsernameIndexRecord>
      if (!data.uid) {
        return { requested: username.raw, resolved: null as ResolvedAppUser | null }
      }

      return {
        requested: username.raw,
        resolved: {
          uid: data.uid,
          username:
            typeof data.username === 'string' && data.username.trim().length > 0
              ? data.username
              : username.raw,
        } satisfies ResolvedAppUser,
      }
    }),
  )

  return {
    resolvedUsers: checks
      .filter((item): item is { requested: string; resolved: ResolvedAppUser } => Boolean(item.resolved))
      .map((item) => item.resolved),
    missingUsernames: checks
      .filter((item) => item.resolved === null)
      .map((item) => item.requested),
    invalidUsernames,
  }
}
