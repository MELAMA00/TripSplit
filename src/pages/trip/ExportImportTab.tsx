import { useState } from 'react'
import { useTripSplit } from '../../context/TripSplitContext'

interface ExportTabProps {
  tripId: string
  tripName: string
}

function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function ExportTab({ tripId, tripName }: ExportTabProps) {
  const { exportTripBundle, exportTripExpensesCsv } = useTripSplit()

  const [busyState, setBusyState] = useState<'idle' | 'json' | 'csv'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const handleExportJson = async () => {
    setBusyState('json')
    setError(null)
    setSuccessMessage(null)

    try {
      const bundle = await exportTripBundle(tripId)
      downloadFile(
        JSON.stringify(bundle, null, 2),
        `${tripName.replaceAll(/\s+/g, '-').toLowerCase()}-tripsplit.json`,
        'application/json',
      )
      setSuccessMessage('Group JSON exported successfully.')
    } catch {
      setError('Unable to export group JSON.')
    } finally {
      setBusyState('idle')
    }
  }

  const handleExportCsv = async () => {
    setBusyState('csv')
    setError(null)
    setSuccessMessage(null)

    try {
      const csvContent = await exportTripExpensesCsv(tripId)
      downloadFile(
        csvContent,
        `${tripName.replaceAll(/\s+/g, '-').toLowerCase()}-expenses.csv`,
        'text/csv;charset=utf-8',
      )
      setSuccessMessage('Expenses CSV exported successfully.')
    } catch {
      setError('Unable to export expenses CSV.')
    } finally {
      setBusyState('idle')
    }
  }

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Export</h2>
        <p className="mt-1 text-sm text-slate-500">
          Download your group data for backup or sharing. CSV includes all expenses.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void handleExportJson()}
            disabled={busyState !== 'idle'}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            {busyState === 'json' ? 'Exporting JSON...' : 'Export JSON'}
          </button>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={busyState !== 'idle'}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            {busyState === 'csv' ? 'Exporting CSV...' : 'Export CSV'}
          </button>
        </div>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      ) : null}

      {successMessage ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {successMessage}
        </p>
      ) : null}
    </section>
  )
}
