import { newId } from './id'
import { isBikeRide } from './bike'
import { mergeCloudState } from './cloudMerge'
import { availableSplits, restoreUnloadedSplits, splitMovements } from './splitDraft'
import { repeatSession } from './workoutFlow'
import { normalizeSupersets } from './supersets'
import { cleanDropLinks, workingSetGroups } from './dropSets'
import { activateWorkoutDraft, completeWorkout, findWorkoutDraft, resolveSkippedDraft, workoutDrafts } from './workoutDrafts'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { LiftCycleState, Exercise, Workout, Cycle, PlanItem, Split } from './types'
import { supabase } from './supabase'
import { accountLinkOrigin } from './deviceAccess'
import { emptyRhythm, normalizeRhythm, dateKey } from './rhythm'
import { cycleOn, plannedSplit } from './planning'
import { cycleGroupId } from './cycleHistory'
import { progression } from './workoutIntelligence'
import { saveWeeklyReview, validateWeeklyReview } from './weeklyReview'

const LOCAL_KEY = 'liftcycle-state-v3'
const DIRTY_KEY = `${LOCAL_KEY}:unsynced`
const BASE_KEY = `${LOCAL_KEY}:cloud-base`
const EMPTY: LiftCycleState = {
  schemaVersion: 3,
  bikeRides: [],
  rhythm: emptyRhythm(),
  reviews: [], trainingMoves: [], dismissedSuggestions: [],
  unit: 'lb',
  library: [],
  plan: {
    name: 'Push / Pull / Legs',
    startDate: `${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`, 
    weeks: 6,
    days: ['', 'push', '', 'pull', '', 'legs', ''],
    splits: [
      { id: 'push', name: 'Push', items: [] },
      { id: 'pull', name: 'Pull', items: [] },
      { id: 'legs', name: 'Legs', items: [] },
    ],
  },
  cycles: [],
  activeCycleId: null,
  history: [],
  draft: null,
  pausedDrafts: [],
  settings: { weeklyWorkoutGoal: 3, defaultMuscleTarget: 3, muscleTargets: {} },
}

const deepCopy = <T>(v: T): T => JSON.parse(JSON.stringify(v))
const uuid = () => newId()

export const useLiftStore = defineStore('liftcycle', () => {
  const state = ref<LiftCycleState>(deepCopy(EMPTY))
  const hydrated = ref(false)
  const authReady = ref(false)
  const userId = ref<string | null>(null)
  const userEmail = ref<string | null>(null)
  const syncStatus = ref<'local'|'syncing'|'synced'|'offline'|'error'>('local')
  const lastCloudUpdatedAt = ref<string | null>(null)
  const syncError = ref('')
  let syncTimer: number | undefined
  let unsubscribeRealtime: (() => void) | null = null
  let cloudReady = false
  let applyingCloud = false
  let pushing = false
  let pushRequested = false
  let localRevision = 0
  let cloudBase: LiftCycleState | null = null
  let pulling: Promise<void> | null = null
  let lifecycleAttached = false
  let authAttached = false
  let restoringSession: Promise<void> | null = null

  const activeCycle = computed(() => state.value.cycles.find(c => c.id === state.value.activeCycleId) ?? null)

  function normalize(raw: any): LiftCycleState {
    const merged = { ...deepCopy(EMPTY), ...raw }
    merged.schemaVersion = 3
    merged.rhythm = normalizeRhythm(raw?.rhythm)
    merged.bikeRides = Array.isArray(raw?.bikeRides) ? raw.bikeRides.filter(isBikeRide) : []
    merged.reviews = Array.isArray(raw?.reviews) ? raw.reviews.filter((r: unknown)=>{try {validateWeeklyReview(r);return true} catch {return false}}) : []
    merged.trainingMoves = Array.isArray(raw?.trainingMoves) ? raw.trainingMoves : []
    merged.dismissedSuggestions = Array.isArray(raw?.dismissedSuggestions) ? raw.dismissedSuggestions : []
    merged.library = Array.isArray(raw?.library) ? raw.library : []
    merged.cycles = Array.isArray(raw?.cycles) ? raw.cycles : []
    merged.history = Array.isArray(raw?.history) ? raw.history : []
    merged.pausedDrafts = Array.isArray(raw?.pausedDrafts) ? raw.pausedDrafts : []
    merged.plan = raw?.plan ? raw.plan : deepCopy(EMPTY.plan)
    merged.plan.splits ??= deepCopy(EMPTY.plan.splits)
    merged.plan.days ??= ['', 'push', '', 'pull', '', 'legs', '']
    merged.settings = { weeklyWorkoutGoal: Math.max(1, Number(raw?.settings?.weeklyWorkoutGoal ?? 3)), defaultMuscleTarget: Math.max(0, Number(raw?.settings?.defaultMuscleTarget ?? 3)), muscleTargets: raw?.settings?.muscleTargets || {} }
    // Older exports stored target RIR in plans/cycles. Ignore those targets while
    // retaining all RIR readings in completed workout history and drafts.
    for (const plan of [merged.plan, ...merged.cycles]) {
      for (const split of plan.splits ?? []) {
        for (const item of split.items ?? []) delete item.rir
      }
    }
    for (const workout of [...merged.history, ...merged.pausedDrafts, ...(merged.draft ? [merged.draft] : [])]) {
      workout.status = workout.status === 'skipped' ? 'skipped' : 'completed'
      workout.exercises ??= []
      normalizeSupersets(workout.exercises)
      for (const exercise of workout.exercises) {
        exercise.sets ??= []
        cleanDropLinks(exercise.sets)
        for (const set of exercise.sets) {
          set.skipped = Boolean(set.skipped)
          if (set.skipped) { set.done = false; set.rir = null }
        }
      }
    }
    return merged
  }

  function hydrateLocal() {
    const raw = localStorage.getItem(LOCAL_KEY)
    if (raw) {
      try { state.value = normalize(JSON.parse(raw)) } catch { state.value = deepCopy(EMPTY) }
    }
    hydrated.value = true
  }

  function persistLocal() {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(state.value))
  }

  function rememberCloud(data: LiftCycleState, updatedAt: string) {
    cloudBase = deepCopy(data)
    lastCloudUpdatedAt.value = updatedAt
    localStorage.setItem(BASE_KEY, JSON.stringify({ owner: userId.value, state: cloudBase, updatedAt }))
  }

  function restoreCloudBase() {
    cloudBase = null
    lastCloudUpdatedAt.value = null
    try {
      const saved = JSON.parse(localStorage.getItem(BASE_KEY) || 'null')
      if (saved?.owner === userId.value) {
        cloudBase = normalize(saved.state)
        lastCloudUpdatedAt.value = saved.updatedAt
        if (userId.value && !localStorage.getItem(LOCAL_KEY)) {
          applyingCloud = true
          try { state.value = deepCopy(cloudBase) } finally { applyingCloud = false }
          persistLocal()
        }
      }
    } catch { /* First sync also supports older caches without a baseline. */ }
  }

  function applyCloud(data: any, updatedAt: string) {
    const remote = normalize(data)
    const dirty = Boolean(localStorage.getItem(DIRTY_KEY))
    // A missing local cache followed by a blank split start is not a deletion
    // of the existing program and history. Merge additions without a baseline.
    const missingTraining = !state.value.library.length && !state.value.cycles.length &&
      !state.value.history.length && !state.value.activeCycleId && workoutDrafts(state.value).some(w =>
        w.splitId && !w.cycleId && !w.exercises.length)
    const base = missingTraining && cloudBase?.history.length ? null : cloudBase
    if (dirty && !base) {
      // Automatic local recovery copy for upgrading caches created before merge sync.
      localStorage.setItem(`${LOCAL_KEY}:before-auto-merge`, JSON.stringify(state.value))
    }
    const merged = dirty ? normalize(mergeCloudState(base, state.value, remote)) : remote
    if (dirty) restoreUnloadedSplits(state.value, merged)
    applyingCloud = true
    try { state.value = merged } finally { applyingCloud = false }
    rememberCloud(remote, updatedAt)
    persistLocal()
    syncError.value = ''
    if (JSON.stringify(merged) === JSON.stringify(remote)) {
      localStorage.removeItem(DIRTY_KEY)
      syncStatus.value = 'synced'
    } else {
      localStorage.setItem(DIRTY_KEY, '1')
      syncStatus.value = 'syncing'
    }
  }

  // Subscribe before restoring: an offline/expired-token startup must not leave
  // this device unable to notice a later sign-in or token refresh.
  async function setSession() {
    if (!authAttached) {
      authAttached = true
      supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION') return
        const nextId = session?.user.id ?? null
        const changed = nextId !== userId.value
        if (changed) {
          window.clearTimeout(syncTimer)
          unsubscribeRealtime?.(); unsubscribeRealtime = null
          cloudReady = false
          userId.value = nextId
          restoreCloudBase()
        }
        userEmail.value = session?.user.email ?? null
        if (nextId && (changed || !cloudReady || syncStatus.value === 'error' || syncStatus.value === 'offline')) {
          // Never await another Supabase call while its auth lock is held.
          window.setTimeout(() => { void pullCloudOrSeed().then(subscribeRealtime) }, 0)
        } else if (!nextId) {
          syncStatus.value = 'local'
          syncError.value = ''
        }
      })
    }
    if (!lifecycleAttached) {
      lifecycleAttached = true
      const refresh = () => { if (navigator.onLine) return restoreSession() }
      window.addEventListener('online', refresh)
      window.addEventListener('focus', refresh)
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh() })
      window.addEventListener('offline', () => { if (userId.value) syncStatus.value = 'offline' })
      window.setInterval(() => { if (document.visibilityState === 'visible') refresh() }, 30000)
    }
    await restoreSession()
  }

  async function restoreSession() {
    if (restoringSession) return restoringSession
    restoringSession = (async () => {
      try {
        const { data, error } = await supabase.auth.getSession()
        if (error) throw error
        const nextId = data.session?.user.id ?? null
        if (nextId !== userId.value) {
          window.clearTimeout(syncTimer)
          unsubscribeRealtime?.(); unsubscribeRealtime = null
          cloudReady = false
          userId.value = nextId
          restoreCloudBase()
        }
        userEmail.value = data.session?.user.email ?? null
        if (nextId) {
          await pullCloudOrSeed()
          if (!unsubscribeRealtime) subscribeRealtime()
        } else {
          syncStatus.value = 'local'
          syncError.value = ''
        }
      } catch (error: any) {
        // Keep the local plan and unsynced edits available; retry on reconnect.
        syncError.value = error?.message ?? 'Sync will retry when you reconnect.'
        syncStatus.value = navigator.onLine ? 'error' : 'offline'
      } finally {
        authReady.value = true
      }
    })()
    try { await restoringSession } finally { restoringSession = null }
  }

  async function pullCloudOrSeed() {
    if (pulling) return pulling
    if (pushing) { pushRequested = true; return }
    pulling = readCloud()
    try { await pulling } finally { pulling = null }
  }

  async function readCloud() {
    if (!supabase || !userId.value) return
    if (!navigator.onLine) { syncStatus.value = 'offline'; return }
    const owner = userId.value
    const { data, error } = await supabase.from('user_app_state')
      .select('state, updated_at').eq('user_id', owner).maybeSingle()
    if (owner !== userId.value) return
    if (error) {
      syncError.value = error.message
      syncStatus.value = navigator.onLine ? 'error' : 'offline'
      return
    }
    cloudReady = true
    if (data?.state && (!lastCloudUpdatedAt.value || data.updated_at >= lastCloudUpdatedAt.value)) applyCloud(data.state, data.updated_at)
    else if (!data?.state) { cloudBase = null; lastCloudUpdatedAt.value = null; localStorage.setItem(DIRTY_KEY, '1') }
    if (localStorage.getItem(DIRTY_KEY)) await pushCloud()
  }

  async function pushCloud() {
    if (!supabase || !userId.value || !cloudReady || !localStorage.getItem(DIRTY_KEY)) return
    if (!navigator.onLine) { syncStatus.value = 'offline'; return }
    if (pushing) { pushRequested = true; return }
    pushing = true
    syncStatus.value = 'syncing'
    const owner = userId.value
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        const revision = localRevision
        const snapshot = deepCopy(state.value)
        const now = new Date().toISOString()
        const fields = { state: snapshot, schema_version: snapshot.schemaVersion, client_updated_at: now }
        if (lastCloudUpdatedAt.value) {
          const { data, error } = await supabase.from('user_app_state').update(fields)
            .eq('user_id', owner).eq('updated_at', lastCloudUpdatedAt.value)
            .select('updated_at').maybeSingle()
          if (owner !== userId.value) return
          if (error) throw error
          if (!data) {
            const latest = await supabase.from('user_app_state').select('state, updated_at').eq('user_id', owner).single()
            if (owner !== userId.value) return
            if (latest.error) throw latest.error
            applyCloud(latest.data.state, latest.data.updated_at)
            if (!localStorage.getItem(DIRTY_KEY)) return
            continue
          }
          rememberCloud(snapshot, data.updated_at)
        } else {
          const { data, error } = await supabase.from('user_app_state').insert({ user_id: owner, ...fields })
            .select('updated_at').single()
          if (owner !== userId.value) return
          if (error?.code === '23505') {
            const latest = await supabase.from('user_app_state').select('state, updated_at').eq('user_id', owner).single()
            if (owner !== userId.value) return
            if (latest.error) throw latest.error
            applyCloud(latest.data.state, latest.data.updated_at)
            if (!localStorage.getItem(DIRTY_KEY)) return
            continue
          }
          if (error) throw error
          rememberCloud(snapshot, data.updated_at)
        }
        syncError.value = ''
        if (revision === localRevision) {
          localStorage.removeItem(DIRTY_KEY)
          syncStatus.value = 'synced'
        } else {
          pushRequested = true
        }
        return
      }
      pushRequested = true
    } catch (error: any) {
      syncError.value = error?.message ?? 'Could not sync. Data remains saved locally.'
      syncStatus.value = navigator.onLine ? 'error' : 'offline'
    } finally {
      pushing = false
      if (pushRequested && owner === userId.value) {
        pushRequested = false
        window.clearTimeout(syncTimer)
        syncTimer = window.setTimeout(() => void pushCloud(), 400)
      }
    }
  }

  // Import/account actions use the same merge-safe path as normal device edits.
  async function useThisDevice() {
    await pullCloudOrSeed()
  }

  function queueCloudSync() {
    persistLocal()
    localStorage.setItem(DIRTY_KEY, '1')
    if (!userId.value || !supabase || !cloudReady) return
    window.clearTimeout(syncTimer)
    syncTimer = window.setTimeout(() => void pushCloud(), 650)
  }

  function subscribeRealtime() {
    unsubscribeRealtime?.(); unsubscribeRealtime = null
    const client = supabase
    if (!client || !userId.value) return
    const owner = userId.value
    const channel = client.channel(`liftcycle:${owner}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_app_state', filter: `user_id=eq.${owner}` }, payload => {
        if (owner !== userId.value || pushing) return
        const record = payload.new as { updated_at?: string; state?: LiftCycleState }
        if (!record?.state || !record.updated_at || record.updated_at === lastCloudUpdatedAt.value) return
        if (lastCloudUpdatedAt.value && record.updated_at < lastCloudUpdatedAt.value) return
        applyCloud(record.state, record.updated_at)
        if (localStorage.getItem(DIRTY_KEY)) queueCloudSync()
      }).subscribe(status => {
        if (status === 'SUBSCRIBED' && owner === userId.value) void pullCloudOrSeed()
      })
    unsubscribeRealtime = () => { void client.removeChannel(channel) }
  }

  watch(state, () => {
    if (!hydrated.value || applyingCloud) return
    localRevision++
    queueCloudSync()
  }, { deep: true, flush: 'sync' })

  function addExercise(ex: Omit<Exercise,'id'|'increment'|'defaultLoad'|'targetSets'>) {
    const created: Exercise = { ...ex, id: uuid(), increment: 0, defaultLoad: 0, targetSets: 0 }
    state.value.library.push(created)
    return created
  }

  function updateExercise(id: string, patch: Partial<Exercise>) {
    const ex = state.value.library.find(e => e.id === id); if (ex) Object.assign(ex, patch)
  }

  function deleteExercise(id: string) {
    state.value.library = state.value.library.filter(e => e.id !== id)
    state.value.plan.splits.forEach(s => s.items = s.items.filter(i => i.exerciseId !== id))
  }

  function addPlanItem(splitId: string, exerciseId: string) {
    const split = state.value.plan.splits.find(s => s.id === splitId)
    const ex = state.value.library.find(e => e.id === exerciseId)
    if (!split || !ex || split.items.some(i => i.exerciseId === exerciseId)) return
    split.items.push({ id: uuid(), exerciseId, sets: 2, reps: ex.repMin || 6, load: 0 })
  }

  // Publish an immutable plan version; completed sessions and previous plan editions survive.
  function updateActiveCycle() {
    const previous = activeCycle.value
    if (!previous) return
    const today = new Date()
    const localToday = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`
    const effectiveFrom = state.value.plan.startDate > localToday ? state.value.plan.startDate : localToday
    const version: Cycle = {
      ...deepCopy(state.value.plan),
      id: uuid(),
      appliedAt: new Date().toISOString(),
      previousCycleId: previous.id,
      cycleGroupId: cycleGroupId(state.value, previous),
      effectiveFrom,
    }
    state.value.cycles.push(version)
    state.value.activeCycleId = version.id
  }

  function applyCycle() {
    const today = new Date()
    const localToday = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`
    const previous = activeCycle.value
    const cycle: Cycle = {
      ...deepCopy(state.value.plan),
      id: uuid(),
      appliedAt: new Date().toISOString(),
      ...(previous ? { previousCycleId: previous.id, effectiveFrom: state.value.plan.startDate > localToday ? state.value.plan.startDate : localToday } : {})
    }
    state.value.cycles.push(cycle)
    state.value.activeCycleId = cycle.id
  }

  function continueCycle(date = dateKey()) {
    const previous = activeCycle.value
    if (!previous) return
    const cycle: Cycle = {
      ...deepCopy(previous), id: uuid(), startDate: date,
      cycleGroupId: cycleGroupId(state.value, previous),
      appliedAt: new Date().toISOString(), previousCycleId: previous.id,
      effectiveFrom: date,
    }
    state.value.cycles.push(cycle)
    state.value.activeCycleId = cycle.id
    const { id, appliedAt, previousCycleId, effectiveFrom, cycleGroupId: group, ...plan } = cycle
    state.value.plan = deepCopy(plan)
  }

  function cycleForDate(date: string) { return cycleOn(state.value, date) }

  function scheduledSplitForDate(date: string) { return plannedSplit(state.value,date) }

  function workoutSplitsForDate(date: string): Split[] {
    return availableSplits(state.value, date)
  }

  function suggestion(exerciseId: string, equipment?: string, variation?: string, date = dateKey(), excludeId?: string) {
    const ex = state.value.library.find(e => e.id === exerciseId)
    if (!ex) return null
    return progression(ex, state.value.history, {equipment:equipment ?? ex.equipment,variation:variation ?? ex.variation,loadMode:ex.loadMode,loadBasis:ex.loadBasis,unilateral:ex.unilateral}, state.value.unit, date, excludeId)
  }

  function saveReview(raw: unknown) { return saveWeeklyReview(state.value,raw) }

  function startWorkout(date: string, splitId?: string) {
    const scheduled = scheduledSplitForDate(date)
    const requestedId = splitId ?? scheduled?.id
    if (!requestedId) return startFreeformWorkout(date)
    const split = workoutSplitsForDate(date).find(s => s.id === requestedId)
    if (!split) return null
    const existing = findWorkoutDraft(state.value, date, split)
    if (existing) return activateWorkoutDraft(state.value, existing)
    const sessionCycle = cycleForDate(date)
    const workout: Workout = {
      id: uuid(), date, splitId: split.id, name: split.name, notes: '', unit: state.value.unit, status: 'completed',
      cycleId: sessionCycle?.id, cycleName: sessionCycle?.name,
      scheduledId: sessionCycle && scheduled?.id === split.id ? `${sessionCycle.id}:${date}` : undefined,
      ...(scheduled?.id !== split.id ? { kind: 'freeform' as const } : {}),
      exercises: splitMovements(state.value, split, date, state.value.unit),
    }
    return activateWorkoutDraft(state.value, workout)
  }

  // Freeform workouts are independent of cycle and scheduled sessions.
  function startFreeformWorkout(date: string) {
    const existing = [state.value.draft, ...(state.value.pausedDrafts ?? [])]
      .find(w => w?.date === date && w.kind === 'freeform' && !w.splitId && !w.repeatedFrom)
    if (existing) return activateWorkoutDraft(state.value, existing)
    const workout: Workout = {
      id: uuid(), date, kind: 'freeform', name: 'Freeform workout',
      notes: '', unit: state.value.unit, exercises: []
    }
    return activateWorkoutDraft(state.value, workout)
  }

  function repeatWorkout(id: string, date: string) {
    const source = state.value.history.find(w => w.id === id)
    if (!source) return
    const draft = workoutDrafts(state.value).find(w => w.date === date && w.repeatedFrom === id && w.id !== id)
    const copy = draft ?? repeatSession(source, date)
    if (copy) return activateWorkoutDraft(state.value, copy)
  }

  function skipWorkoutDraft(id: string) {
    resolveSkippedDraft(state.value, id)
  }

  function skipScheduledWorkout(date: string) {
    const draft = workoutDrafts(state.value).find(w => w.date === date && w.kind !== 'freeform')
    if (draft) { skipWorkoutDraft(draft.id); return }
    if (state.value.history.some(w => w.date === date && w.kind !== 'freeform')) return
    const split = scheduledSplitForDate(date)
    if (!split) return
    const cycle = cycleForDate(date)
    state.value.history.push({
      id: uuid(), date, splitId: split.id, name: split.name, notes: '', unit: state.value.unit, status: 'skipped',
      cycleId: cycle?.id, cycleName: cycle?.name,
      scheduledId: cycle ? `${cycle.id}:${date}` : undefined,
      exercises: [],
    })
  }

  function resumeSkippedWorkout(id: string) {
    const skipped = state.value.history.find(w => w.id === id && w.status === 'skipped')
    if (!skipped) return null
    const date = skipped.date
    if (!skipped.exercises.length && skipped.splitId && !workoutSplitsForDate(date).some(s => s.id === skipped.splitId)) return null
    state.value.history = state.value.history.filter(w => w.id !== id)
    if (skipped.kind === 'freeform' || skipped.exercises.length) {
      const restored = deepCopy(skipped)
      restored.status = 'completed'
      for (const exercise of restored.exercises) {
        delete exercise.endedAt
        delete exercise.skipReason
        for (const set of exercise.sets) set.skipped = false
      }
      return activateWorkoutDraft(state.value, restored)
    }
    return startWorkout(date, skipped.splitId)
  }

  function saveDraft() {
    if (!state.value.draft) return
    completeWorkout(state.value.draft)
    const i = state.value.history.findIndex(w => w.id === state.value.draft!.id)
    if (i >= 0) state.value.history[i] = deepCopy(state.value.draft)
    else state.value.history.push(deepCopy(state.value.draft))
    state.value.draft = null
  }

  function editWorkout(id: string) {
    const w = [state.value.draft, ...(state.value.pausedDrafts ?? []), ...state.value.history].find(w => w?.id === id)
    if (w) activateWorkoutDraft(state.value, deepCopy(w))
  }

  function deleteWorkout(id: string) { state.value.history = state.value.history.filter(w => w.id !== id) }

  function muscleTotalsForWeek(anchor: Date) {
    const start = new Date(anchor); start.setHours(0,0,0,0); start.setDate(start.getDate() - start.getDay())
    const end = new Date(start); end.setDate(end.getDate() + 7)
    const totals: Record<string,{direct:number;partial:number}> = {}
    state.value.history.forEach(w => {
      const d = new Date(w.date + 'T12:00:00')
      if (d < start || d >= end || w.status === 'skipped') return
      w.exercises.forEach(ex => workingSetGroups(ex.sets).filter(group => group.some(s => s.done && !s.skipped)).forEach(() => {
        Object.entries(ex.credits || {}).forEach(([muscle, credit]) => {
          totals[muscle] ??= { direct: 0, partial: 0 }
          if (credit >= 1) totals[muscle].direct += credit
          else totals[muscle].partial += credit
        })
      }))
    })
    return totals
  }

  async function importState(raw: any, push = true) {
    if (!raw || raw.schemaVersion !== 3 || !Array.isArray(raw.library) || !Array.isArray(raw.history) || !raw.plan) {
      throw new Error('Not a LiftCycle schema-v3 export')
    }
    state.value = normalize(raw)
    persistLocal()
    if (push && userId.value) await useThisDevice()
  }

  function exportState() {
    const blob = new Blob([JSON.stringify(state.value, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `liftcycle-${new Date().toISOString().slice(0,10)}.json`; a.click(); URL.revokeObjectURL(url)
  }

  async function signIn(email: string) {
    if (!supabase) throw new Error('Cloud sync is not configured')
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: accountLinkOrigin(),
        shouldCreateUser: false,
      },
    })
    if (error) throw error
  }

  async function signOut() {
    if (localStorage.getItem(DIRTY_KEY)) throw new Error('You have unsynced Homebase changes. Sync or export a backup before signing out.')
    if (supabase) {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw error
    }
    applyingCloud = true
    try { state.value = deepCopy(EMPTY) } finally { applyingCloud = false }
    localStorage.removeItem(BASE_KEY)
    cloudBase = null
    localStorage.removeItem(LOCAL_KEY)
    localStorage.removeItem('homebase-rhythm-before-import')
  }

  return { state, hydrated, authReady, userId, userEmail, syncStatus, syncError, activeCycle, hydrateLocal, setSession, pullCloudOrSeed, pushCloud, useThisDevice, updateActiveCycle,
    addExercise, updateExercise, deleteExercise, addPlanItem, applyCycle, continueCycle, scheduledSplitForDate, workoutSplitsForDate, suggestion, startWorkout, startFreeformWorkout, skipWorkoutDraft, skipScheduledWorkout, resumeSkippedWorkout, saveDraft, editWorkout, deleteWorkout,
    repeatWorkout, muscleTotalsForWeek, saveReview, importState, exportState, signIn, signOut }
})
