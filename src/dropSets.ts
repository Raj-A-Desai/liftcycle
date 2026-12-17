import type { LoggedSet } from './types.ts'

export function isLinkedDrop(sets: LoggedSet[], index: number) {
  const set = sets[index], above = sets[index - 1]
  return !!(set?.dropFrom && above && !set.warmup && !above.warmup && set.dropFrom === above.id)
}

export function canLinkDrop(sets: LoggedSet[], index: number) {
  const set = sets[index], above = sets[index - 1]
  return !!(set && above && !set.warmup && !set.skipped && !above.warmup && !above.skipped)
}

// A removed or reclassified parent must never silently attach its drop to a different set.
export function cleanDropLinks(sets: LoggedSet[]) {
  sets.forEach((set, i) => {
    if (set.dropFrom && !isLinkedDrop(sets, i)) delete set.dropFrom
  })
}

export function setPositions(sets: LoggedSet[]) {
  let warmups = 0, working = 0, drop = 0
  return sets.map((set, i) => {
    if (set.warmup) return { number: ++warmups, drop: 0 }
    if (isLinkedDrop(sets, i)) return { number: working, drop: ++drop }
    drop = 0
    return { number: ++working, drop }
  })
}

// Each group is one working set, including any consecutive reductions in load.
export function workingSetGroups(sets: LoggedSet[]) {
  const groups: LoggedSet[][] = []
  sets.forEach((set, i) => {
    if (set.warmup) return
    if (isLinkedDrop(sets, i)) groups[groups.length - 1].push(set)
    else groups.push([set])
  })
  return groups
}
