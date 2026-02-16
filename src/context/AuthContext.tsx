/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'
import { auth } from '../lib/firebase'

interface AuthContextValue {
  user: User | null
  loading: boolean
  authError: string | null
  signInWithEmail: (email: string, password: string) => Promise<void>
  signUpWithEmail: (email: string, password: string) => Promise<void>
  signInWithGoogle: () => Promise<void>
  signOutUser: () => Promise<void>
}

const googleProvider = new GoogleAuthProvider()
const AuthContext = createContext<AuthContextValue | undefined>(undefined)

function normalizeAuthError(error: unknown): string {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    const code = (error as { code: string }).code
    switch (code) {
      case 'auth/invalid-email':
        return 'Invalid email address.'
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return 'Incorrect email or password.'
      case 'auth/email-already-in-use':
        return 'This email is already in use.'
      case 'auth/weak-password':
        return 'Password is too weak.'
      case 'auth/popup-closed-by-user':
        return 'Google sign-in was cancelled.'
      case 'auth/unauthorized-domain':
        return 'This domain is not authorized in Firebase Auth. Add your Netlify domain in Firebase Console > Authentication > Settings > Authorized domains.'
      case 'auth/operation-not-allowed':
        return 'This sign-in method is disabled in Firebase Auth. Enable it in Firebase Console > Authentication > Sign-in method.'
      case 'auth/network-request-failed':
        return 'Network request failed. Check your internet connection and browser privacy settings.'
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait and try again.'
      case 'auth/invalid-api-key':
        return 'Firebase API key is invalid for this project configuration.'
      default:
        return `Authentication failed (${code}).`
    }
  }

  return 'Authentication failed. Please try again.'
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState<string | null>(null)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser)
      setLoading(false)
    })

    return unsubscribe
  }, [])

  const signInWithEmail = async (email: string, password: string): Promise<void> => {
    setAuthError(null)
    try {
      await signInWithEmailAndPassword(auth, email, password)
    } catch (error) {
      const message = normalizeAuthError(error)
      setAuthError(message)
      throw new Error(message)
    }
  }

  const signUpWithEmail = async (email: string, password: string): Promise<void> => {
    setAuthError(null)
    try {
      await createUserWithEmailAndPassword(auth, email, password)
    } catch (error) {
      const message = normalizeAuthError(error)
      setAuthError(message)
      throw new Error(message)
    }
  }

  const signInWithGoogle = async (): Promise<void> => {
    setAuthError(null)
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (error) {
      const message = normalizeAuthError(error)
      setAuthError(message)
      throw new Error(message)
    }
  }

  const signOutUser = async (): Promise<void> => {
    setAuthError(null)
    await signOut(auth)
  }

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      authError,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signOutUser,
    }),
    [user, loading, authError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider.')
  }
  return context
}
