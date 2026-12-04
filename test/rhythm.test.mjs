import test from 'node:test'
import assert from 'node:assert/strict'
import {emptyRhythm,mergeRhythm,entriesFor,workoutEntries,dateKey,weekFor,loadFor,isDone,addWeeklyGoal,carryGoalsForward,moveWeeklyGoal,orderedWeeklyGoals} from '../src/rhythm.ts'

test('one priority move skips completed, deleted and empty rows and survives reload', () => {
  const goals = [
    { id: 'a', text: 'First', done: false },
    { id: 'removed', text: 'Removed', deleted: true, done: false },
    { id: 'b', text: 'Finished', done: true },
    { text: '', done: false },
    { id: 'c', text: 'Last', done: false },
  ]
  moveWeeklyGoal(goals, 4, -1)
  const reloaded = JSON.parse(JSON.stringify(goals))
  assert.deepEqual(orderedWeeklyGoals(reloaded).filter(g => g.text).map(g => g.id), ['c', 'b', 'a'])
  assert.equal(reloaded[1].deleted, true)
  assert.equal(reloaded[2].done, true)
  moveWeeklyGoal(goals, 4, -1)
  moveWeeklyGoal(goals, 2, 1)
  assert.deepEqual(goals, reloaded)
})

test('a full week accepts new goals before and after completion and retains weekly history', () => {
  const week = '2026-11-29'
  const weeks = { [week]: Array.from({ length: 5 }, (_, index) => ({
    id: 'old-' + index, text: 'Goal ' + index, done: false, order: index + 10,
  })) }
  addWeeklyGoal(weeks, week, '  Sixth  ')
  const rows = weeks[week]
  assert.equal(orderedWeeklyGoals(rows).at(-1).text, 'Sixth')
  rows.forEach(goal => { goal.done = true })
  const history = structuredClone(rows)
  addWeeklyGoal(weeks, week, 'Sixth')
  addWeeklyGoal(weeks, week, '   ')
  const saved = JSON.parse(JSON.stringify(weeks))
  assert.deepEqual(saved[week].filter(goal => goal.done), history)
  assert.equal(saved[week].length, 7)
  assert.notEqual(rows[5].id, rows[6].id)
  const next = carryGoalsForward(saved, '2026-12-06')
  assert.deepEqual(next.map(goal => goal.id), [rows[6].id])
  saved[week][0].done = false
  assert.deepEqual(carryGoalsForward(saved, '2026-12-06').map(goal => goal.id), ['old-0', rows[6].id])
})

test('India leave focuses on wedding and VedFlow without Fed work, then resumes Fed on Nov 4',async()=>{
  const {routineFor,isWeddingVedFlowFocusDate,isFedLeaveDate}=await import('../src/rhythm.ts')
  const r=emptyRhythm()
  assert.equal(isWeddingVedFlowFocusDate('2026-10-20'),false)
  assert.equal(isWeddingVedFlowFocusDate('2026-10-21'),true)
  assert.equal(isWeddingVedFlowFocusDate('2026-11-03'),true)
  assert.equal(isWeddingVedFlowFocusDate('2026-11-04'),false)
  for(const date of ['2026-10-21','2026-10-25','2026-11-03']){
    assert.equal(isFedLeaveDate(date),true)
    const entries=routineFor(r,date)
    assert.ok(entries.some(e=>e.id==='wedding-focus'&&e.intent==='flexible'))
    assert.ok(entries.some(e=>e.id==='vedflow-focus'&&e.intent==='flexible'))
    assert.equal(entries.some(e=>e.id.startsWith('fed')||e.id==='standup'),false)
  }
  assert.ok(routineFor(r,'2026-11-04').some(e=>e.id==='fed'))
  assert.equal(routineFor({...r,load:{'2026-10-22':'off'}},'2026-10-22').some(e=>e.id==='wedding-focus'),false)
})

test('Training is the only source of workouts; Monday does not invent Push',()=>{
  const r=emptyRhythm()
  assert.equal(entriesFor(r,'2026-10-05',workoutEntries('2026-10-05',null,[],null)).filter(e=>e.kind==='workout').length,0)
  const tuesday=entriesFor(r,'2026-10-06',workoutEntries('2026-10-06',{name:'Push'},[],null))
  assert.equal(tuesday.filter(e=>e.kind==='workout').length,1)
  assert.equal(tuesday.find(e=>e.kind==='workout').title,'Push workout')
  assert.equal(tuesday.some(e=>e.id==='vedflow'),false)
})
test('completed, skipped, and resumed workouts reflect actual records without duplication',()=>{
  const w={id:'w1',date:'2026-10-06',name:'Push',status:'completed',exercises:[]}
  const r=emptyRhythm()
  let items=workoutEntries(w.date,{name:'Pull'},[w],null)
  assert.equal(items.length,1);assert.equal(items[0].title,'Push workout');assert.equal(isDone(r,w.date,items[0]),true)
  items=workoutEntries(w.date,null,[{...w,status:'skipped'}],null)
  assert.equal(items[0].status,'skipped');assert.equal(isDone(r,w.date,items[0]),false)
  items=workoutEntries(w.date,null,[w],w)
  assert.equal(items.length,1);assert.equal(items[0].status,'draft')
})
test('Rhythm transfer merges checkmarks, water, goals, meetings and snapshot idempotently',()=>{
  const r=emptyRhythm();r.daily['2026-10-05']={walk:true,water:2};r.weeklyWins['2026-10-04']=[{text:'Existing goal',done:false}]
  const payload={version:1,progress:{daily:{'2026-10-05':{walk:false,read:true,water:1}},weeklyWins:{'2026-10-04':[{text:'Existing goal',done:true},{text:'Imported goal',done:false}]},load:{'2026-10-05':'green'}},meetings:[{id:'m1',date:'2026-10-05',title:'Private meeting',start:960,end:1020}],calendarSnapshot:{'2026-10-05':[{id:'e1',title:'Busy',detail:'Private',at:14,endAt:15}]}}
  const once=mergeRhythm(r,payload),twice=mergeRhythm(once,payload)
  assert.deepEqual(twice.daily['2026-10-05'],{walk:true,read:true,water:2});assert.equal(twice.weeklyWins['2026-10-04'].length,2);assert.equal(twice.weeklyWins['2026-10-04'][0].done,true)
  assert.equal(twice.meetings.length,1);assert.equal(twice.calendarSnapshot['2026-10-05'].length,1);assert.equal(r.daily['2026-10-05'].read,undefined)
})
test('meetings split work into chronological nonoverlapping segments with stable completion identity',()=>{
  const r=emptyRhythm();r.meetings=[{id:'m',title:'Meeting',date:'2026-10-05',start:960,end:1020}];r.daily['2026-10-05']={'task-fed':true}
  const entries=entriesFor(r,'2026-10-05',[]),work=entries.filter(e=>e.id==='fed')
  assert.deepEqual(work.map(e=>[e.at,e.endAt]),[[10,12.5],[13.25,16],[17,17.5]])
  assert.ok(work.every(e=>isDone(r,'2026-10-05',e)))
})
test('Eastern date, Sunday-first weeks, and automatic federal off-days are retained',()=>{
  assert.equal(dateKey(new Date('2026-10-06T02:00:00Z')),'2026-10-05')
  assert.deepEqual(weekFor('2026-10-05'),['2026-10-04','2026-10-05','2026-10-06','2026-10-07','2026-10-08','2026-10-09','2026-10-10'])
  assert.equal(loadFor(emptyRhythm(),'2026-10-12'),'off')
})

test('unfinished goals carry across missed weeks without changing history or duplicating on reload',async()=>{
  const {carryGoalsForward}=await import('../src/rhythm.ts')
  const weeks={'2026-09-20':[{text:'Finish project',done:false},{text:'Finished task',done:true}], '2026-10-04':[{text:'Current goal',done:false}]}
  const before=JSON.stringify(weeks)
  const current=carryGoalsForward(weeks,'2026-10-04')
  assert.equal(JSON.stringify(weeks),before)
  assert.deepEqual(current.map(g=>g.text),['Current goal','Finish project'])
  assert.equal(current[1].carriedFrom,'2026-09-20')
  weeks['2026-10-04']=current
  assert.deepEqual(carryGoalsForward(weeks,'2026-10-04'),current)
})
test('completed, renamed and cleared carried goals do not resurrect from older snapshots',async()=>{
  const {carryGoalsForward}=await import('../src/rhythm.ts')
  const weeks={'2026-09-27':[{text:'First task',done:false},{text:'Second task',done:false},{text:'Third task',done:false}]}
  weeks['2026-10-04']=carryGoalsForward(weeks,'2026-10-04')
  weeks['2026-10-04'][0].done=true
  weeks['2026-10-04'][1].text='Renamed task'
  weeks['2026-10-04'][2].text=''
  const next=carryGoalsForward(weeks,'2026-10-11')
  assert.deepEqual(next.map(g=>g.text),['Renamed task'])
  assert.equal(next[0].carriedFrom,'2026-09-27')
  assert.equal(weeks['2026-09-27'][0].done,false)
})
test('existing current goals and completed duplicates take precedence over imported old goals',async()=>{
  const {carryGoalsForward}=await import('../src/rhythm.ts')
  const weeks={'2026-09-20':[{text:'  Same task ',done:false},{text:'Already finished',done:false}], '2026-09-27':[{text:'Already finished',done:true}], '2026-10-04':[{text:'same   task',done:false},{text:'',done:false}], '2026-10-11':[{text:'Future goal',done:false}]}
  const next=carryGoalsForward(weeks,'2026-10-04')
  assert.equal(next.filter(g=>g.text.trim()).length,1)
  assert.equal(next[0].text,'same   task')
  assert.deepEqual(weeks['2026-10-11'],[{text:'Future goal',done:false}])
})

test('deleted carried goals remain absent after reload, next week and repeat import; Undo restores them',async()=>{
  const {carryGoalsForward,deleteWeeklyGoal}=await import('../src/rhythm.ts')
  const r=emptyRhythm();r.weeklyWins['2026-09-27']=[{text:'Duplicate goal',done:false},{text:'Keep this goal',done:false}]
  r.weeklyWins['2026-10-04']=carryGoalsForward(r.weeklyWins,'2026-10-04')
  deleteWeeklyGoal(r.weeklyWins,'2026-10-04',0)
  assert.equal(r.weeklyWins['2026-09-27'][0].deleted,undefined)
  assert.equal(carryGoalsForward(r.weeklyWins,'2026-10-04').filter(g=>!g.deleted).length,1)
  const imported=mergeRhythm(r,{version:1,progress:{weeklyWins:r.weeklyWins},meetings:[],calendarSnapshot:{}})
  assert.deepEqual(carryGoalsForward(imported.weeklyWins,'2026-10-11').map(g=>g.text),['Keep this goal'])
  r.weeklyWins['2026-10-04'][0].deleted=false
  assert.equal(carryGoalsForward(r.weeklyWins,'2026-10-11').length,2)
})

test('deleting one legacy duplicate preserves the other goal and its future carryover',async()=>{
  const {carryGoalsForward,deleteWeeklyGoal}=await import('../src/rhythm.ts')
  const weeks={'2026-10-04':[{text:'Keep one copy',done:false},{text:'Keep one copy',done:false}]}
  weeks['2026-10-04']=carryGoalsForward(weeks,'2026-10-04')
  deleteWeeklyGoal(weeks,'2026-10-04',1)
  assert.equal(weeks['2026-10-04'].filter(g=>!g.deleted).length,1)
  assert.deepEqual(carryGoalsForward(weeks,'2026-10-11').map(g=>g.text),['Keep one copy'])
})
