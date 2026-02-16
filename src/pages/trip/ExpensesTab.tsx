import { useMemo, useState } from 'react'
import { ExpenseFormModal } from '../../components/ExpenseFormModal'
import { centsToDecimalString } from '../../lib/money'
import type { Expense, Participant, Trip } from '../../types'

interface ExpensesTabProps {
  trip: Trip
  participants: Participant[]
  expenses: Expense[]
  onAddExpense: (expense: Omit<Expense, 'id'>) => Promise<void>
  onUpdateExpense: (expense: Expense) => Promise<void>
  onDeleteExpense: (expenseId: string) => Promise<void>
}

export function ExpensesTab({
  trip,
  participants,
  expenses,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
}: ExpensesTabProps) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState<Expense | undefined>(undefined)
  const [actionError, setActionError] = useState<string | null>(null)

  const participantById = useMemo(() => {
    return participants.reduce<Record<string, Participant>>((acc, participant) => {
      acc[participant.id] = participant
      return acc
    }, {})
  }, [participants])

  const currenciesInTrip = useMemo(() => {
    return [...new Set(expenses.map((expense) => expense.currency))]
  }, [expenses])

  const openCreateModal = () => {
    setEditingExpense(undefined)
    setIsModalOpen(true)
  }

  const openEditModal = (expense: Expense) => {
    setEditingExpense(expense)
    setIsModalOpen(true)
  }

  const closeModal = () => {
    setIsModalOpen(false)
    setEditingExpense(undefined)
    setActionError(null)
  }

  const handleSaveExpense = async (expenseDraft: Omit<Expense, 'id'> & { id?: string }) => {
    if (expenseDraft.id) {
      await onUpdateExpense({ ...expenseDraft, id: expenseDraft.id })
      return
    }

    await onAddExpense(expenseDraft)
  }

  const handleDeleteExpense = async (expenseId: string) => {
    const shouldDelete = window.confirm('Delete this expense?')
    if (!shouldDelete) {
      return
    }

    try {
      await onDeleteExpense(expenseId)
    } catch {
      setActionError('Unable to delete expense.')
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Expenses</h2>
          <p className="text-sm text-slate-500">Track shared costs like gas, food, tickets, and rides.</p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          disabled={participants.length === 0}
          className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Add expense
        </button>
      </div>

      {participants.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-sm text-slate-500">
          Add at least one participant before adding expenses.
        </div>
      ) : null}

      {actionError ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{actionError}</p>
      ) : null}

      {expenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          No expenses yet. Start by adding your first shared cost.
        </div>
      ) : (
        <ul className="grid gap-3">
          {expenses.map((expense) => (
            <li key={expense.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{expense.description}</h3>
                  <p className="mt-1 text-sm text-slate-600">
                    {centsToDecimalString(expense.amountCents)} {expense.currency} • Paid by{' '}
                    {participantById[expense.paidById]?.name ?? 'Unknown'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {expense.date} • Split: {expense.splitType} • Included:{' '}
                    {expense.includedParticipantIds
                      .map((participantId) => participantById[participantId]?.name ?? participantId)
                      .join(', ')}
                  </p>
                </div>
                <div className="flex gap-2 sm:flex-col">
                  <button
                    type="button"
                    onClick={() => openEditModal(expense)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteExpense(expense.id)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ExpenseFormModal
        isOpen={isModalOpen}
        tripId={trip.id}
        baseCurrency={trip.baseCurrency}
        participants={participants}
        currenciesInTrip={currenciesInTrip}
        initialExpense={editingExpense}
        onClose={closeModal}
        onSubmit={handleSaveExpense}
      />
    </section>
  )
}
