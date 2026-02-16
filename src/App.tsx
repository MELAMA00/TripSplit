import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { AuthPage } from './pages/AuthPage'
import { TripDashboardPage } from './pages/TripDashboardPage'
import { TripsPage } from './pages/TripsPage'

function App() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app-gradient px-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-600 shadow-sm">
          Checking authentication...
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-app-gradient pb-8 text-slate-900">
        <AuthPage />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-app-gradient pb-8 text-slate-900">
      <Routes>
        <Route path="/" element={<TripsPage />} />
        <Route path="/trip/:id" element={<TripDashboardPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}

export default App
