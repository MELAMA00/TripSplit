import type { Expense } from '../types'

export type SplitValidation =
  | { valid: true }
  | { valid: false; error: string }

const PERCENT_SUM_TOLERANCE = 1e-6

function uniqueParticipantIds(participantIds: string[]): string[] {
  return [...new Set(participantIds)]
}

export function equalSplit(amountCents: number, participantIds: string[]): Record<string, number> {
  const included = uniqueParticipantIds(participantIds)
  if (included.length === 0) {
    throw new Error('Equal split requires at least one participant.')
  }

  const baseShare = Math.floor(amountCents / included.length)
  const remainder = amountCents % included.length

  return included.reduce<Record<string, number>>((acc, participantId, index) => {
    acc[participantId] = baseShare + (index < remainder ? 1 : 0)
    return acc
  }, {})
}

export function validateCustomSplit(
  amountCents: number,
  participantIds: string[],
  customSplits?: Record<string, number>,
): SplitValidation {
  const included = uniqueParticipantIds(participantIds)
  if (included.length === 0) {
    return { valid: false, error: 'Custom split requires at least one participant.' }
  }

  if (!customSplits) {
    return { valid: false, error: 'Custom split values are required.' }
  }

  let total = 0

  for (const participantId of included) {
    const value = customSplits[participantId]
    if (value === undefined) {
      return { valid: false, error: `Missing custom amount for participant ${participantId}.` }
    }

    if (!Number.isInteger(value) || value < 0) {
      return { valid: false, error: 'Custom split amounts must be non-negative cents.' }
    }

    total += value
  }

  if (total !== amountCents) {
    return {
      valid: false,
      error: `Custom split total (${total}) must equal expense amount (${amountCents}).`,
    }
  }

  return { valid: true }
}

export function validatePercentSplit(
  participantIds: string[],
  percentSplits?: Record<string, number>,
): SplitValidation {
  const included = uniqueParticipantIds(participantIds)
  if (included.length === 0) {
    return { valid: false, error: 'Percent split requires at least one participant.' }
  }

  if (!percentSplits) {
    return { valid: false, error: 'Percent split values are required.' }
  }

  let totalPercent = 0

  for (const participantId of included) {
    const value = percentSplits[participantId]
    if (value === undefined) {
      return { valid: false, error: `Missing percentage for participant ${participantId}.` }
    }

    if (!Number.isFinite(value) || value < 0) {
      return { valid: false, error: 'Percentages must be non-negative numbers.' }
    }

    totalPercent += value
  }

  if (Math.abs(totalPercent - 100) > PERCENT_SUM_TOLERANCE) {
    return {
      valid: false,
      error: `Percent split total (${totalPercent}) must equal 100.`,
    }
  }

  return { valid: true }
}

export function percentSplit(
  amountCents: number,
  participantIds: string[],
  percentSplits: Record<string, number>,
): Record<string, number> {
  const included = uniqueParticipantIds(participantIds)

  const rows = included.map((participantId, index) => {
    const raw = (amountCents * percentSplits[participantId]) / 100
    const floored = Math.floor(raw)

    return {
      participantId,
      index,
      floored,
      fraction: raw - floored,
    }
  })

  let allocated = rows.reduce((sum, row) => sum + row.floored, 0)
  const remainder = amountCents - allocated

  if (remainder > 0) {
    const sorted = [...rows].sort((a, b) => {
      if (b.fraction !== a.fraction) {
        return b.fraction - a.fraction
      }
      return a.index - b.index
    })

    for (let i = 0; i < remainder; i += 1) {
      sorted[i % sorted.length].floored += 1
      allocated += 1
    }
  } else if (remainder < 0) {
    const sorted = [...rows].sort((a, b) => {
      if (a.fraction !== b.fraction) {
        return a.fraction - b.fraction
      }
      return a.index - b.index
    })

    for (let i = 0; i < Math.abs(remainder); i += 1) {
      sorted[i % sorted.length].floored -= 1
      allocated -= 1
    }
  }

  if (allocated !== amountCents) {
    throw new Error('Percent split failed to allocate the total amount.')
  }

  return rows.reduce<Record<string, number>>((acc, row) => {
    acc[row.participantId] = row.floored
    return acc
  }, {})
}

export function buildExpenseShares(expense: Expense): Record<string, number> {
  const included = uniqueParticipantIds(expense.includedParticipantIds)
  if (included.length === 0) {
    throw new Error('Expense must include at least one participant.')
  }

  switch (expense.splitType) {
    case 'equal':
      return equalSplit(expense.amountCents, included)
    case 'custom': {
      const validation = validateCustomSplit(
        expense.amountCents,
        included,
        expense.customSplits,
      )
      if (!validation.valid) {
        throw new Error(validation.error)
      }

      return included.reduce<Record<string, number>>((acc, participantId) => {
        acc[participantId] = expense.customSplits?.[participantId] ?? 0
        return acc
      }, {})
    }
    case 'percent': {
      const validation = validatePercentSplit(included, expense.percentSplits)
      if (!validation.valid) {
        throw new Error(validation.error)
      }

      return percentSplit(expense.amountCents, included, expense.percentSplits ?? {})
    }
    default:
      throw new Error('Unsupported split type.')
  }
}

