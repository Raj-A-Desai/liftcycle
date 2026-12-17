import test from 'node:test'
import assert from 'node:assert/strict'
import { liftingWeek, liftTotals, liftRecords, workoutRecap } from '../src/liftInsights.ts'
import { afterSet, adjustRest, clock, pairExercises, repeatSession, restFor, restRemaining } from '../src/workoutFlow.ts'
import { previousSetReference } from '../src/setReference.ts'
import { completeWorkout } from '../src/workoutDrafts.ts'

const set = (id,weight=50,reps=8,patch={}) => ({id,weight,reps,warmup:false,rir:2,done:true,skipped:false,...patch})
const exercise = (id,sets,patch={}) => ({
  id,exerciseId:id,name:id,equipment:'Kettlebell',variation:'Flat',loadMode:'external',
  loadBasis:'total',unilateral:false,credits:{Back:1,Biceps:0.5},sets,...patch,
})
const workout = (id,date,exercises,patch={}) => ({id,date,name:'Test',unit:'lb',status:'completed',notes:'',exercises,...patch})
const previous = workout('before','2026-12-09',[exercise('lift',[set('a')])])
const current = workout('now','2026-12-16',[exercise('lift',[set('b',50,9)])])
const idle = i => set(String(i),30,5,{done:false,rir:null})

test('a first working set establishes a baseline, never a PR',()=>{
  const result = workoutRecap([current],current)
  assert.deepEqual(result.records,[])
  assert.equal(result.comparison,null)
})

test('working volume counts entered weights once, excludes skipped sets and warmups, and keeps bodyweight reps',()=>{
  const w = workout('mixed','2026-12-16',[
    exercise('one',[set('1',17.5,6),set('2',100,10,{warmup:true}),idle(3),set('4',99,13,{skipped:true})],{loadBasis:'per-hand'}),
    exercise('body',[set('5',0,15)],{loadMode:'bodyweight'}),
  ])
  assert.deepEqual(liftTotals(w),{volume:105,sets:2,reps:21})
})

test('rep PRs only credit the best set at an existing load and compare to all prior matching sessions',()=>{
  const w = structuredClone(current)
  w.exercises[0].sets.push(set('new',50,11),set('equal',50,11),set('warm',80,100,{warmup:true}),idle(4),set('lighter',40,20))
  const best = workout('best','2026-12-01',[exercise('lift',[set('old',50,10)])])
  const records = liftRecords([best,previous,w],w,w.exercises[0])
  assert.equal(records.length,1)
  assert.deepEqual(records[0],{setId:'new',name:'lift',title:'Rep PR',label:'50 lb × 11',prior:'50 lb × 10'})
  assert.equal(workoutRecap([best,previous],current).records.length,0)
  assert.equal(workoutRecap([previous],w).comparison,null)
})

test('weight PRs exclude mismatched settings, incomplete work, later sessions and skipped workouts',()=>{
  const w=workout('new','2026-12-16',[exercise('lift',[set('new',55,6)])])
  const invalid=[
    ...[{equipment:'Cable'},{variation:'Incline'},{loadMode:'weighted'},{loadBasis:'per-hand'},{unilateral:true}]
      .map((patch,i)=>workout('variant'+i,'2026-12-10',[exercise('lift',[set('alt',80,15)],patch)])),
    {...previous,id:'different-unit',unit:'kg'},{...previous,id:'skip',status:'skipped'},
    {...previous,id:'future',date:'2026-12-20'},
    workout('unlogged','2026-12-08',[exercise('lift',[idle(0),set('warm',100,5,{warmup:true}),set('skip',100,5,{skipped:true})])]),
  ]
  assert.deepEqual(workoutRecap(invalid,w).records,[])
  assert.equal(workoutRecap(invalid,w).comparison,null)
  const result=workoutRecap([...invalid,previous,w],w)
  assert.equal(result.records[0].title,'Weight PR')
  assert.deepEqual(result.comparison,{metric:'volume',value:330,previous:400,best:400,date:previous.date})
})

test('same-day results have a stable previous session and cannot see future entries',()=>{
  const early={...previous,date:current.date}
  const later=workout('late',current.date,[exercise('lift',[set('late',50,11)])])
  const history=[early,current,later]
  assert.equal(previousSetReference(history,current,current.exercises[0],0).set.id,'a')
  assert.equal(previousSetReference(history,later,later.exercises[0],0).set.id,'b')
  assert.equal(workoutRecap(history,early).comparison,null)
  assert.equal(workoutRecap(history,current).records[0].prior,'50 lb × 8')
  assert.equal(workoutRecap(history,later).comparison.previous,450)
})

test('bodyweight trends use reps and match exercises even after reordering',()=>{
  const a = exercise('a',[set('a',0,7)],{loadMode:'bodyweight'})
  const b = exercise('b',[set('b',0,9)],{loadMode:'bodyweight'})
  const old = workout('old','2026-12-11',[b,a])
  const w = workout('now','2026-12-16',[a,{...b,sets:[set('now',0,11)]}])
  const recap=workoutRecap([old],w)
  assert.equal(recap.records[0].label,'BW × 11')
  assert.deepEqual(recap.comparison,{metric:'reps',value:18,previous:16,best:16,date:old.date})
  assert.equal(workoutRecap([old],{...w,exercises:[a]}).comparison,null)
})

test('a goal streak survives rest days and an unfinished week but excludes skipped, warmup-only and future sessions',()=>{
  const history=['2026-12-01','2026-12-03','2026-12-08','2026-12-10','2026-12-13','2026-12-18']
    .map(date=>({...previous,id:date,date,kind:'freeform'}))
  history.push({...current,id:'skipped',status:'skipped'},workout('warm',current.date,[exercise('warm',[set('a',20,4,{warmup:true})])]))
  const week=liftingWeek(history,current.date,2)
  assert.deepEqual([week.count,week.sets,week.streak],[1,1,2])
  assert.equal(week.byDay[0].date,'2026-12-13')
  assert.equal(liftingWeek([...history,current],current.date,2).streak,3)
  assert.equal(liftingWeek(history,'2026-12-30',2).streak,0)
  assert.equal(liftingWeek([],current.date).count,0)
})

test('repeat today keeps only performed movements with fresh identities and preserves the source and pair',()=>{
  const source=workout('original','2026-12-01',[
    exercise('a',[set('a',15,3,{warmup:true}),set('b'),idle(1),set('skip',20,10,{skipped:true})],{notes:'past',endedAt:'then',skipReason:'time'}),
    exercise('b',[set('x')]),exercise('c',[idle(3)]),
  ],{cycleId:'cycle',scheduledId:'slot',splitId:'push',notes:'old'})
  pairExercises(source,source.exercises[0],'b')
  const original=structuredClone(source)
  const copy=repeatSession(source,current.date)
  assert.notEqual(copy.id,source.id)
  assert.equal(copy.kind,'freeform')
  assert.equal(copy.repeatedFrom,source.id)
  assert.equal(copy.notes,'')
  assert.ok(!copy.cycleId && !copy.splitId && !copy.scheduledId)
  assert.equal(copy.exercises.length,2)
  const [first,second]=copy.exercises
  assert.equal(first.supersetWith,second.id)
  assert.equal(second.supersetWith,first.id)
  assert.ok(!first.endedAt && !first.skipReason && !first.notes)
  assert.deepEqual(first.sets.map(s=>[s.weight,s.reps,s.warmup]),[[15,3,true],[50,8,false]])
  assert.ok(first.sets.every(s=>!s.done && !s.skipped && s.rir===null && s.id!=='b'))
  first.credits.Back=0
  completeWorkout(copy)
  assert.deepEqual(source,original)
  assert.equal(repeatSession({...source,status:'skipped'},current.date),null)
  assert.equal(repeatSession(workout('w',current.date,[exercise('x',[idle(0)])]),current.date),null)
})

test('supersets alternate with one rest per pair, then end without a dangling timer',()=>{
  const a=exercise('a',[idle(0),idle(1)])
  const b=exercise('b',[idle(2),idle(3)])
  const c=exercise('c',[])
  const w=workout('pair',current.date,[a,b,c])
  pairExercises(w,a,b.id)
  pairExercises(w,c,b.id)
  assert.equal(b.supersetWith,a.id)
  const finish=(ex,i)=>{ex.sets[i].done=true;return afterSet(w,ex,ex.sets[i])}
  assert.deepEqual(finish(a,0),{next:1,rest:false})
  assert.deepEqual(finish(b,0),{next:0,rest:true})
  assert.deepEqual(finish(a,1),{next:1,rest:false})
  assert.deepEqual(finish(b,1),{next:-1,rest:false})
  pairExercises(w,a,c.id)
  assert.equal(b.supersetWith,undefined)
  pairExercises(w,c,'')
  assert.equal(a.supersetWith,undefined)
  assert.equal(c.supersetWith,undefined)
})

test('timing ignores warmups and handles uneven pairs and ordinary sets',()=>{
  const a=exercise('a',[set('a',30,2,{warmup:true}),idle(0),idle(1)])
  const b=exercise('b',[set('done')])
  const w=workout('uneven',current.date,[a,b])
  pairExercises(w,a,b.id)
  assert.deepEqual(afterSet(w,a,a.sets[0]),{next:-1,rest:false})
  a.sets[1].done=true
  assert.deepEqual(afterSet(w,a,a.sets[1]),{next:-1,rest:true})
  a.sets[2].skipped=true
  assert.equal(afterSet(w,a,a.sets[1]).rest,false)
})

test('rest durations remember off, use clock time and clamp adjustments at zero',()=>{
  assert.equal(restFor(undefined,'lift'),90)
  assert.equal(restFor({lift:0},'lift'),0)
  assert.equal(restFor({lift:180},'lift'),180)
  assert.equal(restFor({lift:-5},'lift'),90)
  const rest={setId:'s',workoutId:'w',started:0,until:90000}
  assert.equal(clock(restRemaining(rest,499)),'1:30')
  assert.equal(restRemaining(adjustRest(rest,4000,15),4000),101)
  assert.equal(restRemaining(adjustRest(rest,80000,-15),80000),0)
  assert.equal(restRemaining(rest,260000),0)
  assert.equal(restRemaining(adjustRest(rest,260000,15),260000),15)
})

test('unloaded external sets do not get bodyweight labels or rep records', async()=>{
  const { loadLabel }=await import('../src/liftInsights.ts')
  const a=exercise('lift',[set('a',0,6)])
  const b=exercise('lift',[set('b',0,10)])
  const old=workout('old',previous.date,[a])
  const now=workout('new',current.date,[b])
  assert.equal(loadLabel(0,'lb',b.loadMode),'0 lb')
  assert.equal(loadLabel(0,'lb','bodyweight'),'BW')
  assert.deepEqual(liftRecords([old],now,b),[])
})

test('without full RIR a new session preserves the previous rep sequence at one load', async()=>{
  const { sessionSets }=await import('../src/sessionTemplate.ts')
  const ex=exercise('lift',[set('a',50,12),set('b',50,9,{rir:null}),set('c',50,7)])
  const old=workout('old',previous.date,[ex])
  const next=sessionSets([old],ex,'lb',current.date,3,50,12)
  assert.deepEqual(next.map(s=>s.reps),[12,9,7])
  assert.ok(next.every(s=>!s.done && s.rir===null))
})
