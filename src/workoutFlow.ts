import { newId } from './id.ts'
import { workSets } from './liftInsights.ts'
import { freshSet } from './sessionTemplate.ts'
import type { LoggedExercise, LoggedSet, Workout } from './types.ts'

export function repeatSession(source: Workout, date: string): Workout | null {
  if (source.status === 'skipped') return null
  const included = source.exercises.filter(ex => workSets(ex).length)
  if (!included.length) return null
  const ids = new Map(included.map(ex => [ex.id, newId()]))
  return {
    id: newId(), name: source.name, unit: source.unit, date, notes: '',
    kind: 'freeform', repeatedFrom: source.id,
    exercises: included.map(ex => {
      const { exerciseId, name, equipment, variation, loadMode, loadBasis, unilateral } = ex
      const work = new Set(workSets(ex))
      return {
        id: ids.get(ex.id)!, exerciseId, name, equipment, variation, loadMode, loadBasis, unilateral,
        credits: { ...ex.credits }, supersetWith: ex.supersetWith ? ids.get(ex.supersetWith) : undefined,
        sets: ex.sets.filter(s => work.has(s) || (s.warmup && s.done && !s.skipped))
          .map(s => freshSet(s.weight, s.reps, s.warmup)),
      }
    }),
  }
}

export function pairExercises(workout: Workout, exercise: LoggedExercise, otherId: string) {
  const partner = workout.exercises.find(e => e.id === otherId)
  if (otherId && (!partner || partner === exercise || (partner.supersetWith && partner.supersetWith !== exercise.id))) return
  const oldPartner = workout.exercises.find(e => e.id === exercise.supersetWith)
  if (oldPartner?.supersetWith === exercise.id) delete oldPartner.supersetWith
  delete exercise.supersetWith
  if (partner) {
    partner.supersetWith = exercise.id
    exercise.supersetWith = partner.id
  }
}

export const pendingWork = (s: LoggedSet) => !s.warmup && !s.skipped && !s.done

// A pair alternates working sets. Only the second movement in a round
// triggers rest. Uneven pairs finish like normal straight sets.
export function afterSet(workout: Workout, exercise: LoggedExercise, set: LoggedSet) {
  const stay = { next: -1, rest: false }
  if (set.skipped || !set.done || set.warmup) return stay
  const index = workout.exercises.findIndex(e => e.id === exercise.supersetWith && e.supersetWith === exercise.id)
  const partner = workout.exercises[index]
  if (partner?.sets.some(pendingWork)) {
    const rounds = (ex: LoggedExercise) => ex.sets.filter(s => !s.warmup && (s.done || s.skipped)).length
    return { next: index, rest: rounds(partner) >= rounds(exercise) }
  }
  return { next: -1, rest: workout.exercises.some(ex => ex.sets.some(pendingWork)) }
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
