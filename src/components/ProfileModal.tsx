import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import {
  UsernameAlreadyTakenError,
  UsernameValidationError,
  getUserProfile,
  saveUserProfile,
  type UserProfile,
} from '../lib/userProfile'

interface ProfileModalProps {
  isOpen: boolean
  userId: string
  userEmail?: string | null
  onClose: () => void
  onSaved: (profile: UserProfile) => void
}

const MAX_AVATAR_BYTES = 700_000

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Unable to read selected image.'))
      }
    }
    reader.onerror = () => reject(new Error('Unable to read selected image.'))
    reader.readAsDataURL(file)
  })
}

function initialsFromUsername(username: string): string {
  const trimmed = username.trim()
  if (!trimmed) {
    return 'U'
  }

  const words = trimmed.split(/\s+/).slice(0, 2)
  return words.map((word) => word[0]?.toUpperCase() ?? '').join('') || 'U'
}

export function ProfileModal({ isOpen, userId, userEmail, onClose, onSaved }: ProfileModalProps) {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [username, setUsername] = useState('')
  const [birthdayDate, setBirthdayDate] = useState('')
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | undefined>(undefined)
  const [removeAvatar, setRemoveAvatar] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) {
      return
    }

    let cancelled = false

    async function loadProfile() {
      setLoading(true)
      setError(null)
      setRemoveAvatar(false)

      try {
        const profile = await getUserProfile(userId)
        if (cancelled) {
          return
        }

        setUsername(profile?.username ?? '')
        setBirthdayDate(profile?.birthdayDate ?? '')
        setAvatarDataUrl(profile?.avatarDataUrl)
      } catch {
        if (!cancelled) {
          setError('Unable to load profile.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadProfile()

    return () => {
      cancelled = true
    }
  }, [isOpen, userId])

  const effectiveAvatarDataUrl = useMemo(
    () => (removeAvatar ? undefined : avatarDataUrl),
    [avatarDataUrl, removeAvatar],
  )

  if (!isOpen) {
    return null
  }

  const handlePickAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }

    if (!file.type.startsWith('image/')) {
      setError('Avatar must be an image.')
      return
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setError('Avatar image is too large. Use an image below 700 KB.')
      return
    }

    try {
      const nextDataUrl = await readFileAsDataUrl(file)
      setAvatarDataUrl(nextDataUrl)
      setRemoveAvatar(false)
      setError(null)
    } catch (nextError) {
      if (nextError instanceof Error) {
        setError(nextError.message)
      } else {
        setError('Unable to read selected avatar.')
      }
    }
  }

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!username.trim()) {
      setError('Username is required.')
      return
    }

    setSaving(true)
    setError(null)

    const nextAvatarData = removeAvatar ? null : avatarDataUrl

    try {
      await saveUserProfile(userId, {
        username: username.trim(),
        birthdayDate,
        avatarDataUrl: nextAvatarData,
      })

      const savedProfile: UserProfile = {
        username: username.trim(),
        birthdayDate,
        avatarDataUrl: nextAvatarData ?? undefined,
        updatedAt: Date.now(),
      }

      onSaved(savedProfile)
      onClose()
    } catch (nextError) {
      if (nextError instanceof UsernameAlreadyTakenError || nextError instanceof UsernameValidationError) {
        setError(nextError.message)
      } else {
        setError('Unable to save profile changes.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/55 px-4 py-6">
      <div className="mx-auto w-full max-w-xl rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-semibold text-slate-900">Profile settings</h2>
          <p className="mt-1 text-sm text-slate-500">Update your avatar, username, and birthday date.</p>
        </div>

        {loading ? (
          <div className="px-5 py-8 text-sm text-slate-600 sm:px-6">Loading profile...</div>
        ) : (
          <form className="space-y-5 px-5 py-5 sm:px-6" onSubmit={handleSave}>
            <div className="flex items-center gap-4">
              {effectiveAvatarDataUrl ? (
                <img
                  src={effectiveAvatarDataUrl}
                  alt="Avatar preview"
                  className="size-16 rounded-full border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex size-16 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-sm font-semibold text-slate-700">
                  {initialsFromUsername(username)}
                </div>
              )}

              <div className="space-y-2">
                <label className="inline-flex cursor-pointer items-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50">
                  Choose avatar
                  <input type="file" accept="image/*" className="hidden" onChange={(event) => void handlePickAvatar(event)} />
                </label>
                <button
                  type="button"
                  onClick={() => setRemoveAvatar(true)}
                  className="block text-xs font-medium text-rose-700 hover:underline"
                >
                  Remove avatar
                </button>
              </div>
            </div>

            <label className="block text-sm text-slate-700">
              Username
              <input
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                placeholder="your_username"
                maxLength={30}
              />
              <span className="mt-1 block text-xs text-slate-500">
                3-30 chars, letters/numbers/underscore only.
              </span>
            </label>

            <label className="block text-sm text-slate-700">
              Birthday date
              <input
                type="date"
                value={birthdayDate}
                onChange={(event) => setBirthdayDate(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
              />
            </label>

            <label className="block text-sm text-slate-500">
              Email
              <input
                type="text"
                value={userEmail ?? ''}
                readOnly
                className="mt-1 w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
              />
            </label>

            {error ? (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {error}
              </p>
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
                disabled={saving}
                className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save profile'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
