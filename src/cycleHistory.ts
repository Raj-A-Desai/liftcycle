import type { Cycle, LiftCycleState, Workout } from './types.ts'
import { dateKey, shiftDay } from './rhythm.ts'
import { cycleOn, plannedSplit } from './planning.ts'

export function cycleGroupId(state: Pick<LiftCycleState, 'cycles'>, cycle: Cycle): string {
  let current = cycle
  const seen = new Set<string>()
  while (!seen.has(current.id)) {
    seen.add(current.id)
    if (current.cycleGroupId) return current.cycleGroupId
    const previous = state.cycles.find(c => c.id === current.previousCycleId)
    // Legacy future-only editions kept the same start date.
    if (!previous || previous.startDate !== current.startDate) break
    current = previous
  }
  return current.id
}
export function cycleArchive(state: LiftCycleState) {
  const groups = new Map<string, Cycle[]>()
  for (const cycle of state.cycles) {
    const id = cycleGroupId(state, cycle)
    groups.set(id, [...(groups.get(id) || []), cycle])
  }
  return [...groups].map(([id, versions]) => ({
    id, versions, latest: versions.at(-1)!,
    start: versions.reduce((d,c)=>c.startDate<d?c.startDate:d,versions[0]!.startDate),
    end: versions.reduce((d,c)=>{const end=shiftDay(c.startDate,c.weeks*7-1);return end>d?end:d},versions[0]!.startDate),
  })).reverse()
}
export interface CycleDay {
  date: string; name: string; status: 'Completed' | 'Skipped' | 'In progress' | 'Not logged' | 'Planned'; workout?: Workout
}
export function cycleDays(state: LiftCycleState, groupId: string, today = dateKey()): CycleDay[] {
  const group = cycleArchive(state).find(g=>g.id===groupId)
  if (!group) return []
  const ids = new Set(group.versions.map(c=>c.id))
  const rows: CycleDay[] = []
  const added = new Set<string>()
  for (let date=group.start;date<=group.end;date=shiftDay(date,1)) {
    const edition = cycleOn(state,date)
    if (!edition || !ids.has(edition.id)) continue
    const split=plannedSplit(state,date)
    const records=state.history.filter(w=>w.date===date && w.kind!=='freeform' && (w.cycleId ? ids.has(w.cycleId) : Boolean(split)))
    const draft=[state.draft,...(state.pausedDrafts || [])].find(w=>w?.date===date && w.kind!=='freeform' && (w.cycleId ? ids.has(w.cycleId) : Boolean(split)))
    for (const workout of records) {
      rows.push({date,name:workout.name,status:workout.status==='skipped'?'Skipped':'Completed',workout});added.add(workout.id)
    }
    if (draft && !added.has(draft.id)) { rows.push({date,name:draft.name,status:'In progress',workout:draft});added.add(draft.id) }
    if (!records.length && !draft && split) rows.push({date,name:split.name,status:date<today?'Not logged':'Planned'})
  }
  // Keep explicitly linked records, even when a date was edited outside the plan.
  for (const workout of [...state.history,...(state.draft?[state.draft]:[]),...(state.pausedDrafts || [])]) {
    if (!workout.cycleId || !ids.has(workout.cycleId) || added.has(workout.id) || workout.kind==='freeform') continue
    const saved=state.history.some(w=>w.id===workout.id)
    rows.push({date:workout.date,name:workout.name,status:saved?(workout.status==='skipped'?'Skipped':'Completed'):'In progress',workout})
  }
  return rows.sort((a,b)=>a.date.localeCompare(b.date))
}
