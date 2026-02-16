export const DEFAULT_CURRENCY = 'USD'

export const COMMON_CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'MAD',
  'SAR',
  'AED',
  'INR',
  'JPY',
  'CAD',
  'AUD',
]

export const TAB_OPTIONS = ['expenses', 'participants', 'settlement', 'export'] as const

export type DashboardTab = (typeof TAB_OPTIONS)[number]
