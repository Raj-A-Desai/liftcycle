import type { LoggedExercise, Workout } from './types.ts'
import { exerciseHistory } from './workoutIntelligence.ts'
import { setPositions } from './dropSets.ts'

export function previousSetReference(history: Workout[], workout: Workout, exercise: LoggedExercise, index: number) {
  const current = exercise.sets[index]
  if (!current) return null
  const warmup = Boolean(current.warmup)
  const position = setPositions(exercise.sets)[index]
  const previous = exerciseHistory(history, exercise, workout.date, workout.id).find(session =>
    session.comparable && session.workout.unit === workout.unit &&
    session.exercise.sets.some(s => Boolean(s.warmup) === warmup && s.done && !s.skipped))
  if (!previous) return null
  const sets = previous.exercise.sets
  const slot = setPositions(sets).findIndex((p, i) =>
    Boolean(sets[i].warmup) === warmup && p.number === position.number && p.drop === position.drop)
  const set = sets[slot]
  // Do not shift a later set into a skipped/unfinished set's position.
  if (!set?.done || set.skipped) return null
  return { set, date: previous.workout.date }
}
