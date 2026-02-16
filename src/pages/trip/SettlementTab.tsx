import { useMemo, useState } from 'react'
import {
  calculateBalancesForCurrency,
  currencyListFromExpenses,
  generateSettlementTransactions,
} from '../../lib/settlement'
import { centsToDecimalString } from '../../lib/money'
import type { Expense, Participant } from '../../types'

interface SettlementTabProps {
  participants: Participant[]
  expenses: Expense[]
  baseCurrency: string
}

function createSummaryLines(
  transactions: ReturnType<typeof generateSettlementTransactions>,
  participantById: Record<string, Participant>,
): string[] {
  return transactions.map((transaction) => {
    const fromName = participantById[transaction.fromId]?.name ?? transaction.fromId
    const toName = participantById[transaction.toId]?.name ?? transaction.toId
    return `${fromName} pays ${toName} ${centsToDecimalString(transaction.amountCents)} ${transaction.currency}`
  })
}

function formatMoney(cents: number, currency: string): string {
  return `${centsToDecimalString(Math.abs(cents))} ${currency}`
}

function asBarWidth(valueCents: number, maxCents: number): string {
  if (maxCents <= 0 || valueCents <= 0) {
    return '0%'
  }

  const raw = Math.round((valueCents / maxCents) * 100)
  const width = Math.min(100, Math.max(6, raw))
  return `${width}%`
}

export function SettlementTab({ participants, expenses, baseCurrency }: SettlementTabProps) {
  const currencies = useMemo(
    () => currencyListFromExpenses(expenses, baseCurrency),
    [expenses, baseCurrency],
  )
  const [selectedCurrency, setSelectedCurrency] = useState(currencies[0])
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle')

  const effectiveSelectedCurrency = currencies.includes(selectedCurrency)
    ? selectedCurrency
    : currencies[0]

  const participantById = useMemo(() => {
    return participants.reduce<Record<string, Participant>>((acc, participant) => {
      acc[participant.id] = participant
      return acc
    }, {})
  }, [participants])

  const balances = useMemo(
    () => calculateBalancesForCurrency(participants, expenses, effectiveSelectedCurrency),
    [participants, expenses, effectiveSelectedCurrency],
  )

  const totalExpenseCents = useMemo(() => {
    return expenses
      .filter((expense) => expense.currency === effectiveSelectedCurrency)
      .reduce((sum, expense) => sum + expense.amountCents, 0)
  }, [expenses, effectiveSelectedCurrency])

  const maxComparedAmountCents = useMemo(() => {
    return balances.reduce(
      (max, balance) => Math.max(max, balance.totalPaidCents, balance.totalOwedCents),
      0,
    )
  }, [balances])

  const transactions = useMemo(
    () => generateSettlementTransactions(balances, effectiveSelectedCurrency),
    [balances, effectiveSelectedCurrency],
  )

  const summaryLines = useMemo(
    () => createSummaryLines(transactions, participantById),
    [transactions, participantById],
  )

  const payerLines = useMemo(() => {
    return balances
      .filter((balance) => balance.netBalanceCents < 0)
      .sort((a, b) => Math.abs(b.netBalanceCents) - Math.abs(a.netBalanceCents))
      .map((balance) => {
        const participantName = participantById[balance.participantId]?.name ?? balance.participantId
        return {
          participantId: balance.participantId,
          text: `${participantName} pays ${formatMoney(balance.netBalanceCents, effectiveSelectedCurrency)}.`,
        }
      })
  }, [balances, participantById, effectiveSelectedCurrency])

  const receiverLines = useMemo(() => {
    return balances
      .filter((balance) => balance.netBalanceCents > 0)
      .sort((a, b) => b.netBalanceCents - a.netBalanceCents)
      .map((balance) => {
        const participantName = participantById[balance.participantId]?.name ?? balance.participantId
        return {
          participantId: balance.participantId,
          text: `${participantName} gets ${formatMoney(balance.netBalanceCents, effectiveSelectedCurrency)}.`,
        }
      })
  }, [balances, participantById, effectiveSelectedCurrency])

  const detailedBalanceRows = useMemo(() => {
    return balances
      .map((balance) => {
        const participantName = participantById[balance.participantId]?.name ?? balance.participantId
        const netAbsText = formatMoney(balance.netBalanceCents, effectiveSelectedCurrency)
        const resultText =
          balance.netBalanceCents > 0
            ? `Gets ${netAbsText}`
            : balance.netBalanceCents < 0
              ? `Pays ${netAbsText}`
              : 'Settled'
        const reasonText =
          balance.netBalanceCents > 0
            ? `Paid ${netAbsText} more than their share.`
            : balance.netBalanceCents < 0
              ? `Paid ${netAbsText} less than their share.`
              : 'Paid exactly their share.'
        const toneClass =
          balance.netBalanceCents > 0
            ? 'text-emerald-700'
            : balance.netBalanceCents < 0
              ? 'text-rose-700'
              : 'text-slate-700'

        return {
          participantId: balance.participantId,
          participantName,
          paidText: formatMoney(balance.totalPaidCents, effectiveSelectedCurrency),
          shareText: formatMoney(balance.totalOwedCents, effectiveSelectedCurrency),
          paidBarWidth: asBarWidth(balance.totalPaidCents, maxComparedAmountCents),
          shareBarWidth: asBarWidth(balance.totalOwedCents, maxComparedAmountCents),
          resultText,
          reasonText,
          toneClass,
          absNetCents: Math.abs(balance.netBalanceCents),
        }
      })
      .sort((a, b) => b.absNetCents - a.absNetCents)
  }, [balances, participantById, effectiveSelectedCurrency, maxComparedAmountCents])

  const handleCopySummary = async () => {
    if (summaryLines.length === 0) {
      return
    }

    try {
      await navigator.clipboard.writeText(summaryLines.join('\n'))
      setCopyState('copied')
    } catch {
      setCopyState('error')
    }

    window.setTimeout(() => setCopyState('idle'), 1600)
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Settlement</h2>
          <p className="text-sm text-slate-500">
            Choose a currency, then follow only the payment steps below.
          </p>
        </div>

        <label className="text-sm text-slate-700">
          Currency
          <select
            value={effectiveSelectedCurrency}
            onChange={(event) => setSelectedCurrency(event.target.value)}
            className="ml-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
          >
            {currencies.map((currencyCode) => (
              <option key={currencyCode} value={currencyCode}>
                {currencyCode}
              </option>
            ))}
          </select>
        </label>
      </div>

      {participants.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          Add participants to compute balances.
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">Quick summary</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-xs uppercase tracking-wide text-slate-500">Total spent</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {formatMoney(totalExpenseCents, effectiveSelectedCurrency)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-xs uppercase tracking-wide text-slate-500">Who pays</p>
              <p className="mt-1 text-sm font-semibold text-rose-700">{payerLines.length}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 sm:col-span-2 lg:col-span-1">
              <p className="text-xs uppercase tracking-wide text-slate-500">Who gets money</p>
              <p className="mt-1 text-sm font-semibold text-emerald-700">{receiverLines.length}</p>
            </div>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Who pays</p>
              {payerLines.length === 0 ? (
                <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  Nobody pays.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {payerLines.map((line) => (
                    <li
                      key={line.participantId}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
                    >
                      {line.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Who gets money</p>
              {receiverLines.length === 0 ? (
                <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  Nobody gets money.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {receiverLines.map((line) => (
                    <li
                      key={line.participantId}
                      className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
                    >
                      {line.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {participants.length > 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">Details with bars</h3>
          <p className="mt-1 text-xs text-slate-500">
            Blue bar is what each person paid. Gold bar is their share.
          </p>
          <ul className="mt-3 space-y-3">
            {detailedBalanceRows.map((row) => (
              <li key={row.participantId} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{row.participantName}</p>
                  <p className={`text-sm font-semibold ${row.toneClass}`}>{row.resultText}</p>
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-slate-500">Paid</p>
                    <p className="text-sm text-slate-900">{row.paidText}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Share</p>
                    <p className="text-sm text-slate-900">{row.shareText}</p>
                  </div>
                </div>

                <div className="mt-3 space-y-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-slate-500">Paid</p>
                    <div className="h-2 rounded-full bg-slate-200">
                      <div className="h-2 rounded-full bg-sky-500" style={{ width: row.paidBarWidth }} />
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-slate-500">Share</p>
                    <div className="h-2 rounded-full bg-slate-200">
                      <div className="h-2 rounded-full bg-amber-500" style={{ width: row.shareBarWidth }} />
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-xs text-slate-600">{row.reasonText}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Final steps (do this)</h3>
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            disabled={summaryLines.length === 0}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Copy final steps
          </button>
        </div>

        {summaryLines.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No one needs to pay anyone for this currency.</p>
        ) : (
          <ol className="mt-3 space-y-2">
            {summaryLines.map((line, index) => (
              <li
                key={`${index + 1}-${line}`}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
              >
                {index + 1}. {line}
              </li>
            ))}
          </ol>
        )}

        {copyState === 'copied' ? (
          <p className="mt-3 text-xs text-emerald-700">Summary copied.</p>
        ) : null}

        {copyState === 'error' ? (
          <p className="mt-3 text-xs text-rose-700">Unable to copy summary.</p>
        ) : null}
      </div>
    </section>
  )
}
