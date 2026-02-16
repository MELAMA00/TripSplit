import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './context/AuthContext'
import { TripSplitProvider } from './context/TripSplitContext'
import { initFirebaseAnalytics } from './lib/firebase'
import './index.css'

void initFirebaseAnalytics()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <TripSplitProvider>
          <App />
        </TripSplitProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
