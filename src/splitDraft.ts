import { newId } from './id.ts'
import { cycleOn, plannedSplit } from './planning.ts'
import { sessionSets } from './sessionTemplate.ts'
import { progression } from './workoutIntelligence.ts'
import { workoutDrafts } from './workoutDrafts.ts'
import { normalizeSupersets } from './supersets.ts'
import type { LiftCycleState, LoggedExercise, Split, Workout } from './types.ts'

// The initial local state has split names even before any exercises arrive.
// Only offer a split as a ready workout if its movements can actually be loaded.
export function availableSplits(state: LiftCycleState, date: string): Split[] {
  const scheduled = plannedSplit(state, date)
  const choices = [...(scheduled ? [scheduled] : []), ...(cycleOn(state, date)?.splits ?? []), ...state.plan.splits]
  const library = new Set(state.library.map(ex => ex.id))
  const ready = new Map<string, Split>()
  for (const split of choices) {
    if (ready.has(split.id)) continue
    const items = split.items.filter(item => library.has(item.exerciseId))
    if (items.length) ready.set(split.id, { ...split, items })
  }
  return [...ready.values()]
}

export function splitMovements(state: LiftCycleState, split: Split, date: string, unit: string) {
  const previous = state.history.filter(w => w.splitId === split.id && w.date <= date && w.status !== 'skipped' && w.exercises.length)
    .reverse().sort((a, b) => b.date.localeCompare(a.date))[0]
  const priorMovements = [...(previous?.exercises ?? [])]
  const movements = split.items.flatMap(item => {
    const ex = state.library.find(e => e.id === item.exerciseId)
    if (!ex) return []
    const movement: LoggedExercise = {
      id: newId(), exerciseId: ex.id, name: ex.name, equipment: item.equipment ?? ex.equipment,
      variation: ex.variation, loadMode: ex.loadMode, loadBasis: ex.loadBasis,
      unilateral: ex.unilateral, credits: { ...ex.credits }, sets: [],
    }
    const next = progression(ex, state.history, movement, unit, date)
    movement.sets = sessionSets(state.history, movement, unit, date, item.sets || 2, next.load, next.reps)
    const match = priorMovements.findIndex(prior => prior.exerciseId === movement.exerciseId &&
      prior.equipment === movement.equipment && prior.variation === movement.variation)
    if (match >= 0) movement.supersetId = priorMovements.splice(match, 1)[0].supersetId
    return [movement]
  })
  normalizeSupersets(movements)
  return movements
}

export function restoreSplit(state: LiftCycleState, draft: Workout) {
  if (!draft.splitId || draft.exercises.length || draft.repeatedFrom ||
    state.history.some(w => w.id === draft.id)) return
  const split = availableSplits(state, draft.date).find(s => s.id === draft.splitId)
  if (!split) return
  const cycle = cycleOn(state, draft.date)
  if (!draft.cycleId && cycle && cycle.splits.some(s => s.id === split.id)) {
    draft.cycleId = cycle.id
    draft.cycleName = cycle.name
    draft.unit = state.unit
    if (plannedSplit(state, draft.date)?.id === split.id &&
      !state.history.some(w => w.date === draft.date && w.kind !== 'freeform')) {
      draft.scheduledId = cycle.id + ':' + draft.date
      delete draft.kind
    }
  }
  draft.exercises = splitMovements(state, split, draft.date, draft.unit)
  // Two tabs can receive the same device-link event. Give both restores the
  // same row keys so an optimistic merge cannot double every exercise and set.
  for (const [i, ex] of draft.exercises.entries()) {
    ex.id = `${draft.id}-restored-${i}-${ex.exerciseId}`
    ex.sets.forEach((s, j) => {
      s.id = `${ex.id}-${j}`
      if (s.dropFrom) s.dropFrom = ex.sets[j - 1].id
    })
  }
}

// Upgrade only empty local placeholders created before the program was available.
// Never infer missing exercises in freeform, edited or already started sessions.
export function restoreUnloadedSplits(local: LiftCycleState, merged: LiftCycleState) {
  const placeholders = workoutDrafts(local).filter(w => w.splitId && !w.cycleId && !w.exercises.length &&
    !availableSplits(local, w.date).some(split => split.id === w.splitId))
  for (const placeholder of placeholders) {
    const draft = workoutDrafts(merged).find(w => w.id === placeholder.id)
    if (draft) restoreSplit(merged, draft)
  }
}
