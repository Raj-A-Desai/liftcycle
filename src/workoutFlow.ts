import { newId } from './id.ts'
import { workSets } from './liftInsights.ts'
import { copySetSequence } from './sessionTemplate.ts'
import { workingSetGroups } from './dropSets.ts'
import { normalizeSupersets, supersetGroups } from './supersets.ts'
import type { LoggedExercise, LoggedSet, Workout } from './types.ts'

export function repeatSession(source: Workout, date: string): Workout | null {
  if (source.status === 'skipped') return null
  const included = source.exercises.filter(ex => workSets(ex).length)
  if (!included.length) return null
  const exercises = included.map(ex => {
    const { exerciseId, name, equipment, variation, loadMode, loadBasis, unilateral, supersetId } = ex
    const work = new Set(workSets(ex))
    return {
      id: newId(), exerciseId, name, equipment, variation, loadMode, loadBasis, unilateral,
      credits: { ...ex.credits }, supersetId,
      sets: copySetSequence(ex.sets.filter(s => work.has(s) || (s.warmup && s.done && !s.skipped))),
    }
  })
  normalizeSupersets(exercises)
  return {
    id: newId(), name: source.name, unit: source.unit, date, notes: '',
    kind: 'freeform', repeatedFrom: source.id,
    exercises,
  }
}

export const pendingWork = (s: LoggedSet) => !s.warmup && !s.skipped && !s.done

function nextInGroup(members: LoggedExercise[]) {
  let next: { exercise: LoggedExercise; round: number; started: boolean } | undefined
  for (const exercise of members) {
    const groups = workingSetGroups(exercise.sets)
    const round = groups.findIndex(group => group.some(pendingWork))
    if (round < 0) continue
    const started = groups[round].some(stage => stage.done)
    if (!next || round < next.round || (round === next.round && started && !next.started)) {
      next = { exercise, round, started }
    }
  }
  return next
}

export function firstPendingExercise(workout: Workout) {
  const groups = supersetGroups(workout.exercises)
  for (const exercise of workout.exercises) {
    const next = nextInGroup(groups.get(exercise.supersetId ?? '') ?? [exercise])
    if (next) return workout.exercises.indexOf(next.exercise)
  }
  return -1
}

// Rotate in workout order among movements due for the earliest unfinished round.
export function afterSet(workout: Workout, exercise: LoggedExercise, set: LoggedSet) {
  const stay = { next: -1, rest: false }
  if (set.skipped || !set.done || set.warmup) return stay
  const rounds = workingSetGroups(exercise.sets)
  const chain = rounds.find(group => group.some(s => s.id === set.id))
  if (!chain || chain.some(pendingWork)) return stay
  const straight = { next: -1, rest: workout.exercises.some(ex => ex.sets.some(pendingWork)) }
  if (!exercise.supersetId) return straight
  const members = workout.exercises.filter(ex => ex.supersetId === exercise.supersetId)
  const position = members.findIndex(ex => ex.id === exercise.id)
  const order = [...members.slice(position + 1), ...members.slice(0, position + 1)]
  const next = nextInGroup(order)
  if (!next) return straight
  return {
    next: next.exercise.id === exercise.id ? -1 : workout.exercises.indexOf(next.exercise),
    rest: next.round > rounds.indexOf(chain),
  }
}

export const restChoices = [0, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300]
export function restFor(preferences: Record<string, number> | undefined, id: string) {
  const seconds = preferences?.[id]
  return seconds !== undefined && restChoices.includes(seconds) ? seconds : 90
}
export function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,'0')}`
}
export interface Rest { workoutId: string; setId: string; started: number; until: number }
export function restRemaining(rest: Rest, now: number) {
  return Math.max(0, Math.ceil((rest.until - now) / 1000))
}
export function adjustRest(rest: Rest, now: number, delta: number) {
  return { ...rest, until: Math.max(now, Math.max(now, rest.until) + delta * 1000) }
}
