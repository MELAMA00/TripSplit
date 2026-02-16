import { describe, expect, it } from 'vitest'
import { buildExpenseShares, equalSplit, validateCustomSplit, validatePercentSplit } from '../lib/split'
import type { Expense } from '../types'

describe('split helpers', () => {
  it('distributes equal split remainders to the first participants', () => {
    const shares = equalSplit(1000, ['a', 'b', 'c'])

    expect(shares).toEqual({
      a: 334,
      b: 333,
      c: 333,
    })
  })

  it('validates custom split total equals expense amount', () => {
    const result = validateCustomSplit(1200, ['a', 'b'], { a: 800, b: 300 })
    expect(result.valid).toBe(false)
  })

  it('accepts valid custom split', () => {
    const result = validateCustomSplit(1200, ['a', 'b'], { a: 800, b: 400 })
    expect(result.valid).toBe(true)
  })

  it('rounds percent split and distributes remaining cents deterministically', () => {
    const expense: Expense = {
      id: 'expense-1',
      tripId: 'trip-1',
      description: 'Taxi',
      amountCents: 100,
      currency: 'EUR',
      date: '2026-02-12',
      paidById: 'a',
      splitType: 'percent',
      includedParticipantIds: ['a', 'b', 'c'],
      percentSplits: {
        a: 33.33,
        b: 33.33,
        c: 33.34,
      },
    }

    const shares = buildExpenseShares(expense)

    expect(shares).toEqual({
      a: 33,
      b: 33,
      c: 34,
    })

    expect(shares.a + shares.b + shares.c).toBe(100)
  })

  it('rejects percent splits when sum is not 100', () => {
    const result = validatePercentSplit(['a', 'b'], { a: 40, b: 30 })
    expect(result.valid).toBe(false)
  })
})
