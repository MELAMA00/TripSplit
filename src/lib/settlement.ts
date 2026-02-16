import { buildExpenseShares } from './split'
import type {
  Expense,
  Participant,
  ParticipantBalance,
  SettlementTransaction,
} from '../types'

interface SettlementNode {
  participantId: string
  amountCents: number
}

export function calculateBalancesForCurrency(
  participants: Participant[],
  expenses: Expense[],
  currency: string,
): ParticipantBalance[] {
  const balances = participants.reduce<Record<string, ParticipantBalance>>((acc, participant) => {
    acc[participant.id] = {
      participantId: participant.id,
      totalPaidCents: 0,
      totalOwedCents: 0,
      netBalanceCents: 0,
    }
    return acc
  }, {})

  const currencyExpenses = expenses.filter((expense) => expense.currency === currency)

  for (const expense of currencyExpenses) {
    const payerBalance = balances[expense.paidById]
    if (payerBalance) {
      payerBalance.totalPaidCents += expense.amountCents
    }

    const shares = buildExpenseShares(expense)
    for (const [participantId, owedCents] of Object.entries(shares)) {
      const participantBalance = balances[participantId]
      if (participantBalance) {
        participantBalance.totalOwedCents += owedCents
      }
    }
  }

  return participants.map((participant) => {
    const balance = balances[participant.id]
    balance.netBalanceCents = balance.totalPaidCents - balance.totalOwedCents
    return balance
  })
}

export function generateSettlementTransactions(
  balances: ParticipantBalance[],
  currency: string,
): SettlementTransaction[] {
  const creditors: SettlementNode[] = balances
    .filter((balance) => balance.netBalanceCents > 0)
    .map((balance) => ({
      participantId: balance.participantId,
      amountCents: balance.netBalanceCents,
    }))
    .sort((a, b) => b.amountCents - a.amountCents)

  const debtors: SettlementNode[] = balances
    .filter((balance) => balance.netBalanceCents < 0)
    .map((balance) => ({
      participantId: balance.participantId,
      amountCents: Math.abs(balance.netBalanceCents),
    }))
    .sort((a, b) => b.amountCents - a.amountCents)

  const transactions: SettlementTransaction[] = []

  let debtorIndex = 0
  let creditorIndex = 0

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex]
    const creditor = creditors[creditorIndex]

    const amountCents = Math.min(debtor.amountCents, creditor.amountCents)

    transactions.push({
      fromId: debtor.participantId,
      toId: creditor.participantId,
      amountCents,
      currency,
    })

    debtor.amountCents -= amountCents
    creditor.amountCents -= amountCents

    if (debtor.amountCents === 0) {
      debtorIndex += 1
    }

    if (creditor.amountCents === 0) {
      creditorIndex += 1
    }
  }

  return transactions
}

export function currencyListFromExpenses(expenses: Expense[], fallbackCurrency: string): string[] {
  const uniqueCurrencies = [...new Set(expenses.map((expense) => expense.currency))]
  if (uniqueCurrencies.length === 0) {
    return [fallbackCurrency]
  }
  return uniqueCurrencies
}
