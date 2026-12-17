import { isCompletedSession } from './metrics.ts'
import { shiftDay, weekFor } from './rhythm.ts'
import type { LoggedExercise, LoggedSet, Workout } from './types.ts'
import { exerciseHistory } from './workoutIntelligence.ts'
import { workingSetGroups } from './dropSets.ts'

const performed = (s: LoggedSet) =>
  s.done && !s.warmup && !s.skipped && Number.isFinite(s.reps) && s.reps > 0 &&
  Number.isFinite(s.weight) && s.weight >= 0
export const workSets = (ex: LoggedExercise) => ex.sets.filter(performed)

export function liftTotals(workout: Workout) {
  const sets = workout.exercises.flatMap(workSets)
  return {
    sets: workout.exercises.reduce((n, ex) => n + workingSetGroups(ex.sets).filter(group => group.some(performed)).length, 0),
    reps: sets.reduce((sum, set) => sum + set.reps, 0),
    // The entered load is authoritative. Never guess body weight or how many
    // implements were used, even if the exercise records weight per hand.
    volume: sets.reduce((sum, set) => sum + set.weight * set.reps, 0),
  }
}

export function loadLabel(weight: number, unit: string, mode: string) {
  return weight === 0 && mode === 'bodyweight' ? 'BW' : `${weight.toLocaleString()} ${unit}`
}

// The history array is append-ordered. A later workout on the same date
// must not retroactively change the records of an earlier workout.
export function priorWorkouts(history: Workout[], workout: Workout) {
  const position = history.findIndex(w => w.id === workout.id)
  return history.filter((w, index) => w.id !== workout.id && w.status !== 'skipped' &&
    (w.date < workout.date || (w.date === workout.date && (position < 0 || index < position))))
}

export function liftRecords(history: Workout[], workout: Workout, ex: LoggedExercise) {
  const past = exerciseHistory(priorWorkouts(history, workout), ex, workout.date)
    .filter(s => s.comparable && s.workout.unit === workout.unit)
    .flatMap(s => workSets(s.exercise))
  const bestByWeight = (sets: LoggedSet[]) => {
    const best = new Map<number, LoggedSet>()
    for (const set of sets) {
      if ((best.get(set.weight)?.reps ?? 0) < set.reps) best.set(set.weight, set)
    }
    return best
  }
  const best = bestByWeight(past)
  const heaviest = Math.max(0, ...best.keys())
  const current = bestByWeight(workSets(ex))
  const newLoad = Math.max(0, ...current.keys())
  return [...current.values()].flatMap(set => {
    const previous = best.get(set.weight)
    if (set.weight === 0 && ex.loadMode !== 'bodyweight') return []
    const load = loadLabel(set.weight, workout.unit, ex.loadMode)
    const label = `${load} × ${set.reps}`
    if (set.weight === newLoad && newLoad > heaviest && heaviest > 0) {
      return [{ setId: set.id, name: ex.name, title: 'Weight PR', label, prior: loadLabel(heaviest, workout.unit, ex.loadMode) }]
    }
    if (previous && set.reps > previous.reps) {
      return [{ setId: set.id, name: ex.name, title: 'Rep PR', label, prior: `${load} × ${previous.reps}` }]
    }
    return []
  })
}

const normalize = (text?: string) => text?.trim().toLowerCase() ?? ''
function lineup(workout: Workout) {
  return workout.exercises.flatMap(ex => {
    const sets = workSets(ex)
    if (!sets.length) return []
    return [JSON.stringify([ex.exerciseId, normalize(ex.equipment), normalize(ex.variation),
      ex.loadMode, ex.loadBasis, ex.unilateral, workingSetGroups(ex.sets).map(group => group.filter(performed).length).filter(Boolean),
      sets.filter(s => s.weight === 0).length])]
  }).sort().join('|')
}

export function workoutRecap(history: Workout[], workout: Workout) {
  const totals = liftTotals(workout)
  const key = lineup(workout)
  const similar = key ? priorWorkouts(history, workout).reverse()
    .filter(w => w.unit === workout.unit && lineup(w) === key)
    .sort((a,b) => b.date.localeCompare(a.date)) : []
  const metric = totals.volume > 0 ? 'volume' : 'reps'
  const values = similar.map(w => liftTotals(w)[metric])
  return {
    ...totals,
    records: workout.exercises.flatMap(ex => liftRecords(history, workout, ex)),
    comparison: values.length ? {
      metric, value: totals[metric], previous: values[0], date: similar[0].date,
      best: Math.max(...values),
    } : null,
  }
}

export function liftingWeek(history: Workout[], through: string, goal = 3) {
  const days = weekFor(through)
  const target = Math.max(1, Math.min(7, Math.round(goal) || 3))
  const logged = history.filter(w => w.date <= through && isCompletedSession(w))
  const weekCounts = new Map<string, number>()
  for (const session of logged) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(session.date) || !Number.isFinite(Date.parse(session.date))) continue
    const start = weekFor(session.date)[0]
    weekCounts.set(start, (weekCounts.get(start) ?? 0) + 1)
  }
  const count = weekCounts.get(days[0]) ?? 0
  // An in-progress week cannot break a run of completed goal weeks.
  let streak = count >= target ? 1 : 0
  let cursor = shiftDay(days[0], -7)
  while ((weekCounts.get(cursor) ?? 0) >= target) {
    streak++
    cursor = shiftDay(cursor, -7)
  }
  const byDay = days.map(date => ({
    date, sessions: logged.filter(w => w.date === date),
  }))
  const sets = byDay.flatMap(day => day.sessions).reduce((sum,w) => sum + liftTotals(w).sets, 0)
  return { target, count, streak, byDay, sets }
}
