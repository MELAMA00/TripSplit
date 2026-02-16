import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { PageShell } from '../components/PageShell'
import { useTripSplit } from '../context/TripSplitContext'
import type { DashboardTab } from '../lib/constants'
import type { Expense, Participant } from '../types'
import { ExportTab } from './trip/ExportImportTab'
import { ExpensesTab } from './trip/ExpensesTab'
import { ParticipantsTab } from './trip/ParticipantsTab'
import { SettlementTab } from './trip/SettlementTab'

const TAB_LABELS: Record<DashboardTab, string> = {
  expenses: 'Expenses',
  participants: 'Participants',
  settlement: 'Settlement',
  export: 'Export',
}

const TAB_SEQUENCE: DashboardTab[] = ['expenses', 'participants', 'settlement', 'export']

export function TripDashboardPage() {
  const { id: tripId } = useParams<{ id: string }>()
  const {
    loading,
    getTrip,
    getParticipants,
    getExpenses,
    ensureTripData,
    addParticipant,
    updateParticipant,
    removeParticipant,
    addExpense,
    updateExpense,
    deleteExpense,
  } = useTripSplit()

  const [activeTab, setActiveTab] = useState<DashboardTab>('expenses')
  const [tripDataLoading, setTripDataLoading] = useState(true)
  const [tripDataError, setTripDataError] = useState<string | null>(null)

  useEffect(() => {
    if (!tripId) {
      return
    }

    const currentTripId: string = tripId

    let cancelled = false

    async function loadTripData() {
      setTripDataLoading(true)
      setTripDataError(null)

      try {
        await ensureTripData(currentTripId)
      } catch {
        if (!cancelled) {
          setTripDataError('Unable to load trip data.')
        }
      } finally {
        if (!cancelled) {
          setTripDataLoading(false)
        }
      }
    }

    void loadTripData()

    return () => {
      cancelled = true
    }
  }, [tripId, ensureTripData])

  if (!tripId) {
    return <Navigate to="/" replace />
  }

  const trip = getTrip(tripId)

  if (!loading && !trip) {
    return <Navigate to="/" replace />
  }

  if (!trip) {
    return (
      <PageShell title="Workspace" subtitle="Loading details...">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
          Loading...
        </div>
      </PageShell>
    )
  }

  const participants = getParticipants(tripId)
  const expenses = getExpenses(tripId)
  const isMeeting = trip.type === 'meeting'
  const parsedMeetingDate = trip.scheduledAt ? new Date(trip.scheduledAt) : null
  const meetingDateLabel =
    parsedMeetingDate && !Number.isNaN(parsedMeetingDate.getTime())
      ? parsedMeetingDate.toLocaleString()
      : null

  const title = trip.name
  const subtitle = isMeeting
    ? [trip.notes, meetingDateLabel, trip.location?.label].filter((value): value is string => Boolean(value)).join(' • ')
    : trip.notes || `Default currency: ${trip.baseCurrency}`

  const headerActions = (
    <Link
      to="/"
      className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
    >
      Back to dashboard
    </Link>
  )

  const handleAddParticipant = async (name: string) => {
    await addParticipant(tripId, name)
  }

  const handleRenameParticipant = async (participant: Participant) => {
    await updateParticipant(participant)
  }

  const handleRemoveParticipant = async (participantId: string) => {
    await removeParticipant(tripId, participantId)
  }

  const handleAddExpense = async (expense: Omit<Expense, 'id'>) => {
    await addExpense(expense)
  }

  const handleUpdateExpense = async (expense: Expense) => {
    await updateExpense(expense)
  }

  const handleDeleteExpense = async (expenseId: string) => {
    await deleteExpense(tripId, expenseId)
  }

  return (
    <PageShell
      title={title}
      subtitle={subtitle}
      actions={headerActions}
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {TAB_SEQUENCE.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
              activeTab === tab
                ? 'bg-teal-600 text-white shadow'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
      </div>

      {tripDataLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
          Loading group data...
        </div>
      ) : null}

      {tripDataError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {tripDataError}
        </div>
      ) : null}

      {!tripDataLoading && !tripDataError && activeTab === 'expenses' ? (
        <ExpensesTab
          trip={trip}
          participants={participants}
          expenses={expenses}
          onAddExpense={handleAddExpense}
          onUpdateExpense={handleUpdateExpense}
          onDeleteExpense={handleDeleteExpense}
        />
      ) : null}

      {!tripDataLoading && !tripDataError && activeTab === 'participants' ? (
        <ParticipantsTab
          participants={participants}
          onAddParticipant={handleAddParticipant}
          onRenameParticipant={handleRenameParticipant}
          onRemoveParticipant={handleRemoveParticipant}
        />
      ) : null}

      {!tripDataLoading && !tripDataError && activeTab === 'settlement' ? (
        <SettlementTab participants={participants} expenses={expenses} baseCurrency={trip.baseCurrency} />
      ) : null}

      {!tripDataLoading && !tripDataError && activeTab === 'export' ? (
        <ExportTab tripId={trip.id} tripName={trip.name} />
      ) : null}
    </PageShell>
  )
}



