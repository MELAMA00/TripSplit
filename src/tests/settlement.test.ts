import { describe, expect, it } from 'vitest'
import { calculateBalancesForCurrency, generateSettlementTransactions } from '../lib/settlement'
import type { Expense, Participant } from '../types'

const participants: Participant[] = [
  { id: 'a', tripId: 'trip-1', name: 'Ahmed' },
  { id: 'b', tripId: 'trip-1', name: 'Sarah' },
  { id: 'c', tripId: 'trip-1', name: 'Maya' },
]

const expenses: Expense[] = [
  {
    id: 'expense-1',
    tripId: 'trip-1',
    description: 'Hotel',
    amountCents: 900,
    currency: 'EUR',
    date: '2026-02-10',
    paidById: 'a',
    splitType: 'equal',
    includedParticipantIds: ['a', 'b', 'c'],
  },
  {
    id: 'expense-2',
    tripId: 'trip-1',
    description: 'Dinner',
    amountCents: 300,
    currency: 'EUR',
    date: '2026-02-11',
    paidById: 'b',
    splitType: 'equal',
    includedParticipantIds: ['b', 'c'],
  },
  {
    id: 'expense-3',
    tripId: 'trip-1',
    description: 'Museum',
    amountCents: 600,
    currency: 'USD',
    date: '2026-02-11',
    paidById: 'c',
    splitType: 'equal',
    includedParticipantIds: ['a', 'c'],
  },
]

describe('settlement', () => {
  it('computes balances by selected currency only', () => {
    const eurBalances = calculateBalancesForCurrency(participants, expenses, 'EUR')

    expect(eurBalances).toEqual([
      {
        participantId: 'a',
        totalPaidCents: 900,
        totalOwedCents: 300,
        netBalanceCents: 600,
      },
      {
        participantId: 'b',
        totalPaidCents: 300,
        totalOwedCents: 450,
        netBalanceCents: -150,
      },
      {
        participantId: 'c',
        totalPaidCents: 0,
        totalOwedCents: 450,
        netBalanceCents: -450,
      },
    ])
  })

  it('generates deterministic greedy settlement transactions', () => {
    const eurBalances = calculateBalancesForCurrency(participants, expenses, 'EUR')
    const transactions = generateSettlementTransactions(eurBalances, 'EUR')

    expect(transactions).toEqual([
      { fromId: 'c', toId: 'a', amountCents: 450, currency: 'EUR' },
      { fromId: 'b', toId: 'a', amountCents: 150, currency: 'EUR' },
    ])
  })
})
