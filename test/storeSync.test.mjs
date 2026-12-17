import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { toggleSupersetMember } from '../src/supersets.ts'
const copy=v=>JSON.parse(JSON.stringify(v))
const key='liftcycle-state-v3',dirty=key+':unsynced'
const memory=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)}}
const snapshot=()=>({schemaVersion:3,unit:'lb',library:[],plan:{name:'PPL',startDate:'2026-09-20',weeks:6,days:[],splits:[]},cycles:[],activeCycleId:null,history:[],draft:null})
const server={state:snapshot(),updated_at:'2026-10-13T20:00:00.000Z'}
let sequence=0,beforeWrite=null,reads=0,writes=0
const events={};const timers=[];const channels=[];const authCallbacks=[]
let sessionError=null,signOutScope=null
const client={
 auth:{getSession:async()=>({data:{session:{user:{id:'owner',email:'test@example.com'}}},error:sessionError}),onAuthStateChange(cb){authCallbacks.push(cb)},signOut:async options=>{signOutScope=options.scope;return {error:null}}},
 channel(){const channel={on(event,filter,callback){this.callback=callback;return this},subscribe(){return this}};channels.push(channel);return channel},removeChannel(){},
 from(){let fields=null,mode='read',expected=null;const request={
 select(){return request},eq(k,v){if(k==='updated_at')expected=v;return request},update(v){fields=v;mode='update';return request},insert(v){fields=v;mode='insert';return request},
 async maybeSingle(){
 if(mode==='read'){reads++;return {data:copy(server),error:null}}
 if(beforeWrite){const action=beforeWrite;beforeWrite=null;action()}
 if(mode==='insert')return {data:null,error:{code:'23505'}}
 if(expected!==server.updated_at)return {data:null,error:null}
 writes++;server.state=copy(fields.state);server.updated_at=`2026-10-13T20:00:${String(++sequence).padStart(2,'0')}.000Z`
 return {data:{updated_at:server.updated_at},error:null}
 },single(){return request.maybeSingle()}
 };return request}
}
globalThis.__syncTestClient=client
const bundled=await build({entryPoints:['test/fixtures/storeSyncHarness.ts'],bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'fake-cloud',setup(b){b.onResolve({filter:/^\.\/supabase$/},()=>({path:'mock',namespace:'sync'}));b.onLoad({filter:/.*/,namespace:'sync'},()=>({contents:'export const supabase=globalThis.__syncTestClient'}))}}]})
const {useLiftStore,createPinia,setActivePinia,otherDeviceLink}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'))
globalThis.window={clearTimeout(){},setTimeout:cb=>{timers.push(cb);return timers.length},setInterval(){},addEventListener:(event,cb)=>{events[event]=cb}}
globalThis.document={visibilityState:'visible',addEventListener:(event,cb)=>{events[event]=cb}}
Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true})
const device=()=>{const storage=memory();globalThis.localStorage=storage;setActivePinia(createPinia());const store=useLiftStore();store.hydrateLocal();return {store,storage}}
const use=d=>{globalThis.localStorage=d.storage;return d.store}
const sampleExercise={id:'lift-1',name:'Exercise 1',equipment:'Barbell',variation:'',loadMode:'external',loadBasis:'total',unilateral:false,repMin:6,repMax:12,credits:{Back:1}}
const sampleItem={id:'item-1',exerciseId:'lift-1',sets:2,reps:8,load:0}

test('phone invites and recovery from the protected bookmark use the public Homebase address', async t => {
  const publicOrigin = 'https://homebase-six-eta.vercel.app'
  const desktop = device()
  window.location = { origin: 'https://homebase-radesais-projects.vercel.app' }
  t.after(() => { delete window.location; delete client.auth.signInWithOtp })
  t.mock.method(client.auth, 'getSession', async () => ({ data: { session: { access_token: 'test-session' } } }))
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(path, '/api/device-link')
    assert.equal(options.headers.Authorization, 'Bearer test-session')
    return Response.json({ ticket: 'test/invite=' })
  })
  client.auth.signInWithOtp = async ({ options }) => {
    assert.equal(options.emailRedirectTo, publicOrigin)
    assert.equal(options.shouldCreateUser, false)
    return { error: null }
  }
  const link = new URL(await otherDeviceLink())
  assert.equal(link.origin, publicOrigin)
  assert.equal(new URLSearchParams(link.hash.slice(1)).get('homebase-device'), 'test/invite=')
  await desktop.store.signIn('owner@example.test')
  window.location.origin = 'http://localhost:5173'
  assert.equal(new URL(await otherDeviceLink()).origin, window.location.origin)
})

test('store automatically merges laptop/phone writes, survives reload and recovers legacy conflicts',async()=>{
 const laptop=device();await use(laptop).setSession()
 const phone=device();await use(phone).setSession()
 use(laptop).state.rhythm.daily['2026-10-13']={walk:true};await laptop.store.pushCloud()
 use(phone).state.rhythm.daily['2026-10-13']={read:true};await phone.store.pushCloud()
 assert.deepEqual(server.state.rhythm.daily['2026-10-13'],{walk:true,read:true})
 assert.equal(phone.store.syncStatus,'synced');assert.equal(phone.storage.getItem(dirty),null)
 await use(laptop).pullCloudOrSeed();assert.equal(laptop.store.state.rhythm.daily['2026-10-13'].read,true)
 // Realtime can arrive while this device has pending edits, without a blocking conflict.
 use(phone).state.rhythm.daily['2026-10-13'].water=1
 use(laptop).state.rhythm.daily['2026-10-13'].read=false;await laptop.store.pushCloud()
 use(phone);channels[1].callback({new:copy(server)})
 assert.equal(phone.store.state.rhythm.daily['2026-10-13'].water,1)
 assert.equal(phone.store.state.rhythm.daily['2026-10-13'].read,false)
 await phone.store.pushCloud()
 // Pending offline edits survive a new Pinia store and retain their shared ancestor.
 use(phone).state.rhythm.daily['2026-10-13'].water=3
 navigator.onLine=false;const offlineWrites=writes;await phone.store.pushCloud();assert.equal(writes,offlineWrites);assert.equal(phone.store.syncStatus,'offline');navigator.onLine=true
 use(laptop).state.rhythm.daily['2026-10-13'].walk=false;await laptop.store.pushCloud()
 globalThis.localStorage=phone.storage;setActivePinia(createPinia());const reloaded=useLiftStore();reloaded.hydrateLocal();await reloaded.setSession()
 assert.deepEqual(server.state.rhythm.daily['2026-10-13'],{walk:false,read:false,water:3})
 assert.equal(reloaded.syncStatus,'synced');assert.ok(phone.storage.getItem(key+':cloud-base'))
 // Editing during an in-flight write remains dirty and is uploaded in the next pass.
 reloaded.state.rhythm.daily['2026-10-13'].water=4
 beforeWrite=()=>{reloaded.state.rhythm.daily['2026-10-13'].water=5}
 await reloaded.pushCloud();assert.equal(phone.storage.getItem(dirty),'1')
 await reloaded.pushCloud();assert.equal(server.state.rhythm.daily['2026-10-13'].water,5)
 // Clean polling never writes or loops on normalization.
 const previousWrites=writes;await reloaded.pullCloudOrSeed();await reloaded.pushCloud();assert.equal(writes,previousWrites)
 // A pre-upgrade cache with dirty edits and no baseline reconciles automatically.
 const legacy=device(),old=snapshot();old.history=[{id:'offline-workout',date:'2026-10-12',name:'Pull',unit:'lb',notes:'Offline notes',exercises:[]}]
 legacy.storage.setItem(key,JSON.stringify(old));legacy.storage.setItem(dirty,'1');legacy.store.hydrateLocal();await legacy.store.setSession()
 assert.ok(server.state.history.some(w=>w.id==='offline-workout'))
 assert.equal(legacy.store.syncStatus,'synced');assert.equal(legacy.storage.getItem(dirty),null)
 assert.ok(legacy.storage.getItem(key+':before-auto-merge'))
 assert.ok(events.online && events.focus && events.visibilitychange);assert.ok(reads>0)
})


test('startup session failure keeps cached workouts and recovers automatically online',async()=>{
 const d=device();const cached=snapshot();cached.history=[{id:'saved',date:'2026-10-01',name:'Push',unit:'lb',exercises:[]}]
 d.storage.setItem(key,JSON.stringify(cached));d.store.hydrateLocal()
 sessionError={message:'Temporary network failure'}
 const listeners=authCallbacks.length
 await d.store.setSession()
 assert.equal(d.store.authReady,true)
 assert.equal(d.store.state.history[0].id,'saved')
 assert.equal(authCallbacks.length,listeners+1)
 assert.ok(events.online && events.focus && events.visibilitychange)
 sessionError=null
 await events.online()
 assert.equal(d.store.userId,'owner');assert.equal(d.store.syncStatus,'synced')
 await d.store.setSession();assert.equal(authCallbacks.length,listeners+1)
})

test('same-user token refresh retries failed cloud sync and sign-out affects only this device',async()=>{
 const d=device();await d.store.setSession()
 d.store.syncStatus='error'
 const before=reads, queued=timers.length
 authCallbacks.at(-1)('TOKEN_REFRESHED',{user:{id:'owner',email:'test@example.com'}})
 for(const cb of timers.slice(queued))await cb()
 // The callback defers work outside the auth lock.
 await d.store.pullCloudOrSeed()
 assert.ok(reads>before);assert.equal(d.store.syncStatus,'synced')
 await d.store.signOut();assert.equal(signOutScope,'local')
})

test('explicitly continuing a cycle preserves workouts, dates and its grouped history',async()=>{
 const d=device(),cycle={id:'old',name:'PPL',startDate:'2026-09-22',weeks:6,days:['pull','','push','','legs','',''],splits:[{id:'push',name:'Push',items:[]},{id:'pull',name:'Pull',items:[]},{id:'legs',name:'Legs',items:[]}],appliedAt:'2026-09-22T12:00:00Z'}
 d.store.state.cycles=[copy(cycle)];d.store.state.activeCycleId=cycle.id
 d.store.state.history=[{id:'saved',date:'2026-09-22',name:'Push',unit:'lb',exercises:[]}]
 d.store.continueCycle('2026-11-06')
 assert.equal(d.store.state.cycles.length,2);assert.deepEqual(d.store.state.cycles[0],cycle)
 assert.equal(d.store.activeCycle.startDate,'2026-11-06');assert.equal(d.store.activeCycle.previousCycleId,'old')
 assert.equal(d.store.scheduledSplitForDate('2026-09-22').name,'Push')
 assert.equal(d.store.scheduledSplitForDate('2026-11-08').name,'Pull')
 assert.equal(d.store.state.history[0].id,'saved')
 assert.equal(d.store.activeCycle.cycleGroupId,'old')
 assert.equal(d.store.scheduledSplitForDate('2026-11-03'),null)
 assert.equal(d.store.scheduledSplitForDate('2026-12-20'),null)
})

test('older backups initialize bike history and two devices can add rides on the same date',async()=>{
  const laptop=device(), phone=device()
  await use(laptop).importState(snapshot(), false)
  assert.deepEqual(laptop.store.state.bikeRides, [])
  await laptop.store.setSession()
  await use(phone).setSession()
  const ride = {id:'ride-laptop',date:'2026-12-03',miles:3.125,durationSeconds:905}
  use(laptop).state.bikeRides.push(ride)
  await laptop.store.pushCloud()
  use(phone).state.bikeRides.push({...ride,id:'ride-phone',durationSeconds:610})
  await phone.store.pushCloud()
  await use(laptop).pullCloudOrSeed()
  assert.deepEqual(laptop.store.state.bikeRides.map(r=>r.id).sort(), ['ride-laptop','ride-phone'])
  assert.equal(JSON.parse(laptop.storage.getItem(key)).bikeRides.length,2)
  laptop.store.state.bikeRides[0].miles=4.5
  await laptop.store.pushCloud()
  await use(phone).pullCloudOrSeed()
  assert.equal(phone.store.state.bikeRides[0].miles,4.5)
  phone.store.state.bikeRides.splice(0,1)
  await phone.store.pushCloud()
  await use(laptop).pullCloudOrSeed()
  assert.equal(laptop.store.state.bikeRides.length,1)
})

test('choosing an alternate split preserves the scheduled session and unfinished drafts',()=>{
  const d=device(), store=d.store
  store.state.library = [sampleExercise]
  for (const split of store.state.plan.splits) split.items.push(sampleItem)
  const cycle={id:'ppl', name:'PPL', startDate:'2026-11-29',weeks:6,days:['','','push','','pull','',''],splits:copy(store.state.plan.splits),appliedAt:'2026-11-29T12:00:00Z'}
  store.state.cycles=[cycle];store.state.activeCycleId=cycle.id
  const date='2026-12-01'
  const planned=store.startWorkout(date)
  const alt=store.startWorkout(date,'pull')
  assert.equal(alt.name,'Pull')
  assert.equal(alt.kind,'freeform')
  assert.equal(alt.scheduledId,undefined)
  assert.equal(store.startWorkout(date,'pull').id,alt.id)
  store.skipScheduledWorkout(date)
  assert.equal(store.state.draft.id,alt.id)
  assert.equal(store.state.history.find(w=>w.id===planned.id).status,'skipped')
  store.skipWorkoutDraft(alt.id)
  assert.equal(store.resumeSkippedWorkout(alt.id).id,alt.id)
  assert.equal(store.state.draft.name,'Pull')
})

test('a repeated draft and per-exercise timers sync independently of an empty workout',async()=>{
  const laptop=device(), phone=device()
  await use(laptop).setSession()
  await use(phone).setSession()
  const date='2026-12-16'
  const source={id:'original',date:'2026-12-14',name:'Lift',notes:'',unit:'lb',exercises:[
    {id:'movement',exerciseId:'test-row',name:'Row',loadMode:'external',loadBasis:'total',unilateral:false,
      credits:{Back:1},sets:[{id:'set',weight:30,reps:9,done:true,warmup:false,skipped:false,rir:2}]},
  ]}
  use(laptop).state.history.push(copy(source))
  const blank=laptop.store.startFreeformWorkout(date)
  const repeated=laptop.store.repeatWorkout(source.id,date)
  repeated.exercises[0].sets[0].reps=10
  laptop.store.state.restSecondsByExercise={'test-row':120,'test-other':0}
  await laptop.store.pushCloud()
  await use(phone).pullCloudOrSeed()
  assert.deepEqual(phone.store.state.restSecondsByExercise,{'test-row':120,'test-other':0})
  assert.equal(phone.store.startFreeformWorkout(date).id,blank.id)
  const resumed=phone.store.repeatWorkout(source.id,date)
  assert.equal(resumed.id,repeated.id)
  assert.equal(resumed.exercises[0].sets[0].reps,10)
  assert.equal(resumed.exercises[0].sets[0].rir,null)
  assert.equal(phone.store.state.history.find(w=>w.id===source.id).exercises[0].sets[0].reps,9)
})

function configuredLegs() {
  const state=snapshot()
  state.library=Array.from({length:4},(_,i)=>({...sampleExercise,id:'lift-'+(i+1),name:'Exercise '+(i+1)}))
  const items=state.library.map((ex,i)=>({...sampleItem,id:'item-'+i,exerciseId:ex.id}))
  state.plan={...state.plan,days:['','','','','legs','',''],splits:[{id:'legs',name:'Legs',items}]}
  const program={...copy(state.plan),id:'cycle',appliedAt:'2026-09-20T00:00:00Z'}
  state.cycles=[program];state.activeCycleId=program.id
  state.history=[{id:'past',name:'Legs',date:'2026-09-24',status:'completed',unit:'lb',splitId:'legs',notes:'',
    exercises:[{...sampleExercise,id:'logged',exerciseId:sampleExercise.id,sets:[
      {id:'warm',weight:15,reps:4,rir:null,done:true,warmup:true,skipped:false},
      {id:'work',weight:40,reps:9,rir:2,done:true,warmup:false,skipped:false},
    ]}]}]
  return state
}
const emptySplit=(date='2026-10-01')=>({id:'placeholder',name:'Legs',date,unit:'lb',splitId:'legs',kind:'freeform',notes:'Keep these notes',exercises:[]})

test('a restored split carries drop links and old supersets across devices and into the next workout',async t=>{
  const before=copy(server)
  t.after(()=>Object.assign(server,before))
  server.state=configuredLegs()
  const past=server.state.history[0].exercises
  const first=past[0]
  first.supersetWith='old-partner'
  past.push({...server.state.library[1],id:'old-partner',exerciseId:server.state.library[1].id,
    supersetWith:first.id,sets:[{...first.sets[1],id:'partner-work'}]})
  first.sets.push({...first.sets[1],id:'drop',dropFrom:'work',weight:25})
  const phone=device()
  phone.store.state.draft=emptySplit()
  await phone.store.setSession()
  const exercises=phone.store.state.draft.exercises
  assert.ok(exercises[0].supersetId && exercises[0].supersetId===exercises[1].supersetId)
  assert.equal(exercises[0].sets[2].dropFrom,exercises[0].sets[1].id)
  toggleSupersetMember(exercises,exercises[0],exercises[2])
  exercises.forEach(ex=>ex.sets.forEach(s=>{s.done=true}))
  await phone.store.pushCloud()
  const desktop=device()
  await desktop.store.setSession()
  assert.deepEqual(copy(desktop.store.state.draft.exercises),copy(exercises))
  desktop.store.saveDraft()
  await desktop.store.pushCloud()
  await use(phone).pullCloudOrSeed()
  const next=phone.store.startWorkout('2026-10-08','legs')
  const [a,b,c,d]=next.exercises
  assert.ok(a.supersetId && a.supersetId===b.supersetId && b.supersetId===c.supersetId && !d.supersetId)
  assert.equal(a.sets[2].dropFrom,a.sets[1].id)
  assert.equal(a.sets[2].weight,25)
  assert.notEqual(a.sets[2].dropFrom,exercises[0].sets[1].id)
})

test('a blank browser has no usable splits and cannot accidentally open an empty Legs workout',()=>{
  const d=device(), store=d.store
  const date='2026-10-01'
  assert.deepEqual(store.workoutSplitsForDate(date),[])
  assert.equal(store.startWorkout(date,'legs'),null)
  assert.equal(store.state.draft,null)
  assert.equal(d.storage.getItem(dirty),null)
  const blank=store.startFreeformWorkout(date)
  assert.equal(blank.kind,'freeform')
  assert.equal(store.startWorkout(date,'legs'),null)
  assert.equal(store.state.draft.id,blank.id)
})

test('linking a blank browser restores history and fills its existing Legs draft with the full saved split',async t=>{
  const before=copy(server)
  t.after(()=>Object.assign(server,before))
  server.state=configuredLegs()
  const original=copy(server.state)
  const phone=device()
  phone.store.state.draft=emptySplit()
  const id=phone.store.state.draft.id
  await phone.store.setSession()
  const {draft,history,pausedDrafts}=phone.store.state
  assert.equal(draft.id,id)
  assert.equal(draft.notes,'Keep these notes')
  assert.equal(draft.cycleId,'cycle')
  assert.equal(draft.scheduledId,'cycle:2026-10-01')
  assert.equal(draft.kind,undefined)
  assert.equal(draft.exercises.length,4)
  assert.deepEqual(draft.exercises.map(e=>e.exerciseId),original.library.map(e=>e.id))
  assert.deepEqual(draft.exercises[0].sets.map(s=>[s.weight,s.reps,s.warmup]),[[15,4,true],[40,10,false],[40,10,false]])
  assert.ok(draft.exercises.every(ex=>ex.sets.every(s=>!s.done && !s.skipped && s.rir===null)))
  assert.deepEqual(pausedDrafts,[])
  assert.deepEqual(history,original.history)
  assert.deepEqual(server.state.history,original.history)
  assert.deepEqual(server.state.cycles,original.cycles)
  assert.equal(phone.store.startWorkout(draft.date,'legs').id,id)
  const other=device()
  await other.store.setSession()
  assert.deepEqual(copy(other.store.state.draft),copy(draft))
  assert.equal(other.store.state.history.length,1)
  assert.equal(other.store.state.pausedDrafts.length,0)
})

test('a blank cached draft cannot clear the shared history even if an older baseline survived',async t=>{
  const before=copy(server)
  t.after(()=>Object.assign(server,before))
  server.state=configuredLegs()
  const original=copy(server.state)
  const d=device()
  d.storage.setItem(key+':cloud-base',JSON.stringify({owner:'owner',state:original,updatedAt:server.updated_at}))
  d.store.state.draft=emptySplit('2026-09-30')
  await d.store.setSession()
  assert.equal(d.store.state.draft.kind,'freeform')
  assert.equal(d.store.state.draft.scheduledId,undefined)
  assert.equal(d.store.state.draft.exercises.length,4)
  assert.deepEqual(server.state.history,original.history)
  assert.deepEqual(server.state.library,original.library)
  assert.deepEqual(server.state.cycles,original.cycles)
})

test('reconnecting keeps logged movements, paused freeform drafts and intentionally emptied workouts intact',async t=>{
  const before=copy(server)
  t.after(()=>Object.assign(server,before))
  server.state=configuredLegs()
  const phone=device()
  const local={...emptySplit(),exercises:copy(server.state.history[0].exercises)}
  phone.store.state.draft=copy(local)
  phone.store.state.pausedDrafts=[{...emptySplit(),id:'empty',splitId:undefined},{...emptySplit(),id:'removed',cycleId:'cycle'}]
  await phone.store.setSession()
  assert.deepEqual(copy(phone.store.state.draft.exercises),local.exercises)
  assert.deepEqual(phone.store.state.pausedDrafts.map(w=>w.exercises.length),[0,0])
  assert.equal(server.state.history.length,1)
})

test('two tabs linking the same blank draft do not duplicate its movements or sets',async t=>{
  const before=copy(server)
  t.after(()=>Object.assign(server,before))
  server.state=configuredLegs()
  const first=device()
  first.store.state.draft=emptySplit()
  await first.store.setSession()
  const restored=copy(server.state)
  server.state=configuredLegs()
  const other=device()
  other.store.state.draft=emptySplit()
  beforeWrite=()=>{server.state=restored;server.updated_at='2026-10-13T20:02:15.000Z'}
  await other.store.setSession()
  assert.equal(other.store.syncStatus,'synced')
  assert.deepEqual(copy(other.store.state.draft),restored.draft)
  assert.deepEqual(server.state.draft,restored.draft)
  assert.equal(other.store.state.draft.exercises.length,4)
  assert.equal(other.store.state.draft.exercises[0].sets.length,3)
})

test('a linked offline browser can use its last synced copy when the primary cache is missing',async t=>{
  const browser=device()
  t.after(()=>{ navigator.onLine=true })
  navigator.onLine=false
  const saved=configuredLegs()
  browser.storage.setItem(key+':cloud-base',JSON.stringify({owner:'owner',state:saved,updatedAt:server.updated_at}))
  await browser.store.setSession()
  assert.equal(browser.store.state.history.length,1)
  assert.equal(browser.store.state.library.length,4)
  assert.equal(browser.store.syncStatus,'offline')
  assert.equal(browser.storage.getItem(dirty),null)
  const fresh=device()
  fresh.storage.setItem(key+':cloud-base',JSON.stringify({owner:'different',state:saved,updatedAt:server.updated_at}))
  await fresh.store.setSession()
  assert.equal(fresh.store.state.history.length,0)
})
