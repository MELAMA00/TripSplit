import {
  deleteField,
  doc,
  getDoc,
  runTransaction,
  type DocumentReference,
} from 'firebase/firestore'
import { firestoreDb } from './firebase'
import { isValidUsername, normalizeUsername } from './username'

export interface UserProfile {
  username: string
  usernameNormalized?: string
  birthdayDate: string
  avatarDataUrl?: string
  updatedAt: number
}

interface SaveUserProfileInput {
  username: string
  birthdayDate: string
  avatarDataUrl?: string | null
}

interface UsernameIndexRecord {
  uid: string
  username: string
  usernameNormalized: string
  updatedAt: number
}

export class UsernameValidationError extends Error {
  constructor(message = 'Username must be 3-30 characters using letters, numbers, or underscores.') {
    super(message)
    this.name = 'UsernameValidationError'
  }
}

export class UsernameAlreadyTakenError extends Error {
  constructor(message = 'This username is already taken.') {
    super(message)
    this.name = 'UsernameAlreadyTakenError'
  }
}

function profileDocumentRef(userId: string) {
  return doc(firestoreDb, 'users', userId, 'profile', 'main')
}

function usernameDocumentRef(usernameNormalized: string): DocumentReference<UsernameIndexRecord> {
  return doc(
    firestoreDb,
    'usernames',
    encodeURIComponent(usernameNormalized),
  ) as DocumentReference<UsernameIndexRecord>
}

export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const snapshot = await getDoc(profileDocumentRef(userId))
  if (!snapshot.exists()) {
    return null
  }

  const data = snapshot.data() as Partial<UserProfile>
  return {
    username: typeof data.username === 'string' ? data.username : '',
    usernameNormalized:
      typeof data.usernameNormalized === 'string'
        ? data.usernameNormalized
        : typeof data.username === 'string'
          ? normalizeUsername(data.username)
          : undefined,
    birthdayDate: typeof data.birthdayDate === 'string' ? data.birthdayDate : '',
    avatarDataUrl: typeof data.avatarDataUrl === 'string' ? data.avatarDataUrl : undefined,
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
  }
}

export async function saveUserProfile(userId: string, input: SaveUserProfileInput): Promise<void> {
  const username = input.username.trim()
  if (!isValidUsername(username)) {
    throw new UsernameValidationError()
  }

  const usernameNormalized = normalizeUsername(username)
  const birthdayDate = input.birthdayDate.trim()
  const nextAvatarDataUrl = typeof input.avatarDataUrl === 'string' ? input.avatarDataUrl : null

  await runTransaction(firestoreDb, async (transaction) => {
    const profileRef = profileDocumentRef(userId)
    const nextUsernameRef = usernameDocumentRef(usernameNormalized)
    const [currentProfileSnapshot, usernameSnapshot] = await Promise.all([
      transaction.get(profileRef),
      transaction.get(nextUsernameRef),
    ])

    if (usernameSnapshot.exists()) {
      const usernameData = usernameSnapshot.data()
      if (usernameData.uid !== userId) {
        throw new UsernameAlreadyTakenError()
      }
    }

    const now = Date.now()
    transaction.set(
      profileRef,
      {
        username,
        usernameNormalized,
        birthdayDate,
        avatarDataUrl: nextAvatarDataUrl === null ? deleteField() : nextAvatarDataUrl,
        updatedAt: now,
      },
      { merge: true },
    )

    transaction.set(nextUsernameRef, {
      uid: userId,
      username,
      usernameNormalized,
      updatedAt: now,
    })

    if (currentProfileSnapshot.exists()) {
      const currentProfile = currentProfileSnapshot.data() as Partial<UserProfile>
      const previousNormalized =
        typeof currentProfile.usernameNormalized === 'string'
          ? currentProfile.usernameNormalized
          : typeof currentProfile.username === 'string'
            ? normalizeUsername(currentProfile.username)
            : undefined

      if (previousNormalized && previousNormalized !== usernameNormalized) {
        const previousUsernameRef = usernameDocumentRef(previousNormalized)
        const previousUsernameSnapshot = await transaction.get(previousUsernameRef)

        if (previousUsernameSnapshot.exists() && previousUsernameSnapshot.data().uid === userId) {
          transaction.delete(previousUsernameRef)
        }
      }
    }
  })
}
