type Split={id:string,name:string}
type Cycle={id:string,previousCycleId?:string,effectiveFrom?:string,startDate:string,weeks:number,days:string[],splits:Split[]}
type State={activeCycleId:string|null,cycles:Cycle[],history:{date:string,kind?:string}[],trainingMoves?:{date:string,fromDate:string,splitId:string,cycleId:string}[]}
export function plannedName(state:State|undefined,date:string) {
  if (!state || state.history.some(w=>w.date===date && w.kind!=='freeform')) return null
  const move=state.trainingMoves?.find(m=>m.date===date)
  if (move) return state.cycles.find(c=>c.id===move.cycleId)?.splits.find(s=>s.id===move.splitId)?.name
  if (state.trainingMoves?.some(m=>m.fromDate===date)) return null
  let cycle=state.cycles.find(c=>c.id===state.activeCycleId)
  const seen=new Set<string>()
  while (cycle?.previousCycleId && date<(cycle.effectiveFrom||cycle.startDate)) {
    if (seen.has(cycle.id)) return null
    seen.add(cycle.id)
    const previous=cycle.previousCycleId
    cycle=state.cycles.find(c=>c.id===previous)
  }
  if (!cycle) return null
  const day=new Date(date+'T12:00:00Z')
  const elapsed=(day.getTime()-Date.parse(cycle.startDate+'T12:00:00Z'))/86400000
  if (elapsed<0 || elapsed>=cycle.weeks*7) return null
  const split=cycle.days[day.getUTCDay()]
  return cycle.splits.find(s=>s.id===split)?.name
}
