import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FirebaseError } from 'firebase/app'
import { ProfileModal } from '../components/ProfileModal'
import { PageShell } from '../components/PageShell'
import { useAuth } from '../context/AuthContext'
import { useTripSplit } from '../context/TripSplitContext'
import { COMMON_CURRENCIES, DEFAULT_CURRENCY } from '../lib/constants'
import { listAvailableAppUsers, type AvailableAppUser } from '../lib/appUserLookup'
import { createMeetingRequestsForInvitedUsers } from '../lib/meetingRequests'
import { getUserProfile, type UserProfile } from '../lib/userProfile'
import { normalizeUsername } from '../lib/username'
import type { Participant, Trip } from '../types'

function formatScheduledAt(value: string | undefined): string | null {
  if (!value) {
    return null
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return null
  }

  return date.toLocaleString()
}

function buildTripSubtitle(trip: Trip): string {
  const scheduledAtLabel = formatScheduledAt(trip.scheduledAt)
  const locationLabel = trip.location?.label

  if (trip.type === 'meeting') {
    const details = [scheduledAtLabel, locationLabel].filter((value): value is string => Boolean(value))
    if (details.length > 0) {
      return details.join(' - ')
    }
  }

  return `${trip.baseCurrency} - Created ${new Date(trip.createdAt).toLocaleDateString()}`
}

function initialsFromName(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) {
    return 'U'
  }

  const words = trimmed.split(/\s+/).slice(0, 2)
  const initials = words.map((word) => word[0]?.toUpperCase() ?? '').join('')
  return initials || 'U'
}

export function TripsPage() {
  const navigate = useNavigate()
  const { user, signOutUser } = useAuth()
  const { trips, loading, error, createTrip, deleteTrip, duplicateTrip, addParticipant } = useTripSplit()

  const [name, setName] = useState('')
  const [baseCurrency, setBaseCurrency] = useState(DEFAULT_CURRENCY)
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [meetingTitle, setMeetingTitle] = useState('')
  const [meetingDescription, setMeetingDescription] = useState('')
  const [meetingBaseCurrency, setMeetingBaseCurrency] = useState(DEFAULT_CURRENCY)
  const [meetingDateTime, setMeetingDateTime] = useState('')
  const [manualLocation, setManualLocation] = useState('')
  const [availableInviteUsers, setAvailableInviteUsers] = useState<AvailableAppUser[]>([])
  const [availableInviteUsersLoading, setAvailableInviteUsersLoading] = useState(false)
  const [availableInviteUsersError, setAvailableInviteUsersError] = useState<string | null>(null)
  const [inviteSearch, setInviteSearch] = useState('')
  const [selectedInviteUserIds, setSelectedInviteUserIds] = useState<string[]>([])
  const [meetingFormError, setMeetingFormError] = useState<string | null>(null)
  const [meetingSubmitting, setMeetingSubmitting] = useState(false)

  const [tripActionId, setTripActionId] = useState<string | null>(null)
  const [signingOut, setSigningOut] = useState(false)
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const currentUserId = user?.uid ?? null

  useEffect(() => {
    if (!currentUserId) {
      setProfile(null)
      setProfileLoading(false)
      return
    }
    const userId = currentUserId

    let cancelled = false

    async function loadProfile() {
      setProfileLoading(true)

      try {
        const nextProfile = await getUserProfile(userId)
        if (!cancelled) {
          setProfile(nextProfile)
        }
      } catch {
        if (!cancelled) {
          setProfile(null)
        }
      } finally {
        if (!cancelled) {
          setProfileLoading(false)
        }
      }
    }

    void loadProfile()

    return () => {
      cancelled = true
    }
  }, [currentUserId])

  useEffect(() => {
    if (!currentUserId) {
      setAvailableInviteUsers([])
      setAvailableInviteUsersError(null)
      setAvailableInviteUsersLoading(false)
      setSelectedInviteUserIds([])
      setInviteSearch('')
      return
    }

    let cancelled = false

    async function loadAvailableUsers() {
      setAvailableInviteUsersLoading(true)
      setAvailableInviteUsersError(null)

      try {
        const users = await listAvailableAppUsers()
        if (!cancelled) {
          setAvailableInviteUsers(users)
        }
      } catch (error) {
        if (!cancelled) {
          setAvailableInviteUsers([])
          if (error instanceof FirebaseError && error.code === 'permission-denied') {
            setAvailableInviteUsersError(
              'Permission denied for usernames list. Update Firestore rules, publish, then refresh.',
            )
          } else {
            setAvailableInviteUsersError(
              'Unable to load app users right now. Check Firestore rules for usernames read access, then refresh.',
            )
          }
        }
      } finally {
        if (!cancelled) {
          setAvailableInviteUsersLoading(false)
        }
      }
    }

    void loadAvailableUsers()

    return () => {
      cancelled = true
    }
  }, [currentUserId])

  const selectedInviteUsers = availableInviteUsers.filter((candidate) =>
    selectedInviteUserIds.includes(candidate.uid),
  )

  const inviteSearchValue = normalizeUsername(inviteSearch)
  const filteredInviteUsers = availableInviteUsers.filter((candidate) =>
    candidate.usernameNormalized.includes(inviteSearchValue),
  )

  const toggleInviteUser = (userId: string) => {
    setSelectedInviteUserIds((previous) =>
      previous.includes(userId)
        ? previous.filter((candidateId) => candidateId !== userId)
        : [...previous, userId],
    )
  }

  const profileLabel = profile?.username || user?.email || 'Profile'

  const handleCreateTrip = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!name.trim()) {
      setFormError('Group name is required.')
      return
    }

    setFormError(null)
    setSubmitting(true)

    try {
      const trip = await createTrip({
        name,
        baseCurrency,
        notes,
        type: 'group',
      })

      setName('')
      setNotes('')
      navigate(`/trip/${trip.id}`)
    } catch (nextError) {
      if (nextError instanceof Error && nextError.message.trim()) {
        setFormError(nextError.message)
      } else {
        setFormError('Unable to create group.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateMeeting = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!meetingTitle.trim()) {
      setMeetingFormError('Meeting title is required.')
      return
    }

    if (!meetingDescription.trim()) {
      setMeetingFormError('Meeting description is required.')
      return
    }

    if (!meetingDateTime) {
      setMeetingFormError('Meeting date and time are required.')
      return
    }

    const parsedMeetingDate = new Date(meetingDateTime)
    if (Number.isNaN(parsedMeetingDate.getTime())) {
      setMeetingFormError('Meeting date and time is invalid.')
      return
    }

    let resolvedInvitedUsers: Array<{ uid: string; username: string }> = selectedInviteUsers.map(
      (selectedUser) => ({
        uid: selectedUser.uid,
        username: selectedUser.username,
      }),
    )

    if (user) {
      resolvedInvitedUsers = resolvedInvitedUsers.filter((invitedUser) => invitedUser.uid !== user.uid)
    }

    const participantNames = new Set(
      resolvedInvitedUsers.map((invitedUser) => normalizeUsername(invitedUser.username)),
    )
    if (profile?.username?.trim()) {
      participantNames.add(profile.username.trim())
    } else if (user?.email?.trim()) {
      participantNames.add(user.email.trim().toLowerCase())
    }

    const participantNamesList = [...participantNames]

    if (!manualLocation.trim()) {
      setMeetingFormError('Enter a meeting location.')
      return
    }

    const location = {
      mode: 'manual' as const,
      label: manualLocation.trim(),
    }

    setMeetingFormError(null)
    setMeetingSubmitting(true)

    try {
      const meeting = await createTrip({
        name: meetingTitle,
        baseCurrency: meetingBaseCurrency,
        notes: meetingDescription,
        type: 'meeting',
        scheduledAt: parsedMeetingDate.toISOString(),
        location,
        invitedUsernames: resolvedInvitedUsers.map((invitedUser) =>
          normalizeUsername(invitedUser.username),
        ),
      })

      let createdParticipants: Participant[] = []
      if (participantNamesList.length > 0) {
        const participantResults = await Promise.allSettled(
          participantNamesList.map((participantName) => addParticipant(meeting.id, participantName)),
        )

        createdParticipants = participantResults.flatMap((result) =>
          result.status === 'fulfilled' ? [result.value] : [],
        )
      }

      let requestDeliveryFailed = false
      let requestDeliveryErrorCode: string | null = null
      if (resolvedInvitedUsers.length > 0 && user) {
        try {
          await createMeetingRequestsForInvitedUsers({
            inviterUserId: user.uid,
            inviterEmail: user.email ?? undefined,
            sourceTripId: meeting.id,
            invitedUsers: resolvedInvitedUsers,
            participantNames: participantNamesList,
            participantRecords: createdParticipants,
            expenseRecords: [],
            trip: meeting,
          })
        } catch (error) {
          requestDeliveryFailed = true
          requestDeliveryErrorCode =
            error instanceof FirebaseError ? error.code : 'unknown-error'
          console.error('Failed to create in-app meeting requests.', error)
        }
      }

      if (requestDeliveryFailed) {
        if (requestDeliveryErrorCode === 'permission-denied') {
          window.alert(
            'Meeting created, but invite delivery failed due Firestore permissions. Update Firestore rules to allow meetingRequests create/read.',
          )
        } else {
          window.alert(
            'Meeting created, but in-app requests could not be delivered right now. Ask invited users to refresh later.',
          )
        }
      }

      setMeetingTitle('')
      setMeetingDescription('')
      setMeetingDateTime('')
      setManualLocation('')
      setSelectedInviteUserIds([])
      setInviteSearch('')

      navigate(`/trip/${meeting.id}`)
    } catch (nextError) {
      if (nextError instanceof Error && nextError.message.trim()) {
        setMeetingFormError(nextError.message)
      } else {
        setMeetingFormError('Unable to organize meeting.')
      }
    } finally {
      setMeetingSubmitting(false)
    }
  }

  const handleDeleteTrip = async (tripId: string) => {
    const shouldDelete = window.confirm('Delete this item and all related data?')
    if (!shouldDelete) {
      return
    }

    setTripActionId(tripId)

    try {
      await deleteTrip(tripId)
    } finally {
      setTripActionId(null)
    }
  }

  const handleDuplicateTrip = async (tripId: string) => {
    setTripActionId(tripId)

    try {
      const duplicatedTrip = await duplicateTrip(tripId)
      navigate(`/trip/${duplicatedTrip.id}`)
    } finally {
      setTripActionId(null)
    }
  }

  const handleSignOut = async () => {
    setSigningOut(true)
    try {
      await signOutUser()
    } finally {
      setSigningOut(false)
    }
  }

  const headerActions = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setIsProfileModalOpen(true)}
        className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
      >
        {profile?.avatarDataUrl ? (
          <img
            src={profile.avatarDataUrl}
            alt="Profile avatar"
            className="size-6 rounded-full border border-slate-200 object-cover"
          />
        ) : (
          <span className="flex size-6 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-[10px] font-semibold text-slate-700">
            {initialsFromName(profileLabel)}
          </span>
        )}
        <span className="max-w-28 truncate">{profileLoading ? 'Profile...' : profileLabel}</span>
      </button>

      <button
        type="button"
        onClick={() => void handleSignOut()}
        disabled={signingOut}
        className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
      >
        {signingOut ? 'Signing out...' : 'Sign out'}
      </button>
    </div>
  )

  return (
    <PageShell
      title="Groups & meetings"
      subtitle={`Signed in as ${profile?.username || user?.email || 'your account'}. Organize meetings and split shared costs in one flow.`}
      actions={headerActions}
    >
      <section className="grid gap-4 xl:grid-cols-[420px,1fr]">
        <div className="space-y-4">
          <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Create a group</h2>
            <form className="mt-4 space-y-4" onSubmit={handleCreateTrip}>
              <label className="block text-sm text-slate-700">
                Group name
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                  placeholder="Friday dinner, road day, cinema date"
                  maxLength={80}
                />
              </label>

              <label className="block text-sm text-slate-700">
                Base currency
                <select
                  value={baseCurrency}
                  onChange={(event) => setBaseCurrency(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                >
                  {COMMON_CURRENCIES.map((currencyCode) => (
                    <option key={currencyCode} value={currencyCode}>
                      {currencyCode}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm text-slate-700">
                Notes (optional)
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  className="mt-1 h-24 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                  placeholder="Gas, food, parking, coffee, tickets..."
                  maxLength={400}
                />
              </label>

              {formError ? (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {formError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Creating group...' : 'Create group'}
              </button>
            </form>
          </article>

          <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Organize a meeting</h2>
            <form className="mt-4 space-y-4" onSubmit={handleCreateMeeting}>
              <label className="block text-sm text-slate-700">
                Meeting title
                <input
                  type="text"
                  value={meetingTitle}
                  onChange={(event) => setMeetingTitle(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                  placeholder="Project planning, family dinner"
                  maxLength={120}
                />
              </label>

              <label className="block text-sm text-slate-700">
                Description
                <textarea
                  value={meetingDescription}
                  onChange={(event) => setMeetingDescription(event.target.value)}
                  className="mt-1 h-24 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                  placeholder="What is this meeting about?"
                  maxLength={500}
                />
              </label>

              <label className="block text-sm text-slate-700">
                Date and time
                <input
                  type="datetime-local"
                  value={meetingDateTime}
                  onChange={(event) => setMeetingDateTime(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                />
              </label>

              <label className="block text-sm text-slate-700">
                Currency for shared expenses
                <select
                  value={meetingBaseCurrency}
                  onChange={(event) => setMeetingBaseCurrency(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                >
                  {COMMON_CURRENCIES.map((currencyCode) => (
                    <option key={currencyCode} value={currencyCode}>
                      {currencyCode}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm text-slate-700">
                Meeting location
                <input
                  type="text"
                  value={manualLocation}
                  onChange={(event) => setManualLocation(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                  placeholder="Office 21B, Main Street Cafe, Zoom"
                  maxLength={180}
                />
              </label>

              <label className="block text-sm text-slate-700">
                Request app users
                <input
                  type="text"
                  value={inviteSearch}
                  onChange={(event) => setInviteSearch(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
                  placeholder="Search by username"
                  maxLength={30}
                />
                <span className="mt-1 block text-xs text-slate-500">
                  Select users from the app list below.
                </span>
              </label>

              <div className="rounded-xl border border-slate-200 bg-slate-50">
                {availableInviteUsersLoading ? (
                  <p className="px-3 py-3 text-xs text-slate-500">Loading users...</p>
                ) : null}

                {!availableInviteUsersLoading && availableInviteUsersError ? (
                  <p className="px-3 py-3 text-xs text-rose-600">{availableInviteUsersError}</p>
                ) : null}

                {!availableInviteUsersLoading &&
                !availableInviteUsersError &&
                availableInviteUsers.length === 0 ? (
                  <p className="px-3 py-3 text-xs text-slate-500">
                    No users available yet. Each account must set a username in Profile first.
                  </p>
                ) : null}

                {!availableInviteUsersLoading &&
                !availableInviteUsersError &&
                availableInviteUsers.length > 0 &&
                filteredInviteUsers.length === 0 ? (
                  <p className="px-3 py-3 text-xs text-slate-500">No users match this search.</p>
                ) : null}

                {!availableInviteUsersLoading &&
                !availableInviteUsersError &&
                filteredInviteUsers.length > 0 ? (
                  <ul className="max-h-44 divide-y divide-slate-200 overflow-y-auto">
                    {filteredInviteUsers.map((candidate) => {
                      const isSelected = selectedInviteUserIds.includes(candidate.uid)
                      const isCurrentUser = candidate.uid === currentUserId

                      return (
                        <li key={candidate.uid}>
                          <button
                            type="button"
                            onClick={() => toggleInviteUser(candidate.uid)}
                            disabled={isCurrentUser}
                            className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition ${
                              isCurrentUser
                                ? 'cursor-not-allowed text-slate-400'
                                : isSelected
                                  ? 'bg-sky-100 text-sky-900'
                                  : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span>@{candidate.username}</span>
                            <span className="text-xs font-medium">
                              {isCurrentUser ? 'You' : isSelected ? 'Selected' : 'Select'}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                ) : null}
              </div>

              {selectedInviteUsers.length > 0 ? (
                <p className="text-xs text-slate-600">
                  Selected: {selectedInviteUsers.map((candidate) => `@${candidate.username}`).join(', ')}
                </p>
              ) : null}

              {meetingFormError ? (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {meetingFormError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={meetingSubmitting}
                className="w-full rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {meetingSubmitting ? 'Organizing meeting...' : 'Organize meeting'}
              </button>
            </form>
          </article>
        </div>

        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Your groups and meetings</h2>
          <p className="mt-1 text-sm text-slate-500">Your data is stored per account in Firebase.</p>

          {loading ? <p className="mt-6 text-sm text-slate-500">Loading items...</p> : null}
          {!loading && error ? (
            <p className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          ) : null}

          {!loading && !error && trips.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
              No items yet. Create a group or organize a meeting to split shared expenses.
            </div>
          ) : null}

          <ul className="mt-5 grid gap-3">
            {trips.map((trip) => {
              const isMeeting = trip.type === 'meeting'
              const itemTypeLabel = isMeeting ? 'Meeting' : 'Group'

              return (
                <li key={trip.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">{trip.name}</h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            isMeeting ? 'bg-sky-100 text-sky-800' : 'bg-teal-100 text-teal-800'
                          }`}
                        >
                          {itemTypeLabel}
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-slate-500">{buildTripSubtitle(trip)}</p>

                      {trip.notes ? (
                        <p className="mt-2 text-sm text-slate-600">
                          {isMeeting ? `Description: ${trip.notes}` : trip.notes}
                        </p>
                      ) : null}

                      {(trip.type === 'meeting' &&
                        ((trip.invitedUsernames && trip.invitedUsernames.length > 0) ||
                          (trip.invitedUserEmails && trip.invitedUserEmails.length > 0))) ? (
                        <p className="mt-2 text-xs text-slate-500">
                          Invited: {(trip.invitedUsernames ?? trip.invitedUserEmails ?? []).slice(0, 3).join(', ')}
                          {(trip.invitedUsernames ?? trip.invitedUserEmails ?? []).length > 3
                            ? ` +${(trip.invitedUsernames ?? trip.invitedUserEmails ?? []).length - 3} more`
                            : ''}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2 sm:justify-end">
                      <Link
                        to={`/trip/${trip.id}`}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                      >
                        Open
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleDuplicateTrip(trip.id)}
                        disabled={tripActionId === trip.id}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTrip(trip.id)}
                        disabled={tripActionId === trip.id}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </article>
      </section>

      {user ? (
        <ProfileModal
          isOpen={isProfileModalOpen}
          userId={user.uid}
          userEmail={user.email}
          onClose={() => setIsProfileModalOpen(false)}
          onSaved={setProfile}
        />
      ) : null}
    </PageShell>
  )
}

