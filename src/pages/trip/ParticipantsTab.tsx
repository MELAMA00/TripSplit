import { useState } from 'react'
import type { Participant } from '../../types'

interface ParticipantsTabProps {
  participants: Participant[]
  onAddParticipant: (name: string) => Promise<void>
  onRenameParticipant: (participant: Participant) => Promise<void>
  onRemoveParticipant: (participantId: string) => Promise<void>
}

export function ParticipantsTab({
  participants,
  onAddParticipant,
  onRenameParticipant,
  onRemoveParticipant,
}: ParticipantsTabProps) {
  const [newName, setNewName] = useState('')
  const [editingParticipantId, setEditingParticipantId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleAdd = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!newName.trim()) {
      setError('Participant name is required.')
      return
    }

    setError(null)

    try {
      await onAddParticipant(newName)
      setNewName('')
    } catch {
      setError('Unable to add participant.')
    }
  }

  const beginEdit = (participant: Participant) => {
    setEditingParticipantId(participant.id)
    setEditingName(participant.name)
    setError(null)
  }

  const cancelEdit = () => {
    setEditingParticipantId(null)
    setEditingName('')
  }

  const saveEdit = async (participant: Participant) => {
    if (!editingName.trim()) {
      setError('Participant name cannot be empty.')
      return
    }

    try {
      await onRenameParticipant({ ...participant, name: editingName.trim() })
      cancelEdit()
    } catch {
      setError('Unable to update participant name.')
    }
  }

  const removeParticipant = async (participantId: string) => {
    const shouldDelete = window.confirm(
      'Remove this participant? Related expenses will be adjusted to equal split when needed.',
    )

    if (!shouldDelete) {
      return
    }

    try {
      await onRemoveParticipant(participantId)
    } catch {
      setError('Unable to remove participant.')
    }
  }

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Participants</h2>
        <p className="mt-1 text-sm text-slate-500">Manage the people included in this group.</p>

        <form className="mt-4 flex flex-col gap-3 sm:flex-row" onSubmit={handleAdd}>
          <input
            type="text"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="Participant name"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring"
            maxLength={80}
          />
          <button
            type="submit"
            className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-500"
          >
            Add participant
          </button>
        </form>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      ) : null}

      {participants.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          No participants yet. Add at least one to begin tracking expenses.
        </div>
      ) : (
        <ul className="grid gap-3">
          {participants.map((participant) => {
            const isEditing = editingParticipantId === participant.id

            return (
              <li
                key={participant.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                {isEditing ? (
                  <input
                    type="text"
                    value={editingName}
                    onChange={(event) => setEditingName(event.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none ring-teal-300 transition focus:ring sm:max-w-xs"
                    maxLength={80}
                  />
                ) : (
                  <p className="text-sm font-medium text-slate-900">{participant.name}</p>
                )}

                <div className="flex flex-wrap gap-2">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void saveEdit(participant)}
                        className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => beginEdit(participant)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                    >
                      Edit
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void removeParticipant(participant.id)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
                  >
                    Remove
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
