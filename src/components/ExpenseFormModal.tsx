import { useEffect, useMemo, useState } from 'react'
import { COMMON_CURRENCIES } from '../lib/constants'
import { todayAsIsoDate } from '../lib/date'
import { parseDecimalToCents, safeNumber } from '../lib/money'
import { buildExpenseShares, validateCustomSplit, validatePercentSplit } from '../lib/split'
import type { Expense, Participant, SplitType } from '../types'

interface ExpenseDraft extends Omit<Expense, 'id'> {
  id?: string
}

interface ExpenseFormModalProps {
  isOpen: boolean
  tripId: string
  baseCurrency: string
  participants: Participant[]
  currenciesInTrip: string[]
  initialExpense?: Expense
  onClose: () => void
  onSubmit: (expense: ExpenseDraft) => Promise<void>
}

function buildEqualPercentInputs(participantIds: string[]): Record<string, string> {
  if (participantIds.length === 0) {
    return {}
  }

  const baseShare = Math.floor(10000 / participantIds.length)
  const remainder = 10000 % participantIds.length

  return participantIds.reduce<Record<string, string>>((acc, participantId, index) => {
    const basisPoints = baseShare + (index < remainder ? 1 : 0)
    acc[participantId] = (basisPoints / 100).toFixed(2)
    return acc
  }, {})
}

function toInputAmount(cents: number): string {
  return (cents / 100).toFixed(2)
}

export function ExpenseFormModal({
  isOpen,
  tripId,
  baseCurrency,
  participants,
  currenciesInTrip,
  initialExpense,
  onClose,
  onSubmit,
}: ExpenseFormModalProps) {
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(baseCurrency)
  const [date, setDate] = useState(todayAsIsoDate())
  const [paidById, setPaidById] = useState('')
  const [includedParticipantIds, setIncludedParticipantIds] = useState<string[]>([])
  const [splitType, setSplitType] = useState<SplitType>('equal')
  const [customInputs, setCustomInputs] = useState<Record<string, string>>({})
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const currencyOptions = useMemo(() => {
    return [...new Set([baseCurrency, ...currenciesInTrip, ...COMMON_CURRENCIES])]
  }, [baseCurrency, currenciesInTrip])

  useEffect(() => {
    if (!isOpen) {
      return
    }

    if (initialExpense) {
      setDescription(initialExpense.description)
      setAmount(toInputAmount(initialExpense.amountCents))
      setCurrency(initialExpense.currency)
      setDate(initialExpense.date)
      setPaidById(initialExpense.paidById)
      setIncludedParticipantIds(initialExpense.includedParticipantIds)
      setSplitType(initialExpense.splitType)
      setCustomInputs(
        Object.fromEntries(
          initialExpense.includedParticipantIds.map((participantId) => [
            participantId,
            toInputAmount(initialExpense.customSplits?.[participantId] ?? 0),
          ]),
        ),
      )
      setPercentInputs(
        Object.fromEntries(
          initialExpense.includedParticipantIds.map((participantId) => [
            participantId,
            String(initialExpense.percentSplits?.[participantId] ?? 0),
          ]),
        ),
      )
    } else {
      const defaultIncludedIds = participants.map((participant) => participant.id)
      setDescription('')
      setAmount('')
      setCurrency(baseCurrency)
      setDate(todayAsIsoDate())
      setPaidById(participants[0]?.id ?? '')
      setIncludedParticipantIds(defaultIncludedIds)
      setSplitType('equal')
      setCustomInputs(Object.fromEntries(defaultIncludedIds.map((participantId) => [participantId, '0.00'])))
      setPercentInputs(buildEqualPercentInputs(defaultIncludedIds))
    }

    setError(null)
  }, [isOpen, initialExpense, participants, baseCurrency])

  useEffect(() => {
    if (!isOpen) {
      return
    }

    setCustomInputs((prev) => {
      const nextEntries = includedParticipantIds.map((participantId) => [
        participantId,
        prev[participantId] ?? '0.00',
      ])
      return Object.fromEntries(nextEntries)
    })

    setPercentInputs((prev) => {
      const nextEntries = includedParticipantIds.map((participantId) => [
        participantId,
        prev[participantId] ?? '0',
      ])
      return Object.fromEntries(nextEntries)
    })

    if (paidById && !participants.some((participant) => participant.id === paidById)) {
      setPaidById(participants[0]?.id ?? '')
    }
  }, [includedParticipantIds, isOpen, paidById, participants])

  if (!isOpen) {
    return null
  }

  const toggleIncluded = (participantId: string) => {
    setIncludedParticipantIds((prev) => {
      if (prev.includes(participantId)) {
        return prev.filter((id) => id !== participantId)
      }
      return [...prev, participantId]
    })
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (participants.length === 0) {
      setError('Add participants before adding expenses.')
      return
    }

    if (!description.trim()) {
      setError('Description is required.')
      return
    }

    const amountCents = parseDecimalToCents(amount)
    if (amountCents === null || amountCents <= 0) {
      setError('Amount must be a positive number with up to 2 decimals.')
      return
    }

    if (!currency) {
      setError('Currency is required.')
      return
    }

    if (!date) {
      setError('Date is required.')
      return
    }

    if (!paidById) {
      setError('Select who paid for this expense.')
      return
    }

    const uniqueIncludedParticipantIds = [...new Set(includedParticipantIds)]
    if (uniqueIncludedParticipantIds.length === 0) {
      setError('Select at least one included participant.')
      return
    }

    let customSplits: Record<string, number> | undefined
    let percentSplits: Record<string, number> | undefined

    if (splitType === 'custom') {
      customSplits = {}

      for (const participantId of uniqueIncludedParticipantIds) {
        const parsedCents = parseDecimalToCents(customInputs[participantId] ?? '')
        if (parsedCents === null) {
          setError('Custom amounts must be valid decimals with up to 2 decimals.')
          return
        }
        customSplits[participantId] = parsedCents
      }

      const validation = validateCustomSplit(amountCents, uniqueIncludedParticipantIds, customSplits)
      if (!validation.valid) {
        setError(validation.error)
        return
      }
    }

    if (splitType === 'percent') {
      percentSplits = {}

      for (const participantId of uniqueIncludedParticipantIds) {
        const parsedPercent = safeNumber(percentInputs[participantId] ?? '')
        if (parsedPercent === null) {
          setError('Percentages must be valid numbers.')
          return
        }

        percentSplits[participantId] = parsedPercent
      }

      const validation = validatePercentSplit(uniqueIncludedParticipantIds, percentSplits)
      if (!validation.valid) {
        setError(validation.error)
        return
      }
    }

    const draftExpense: ExpenseDraft = {
      id: initialExpense?.id,
      tripId,
      description: description.trim(),
      amountCents,
      currency,
      date,
      paidById,
      splitType,
      includedParticipantIds: uniqueIncludedParticipantIds,
      customSplits,
      percentSplits,
    }

    try {
      buildExpenseShares({
        ...draftExpense,
        id: draftExpense.id ?? 'temporary-id',
      })
    } catch (nextError) {
      if (nextError instanceof Error) {
        setError(nextError.message)
      } else {
        setError('Expense validation failed.')
      }
      return
    }

    setError(null)
    setSubmitting(true)

    try {
      await onSubmit(draftExpense)
      onClose()
    } catch (nextError) {
      if (nextError instanceof Error) {
        setError(nextError.message)
      } else {
        setError('Unable to save expense.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/55 px-4 py-6">
      <div className="mx-auto w-full max-w-2xl rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-semibold text-slate-900">
            {initialExpense ? 'Edit Expense' : 'Add Expense'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">Values are saved to your account and synced across sessions.</p>
        </div>

        <form className="space-y-5 px-5 py-5 sm:px-6" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-slate-700 sm:col-span-2">
              Description
              <input
                type="text"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                placeholder="Gasoline refill, dinner, parking"
                maxLength={120}
              />
            </label>

            <label className="text-sm text-slate-700">
              Amount
              <input
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                placeholder="0.00"
              />
            </label>

            <label className="text-sm text-slate-700">
              Currency
              <select
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
              >
                {currencyOptions.map((currencyCode) => (
                  <option key={currencyCode} value={currencyCode}>
                    {currencyCode}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-sm text-slate-700">
              Date
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
              />
            </label>

            <label className="text-sm text-slate-700">
              Paid by
              <select
                value={paidById}
                onChange={(event) => setPaidById(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
              >
                {participants.map((participant) => (
                  <option key={participant.id} value={participant.id}>
                    {participant.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-slate-700">Included participants</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {participants.map((participant) => (
                <label
                  key={participant.id}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={includedParticipantIds.includes(participant.id)}
                    onChange={() => toggleIncluded(participant.id)}
                    className="size-4 rounded border-slate-300 text-teal-600"
                  />
                  <span>{participant.name}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-slate-700">
              Split type
              <select
                value={splitType}
                onChange={(event) => setSplitType(event.target.value as SplitType)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
              >
                <option value="equal">Equal</option>
                <option value="custom">Custom amounts</option>
                <option value="percent">Percentages</option>
              </select>
            </label>
          </div>

          {splitType === 'custom' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {includedParticipantIds.map((participantId) => {
                const participant = participants.find((item) => item.id === participantId)
                if (!participant) {
                  return null
                }

                return (
                  <label key={participant.id} className="text-sm text-slate-700">
                    {participant.name} amount
                    <input
                      type="text"
                      inputMode="decimal"
                      value={customInputs[participant.id] ?? '0.00'}
                      onChange={(event) =>
                        setCustomInputs((prev) => ({ ...prev, [participant.id]: event.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                    />
                  </label>
                )
              })}
            </div>
          ) : null}

          {splitType === 'percent' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {includedParticipantIds.map((participantId) => {
                const participant = participants.find((item) => item.id === participantId)
                if (!participant) {
                  return null
                }

                return (
                  <label key={participant.id} className="text-sm text-slate-700">
                    {participant.name} %
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={percentInputs[participant.id] ?? '0'}
                      onChange={(event) =>
                        setPercentInputs((prev) => ({ ...prev, [participant.id]: event.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                    />
                  </label>
                )
              })}
            </div>
          ) : null}

          {error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
          ) : null}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Saving...' : initialExpense ? 'Save changes' : 'Add expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
