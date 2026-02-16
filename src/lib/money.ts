export function parseDecimalToCents(value: string): number | null {
  const trimmed = value.trim()
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    return null
  }

  const [whole, fraction = ''] = trimmed.split('.')
  const normalizedFraction = fraction.padEnd(2, '0')

  return Number(whole) * 100 + Number(normalizedFraction)
}

export function centsToDecimalString(cents: number): string {
  return (cents / 100).toFixed(2)
}

export function formatSignedCents(cents: number, currency: string): string {
  const prefix = cents > 0 ? '+' : ''
  return `${prefix}${centsToDecimalString(cents)} ${currency}`
}

export function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100
}

export function safeNumber(value: string): number | null {
  if (value.trim() === '') {
    return null
  }

  const parsed = Number(value)
  if (Number.isNaN(parsed)) {
    return null
  }

  return parsed
}
