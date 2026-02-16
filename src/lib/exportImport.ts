import { centsToDecimalString } from './money'
import type { Expense, Participant, Trip, TripExportBundle } from '../types'

function escapeCsvCell(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

export function buildTripExportBundle(
  trip: Trip,
  participants: Participant[],
  expenses: Expense[],
): TripExportBundle {
  return {
    version: 1,
    exportedAt: Date.now(),
    trip,
    participants,
    expenses,
  }
}

export function expensesToCsv(expenses: Expense[], participants: Participant[]): string {
  const participantById = participants.reduce<Record<string, Participant>>((acc, participant) => {
    acc[participant.id] = participant
    return acc
  }, {})

  const header = [
    'id',
    'description',
    'amount',
    'currency',
    'date',
    'paidBy',
    'includedParticipants',
    'splitType',
    'customSplits',
    'percentSplits',
  ]

  const rows = expenses
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((expense) => {
      const includedNames = expense.includedParticipantIds
        .map((participantId) => participantById[participantId]?.name ?? participantId)
        .join(' | ')

      return [
        expense.id,
        expense.description,
        centsToDecimalString(expense.amountCents),
        expense.currency,
        expense.date,
        participantById[expense.paidById]?.name ?? expense.paidById,
        includedNames,
        expense.splitType,
        expense.customSplits ? JSON.stringify(expense.customSplits) : '',
        expense.percentSplits ? JSON.stringify(expense.percentSplits) : '',
      ]
        .map((cell) => escapeCsvCell(String(cell)))
        .join(',')
    })

  return [header.join(','), ...rows].join('\n')
}
