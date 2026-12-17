import type { LoggedExercise } from './types'
import { workingSetGroups } from './dropSets.ts'

export function actualExerciseSummary(exercise: LoggedExercise, unit: string) {
  const workSets = exercise.sets.filter(set => set.done && !set.warmup && !set.skipped)
  if (!workSets.length) return { work: 'No completed work sets', note: '' }

  const groups: Array<{ description: string; count: number }> = []
  for (const chain of workingSetGroups(exercise.sets)) {
    const description = chain.filter(s => s.done && !s.skipped).map(s =>
      (s.dropFrom ? 'drop ' : '') + s.reps + (s.weight > 0 ? ` · ${s.weight} ${unit}` : '')).join(' → ')
    if (!description) continue
    const last = groups.at(-1)
    if (last?.description === description) last.count++
    else groups.push({ description, count: 1 })
  }

  const work = groups.map(group => `${group.count} × ${group.description}`).join(' / ')

  const rirs = workSets.map(set => set.rir).filter((rir): rir is number => typeof rir === 'number')
  const note = rirs.length === workSets.length
    ? (Math.min(...rirs) === Math.max(...rirs) ? `RIR ${rirs[0]}` : `RIR ${Math.min(...rirs)}–${Math.max(...rirs)}`)
    : ''

  return { work, note }
}
