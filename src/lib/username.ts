export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,30}$/

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase()
}

export function isValidUsername(username: string): boolean {
  return USERNAME_PATTERN.test(username.trim())
}
