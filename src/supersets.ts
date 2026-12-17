import { newId } from './id.ts'
import type { LoggedExercise } from './types.ts'

export function supersetGroups(exercises: LoggedExercise[]) {
  const groups = new Map<string, LoggedExercise[]>()
  for (const ex of exercises) {
    if (!ex.supersetId) continue
    const members = groups.get(ex.supersetId)
    if (members) members.push(ex)
    else groups.set(ex.supersetId, [ex])
  }
  return groups
}

export function normalizeSupersets(exercises: LoggedExercise[]) {
  for (const ex of exercises) {
    if (ex.supersetWith && !ex.supersetId) {
      const partner = exercises.find(other => other.id === ex.supersetWith)
      if (partner && partner !== ex && !partner.supersetId && partner.supersetWith === ex.id) {
        // Stable across browsers that independently upgrade the same saved pair.
        ex.supersetId = partner.supersetId = 'pair-' + [ex.id, partner.id].sort()[0]
      }
    }
    delete ex.supersetWith
  }
  for (const members of supersetGroups(exercises).values()) {
    if (members.length === 1) delete members[0].supersetId
  }
}

export function leaveSuperset(exercises: LoggedExercise[], exercise: LoggedExercise) {
  if (!exercise.supersetId) return
  const remaining = exercises.filter(ex => ex.id !== exercise.id && ex.supersetId === exercise.supersetId)
  delete exercise.supersetId
  if (remaining.length === 1) delete remaining[0].supersetId
}

export function toggleSupersetMember(exercises: LoggedExercise[], exercise: LoggedExercise, other: LoggedExercise) {
  if (exercise.id === other.id) return
  if (other.supersetId && other.supersetId === exercise.supersetId) {
    leaveSuperset(exercises, other)
    return
  }
  if (exercise.supersetId && other.supersetId) return
  const group = exercise.supersetId ?? other.supersetId ?? newId()
  exercise.supersetId = other.supersetId = group
}
