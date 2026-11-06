import test from 'node:test'
import assert from 'node:assert/strict'
import { cycleArchive, cycleDays, cycleGroupId } from '../src/cycleHistory.ts'
import { emptyRhythm } from '../src/rhythm.ts'
const cycle={id:'original',name:'PPL',startDate:'2026-09-22',weeks:2,days:['','','push','','pull','',''],splits:[{id:'push',name:'Push',items:[]},{id:'pull',name:'Pull',items:[]}]}
const state=()=>({schemaVersion:3,unit:'lb',library:[],plan:cycle,cycles:[structuredClone(cycle)],activeCycleId:'original',history:[],draft:null,rhythm:emptyRhythm()})
test('archive shows all scheduled sessions, skipped and unlogged days and complete recorded workouts',()=>{
 const s=state();s.history=[{id:'done',date:'2026-09-22',name:'Push',cycleId:'original',exercises:[{id:'ex',sets:[{weight:25,reps:8,done:true}]}]},{id:'skip',date:'2026-09-24',name:'Pull',cycleId:'original',status:'skipped',exercises:[]}]
 const before=JSON.stringify(s),rows=cycleDays(s,'original','2026-11-06')
 assert.equal(rows.length,4);assert.deepEqual(rows.map(r=>r.status),['Completed','Skipped','Not logged','Not logged'])
 assert.equal(rows[0].workout.exercises[0].sets[0].weight,25)
 assert.equal(JSON.stringify(s),before)
})
test('continuations stay in one cycle while fresh cycles have a separate full history',()=>{
 const s=state();s.cycles.push({...cycle,id:'continued',startDate:'2026-11-06',previousCycleId:'original',effectiveFrom:'2026-11-06',cycleGroupId:'original'});s.activeCycleId='continued'
 let archive=cycleArchive(s);assert.equal(archive.length,1);assert.equal(archive[0].versions.length,2)
 let rows=cycleDays(s,'original','2026-11-07');assert.equal(rows.length,8)
 assert.equal(rows.filter(r=>r.date>'2026-10-05' && r.date<'2026-11-06').length,0)
 s.cycles.push({...cycle,id:'new',startDate:'2026-11-20',effectiveFrom:'2026-11-20',previousCycleId:'continued'});s.activeCycleId='new'
 archive=cycleArchive(s);assert.equal(archive.length,2);assert.equal(cycleDays(s,'original','2026-12-01').length,8)
 assert.equal(cycleDays(s,'new','2026-12-01').length,4)
})
test('legacy plan editions remain together and out-of-range saved sessions remain visible',()=>{
 const s=state();const edition={...cycle,id:'edition',previousCycleId:'original',effectiveFrom:'2026-09-24'};s.cycles.push(edition);s.activeCycleId='edition'
 assert.equal(cycleGroupId(s,edition),'original');assert.equal(cycleArchive(s).length,1)
 s.history.push({id:'edited-date',date:'2026-11-01',name:'Push',cycleId:'original',exercises:[]})
 assert.ok(cycleDays(s,'original','2026-11-06').some(r=>r.workout?.id==='edited-date'))
})
