import type { LoggedExercise, LoggedSet, Workout } from './types.ts'
import { exerciseHistory } from './workoutIntelligence.ts'
import { newId } from './id.ts'
import { isLinkedDrop } from './dropSets.ts'

export function previousWarmups(history: Workout[], exercise: LoggedExercise, unit: string, date: string, excludeId?: string) {
  const previous = exerciseHistory(history, exercise, date, excludeId).find(s => s.comparable && s.workout.unit === unit && s.exercise.sets.some(s => s.warmup && s.done && !s.skipped))
  return (previous?.exercise.sets ?? []).filter(s => s.warmup && s.done && !s.skipped)
}
export function freshSet(weight: number, reps: number, warmup = false): LoggedSet {
  return { id: newId(), weight, reps, warmup, rir: null, done: false, skipped: false }
}

// Link only stages whose actual parent is also present in the copied sequence.
export function copySetSequence(sets: LoggedSet[]) {
  const copies: LoggedSet[] = []
  sets.forEach((set, i) => {
    const copy = freshSet(set.weight, set.reps, set.warmup)
    if (isLinkedDrop(sets, i)) copy.dropFrom = copies[i - 1].id
    copies.push(copy)
  })
  return copies
}

export function sessionSets(history: Workout[], exercise: LoggedExercise, unit: string, date: string, count: number, load: number, reps: number): LoggedSet[] {
  const previous = exerciseHistory(history, exercise, date).find(s => s.comparable && s.workout.unit === unit && s.exercise.sets.some(s => !s.warmup && s.done && !s.skipped))
  const working = (previous?.exercise.sets ?? []).filter(s => !s.warmup && s.done && !s.skipped)
  const bases = working.filter((_, i) => !isLinkedDrop(working, i))
  const repeatSets = new Set(bases.map(s => s.weight)).size > 1 || bases.some(s => !Number.isFinite(s.rir))
  const copies = copySetSequence(working)
  if (!repeatSets) {
    copies.forEach((set, i) => {
      if (!working[i].dropFrom) { set.weight = load; set.reps = reps }
    })
  }
  return [
    ...previousWarmups(history, exercise, unit, date).map(s => freshSet(s.weight, s.reps, true)),
    ...copies,
    ...Array.from({ length: Math.max(0, count - bases.length) }, () => freshSet(load, reps)),
  ]
}

export function changeSetWeight(sets: LoggedSet[], index: number, weight: number) {
  const edited = sets[index]
  if (!edited || edited.skipped || !Number.isFinite(weight) || weight < 0) return
  edited.weight = weight
  if (edited.dropFrom) return
  for (const following of sets.slice(index + 1)) {
    if (!following.dropFrom && !following.done && !following.skipped && following.warmup === edited.warmup) following.weight = weight
  }
}
