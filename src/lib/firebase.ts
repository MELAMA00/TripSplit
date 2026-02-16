import { initializeApp } from 'firebase/app'
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: 'AIzaSyCqGpYOyfZp6oaQheNn7DX-3hLkThmQODA',
  authDomain: 'tripsplit-f441a.firebaseapp.com',
  projectId: 'tripsplit-f441a',
  storageBucket: 'tripsplit-f441a.firebasestorage.app',
  messagingSenderId: '986531977837',
  appId: '1:986531977837:web:0258cf98be1d43d346fd64',
  measurementId: 'G-VB8K7HY5VK',
}

export const firebaseApp = initializeApp(firebaseConfig)
export const auth = getAuth(firebaseApp)
export const firestoreDb = getFirestore(firebaseApp)

let analyticsInstance: Analytics | null = null

export async function initFirebaseAnalytics(): Promise<Analytics | null> {
  if (typeof window === 'undefined') {
    return null
  }

  const supported = await isSupported()
  if (!supported) {
    return null
  }

  if (!analyticsInstance) {
    analyticsInstance = getAnalytics(firebaseApp)
  }

  return analyticsInstance
}
