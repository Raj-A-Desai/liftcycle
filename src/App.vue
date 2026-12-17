<script setup lang="ts">
import { newId } from './id'
import { computed, nextTick, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useLiftStore } from './store'
import RhythmView from './components/RhythmView.vue'
import GuideView from './components/GuideView.vue'
import TrainingHome from './components/TrainingHome.vue'
import TrainingAccess from './components/TrainingAccess.vue'
import { restoreSplit } from './splitDraft'
import DeviceLink from './components/DeviceLink.vue'
import { openDeviceLink } from './deviceAccess'
import ExerciseOptions from './components/ExerciseOptions.vue'
import WorkoutSets from './components/WorkoutSets.vue'
import WorkoutRecap from './components/WorkoutRecap.vue'
import RestTimer from './components/RestTimer.vue'
import { afterSet, clock, firstPendingExercise, restChoices, restFor } from './workoutFlow'
import { leaveSuperset, supersetGroups } from './supersets'
import { cleanDropLinks } from './dropSets'
import { liftTotals } from './liftInsights'
import ExerciseContext from './components/ExerciseContext.vue'
import { freshSet, previousWarmups } from './sessionTemplate'
import { entryUnit, exerciseSetProgress, skipRemainingSets, undoSkipRemaining, workoutProgress } from './workoutIntelligence'
import type { SkipUndo } from './workoutIntelligence'
import HomebaseBrand from './components/HomebaseBrand.vue'
import AmbientAtmosphere from './components/AmbientAtmosphere.vue'
import { dateKey, formatDate } from './rhythm'
import { refreshHomebaseCalendars } from './calendarSync'
import type { Exercise, LoggedExercise, LoggedSet, PlanItem } from './types'
import { MUSCLE_GROUPS, consistencyStats, muscleRows } from './metrics'
import LiftHistory from './components/LiftHistory.vue'
import { actualExerciseSummary } from './workoutSummary'

const store = useLiftStore()
const ambientEnabled = ref(true)
const reducedMotion = ref<'reduce' | 'no-preference'>('no-preference')
const pageVisibility = ref<DocumentVisibilityState>('visible')
const ambientRunning = computed(() => ambientEnabled.value && reducedMotion.value !== 'reduce' && pageVisibility.value === 'visible')
let cleanupAtmosphere = () => {}
onMounted(() => {
  try { ambientEnabled.value = localStorage.getItem('homebase-ambient-enabled') !== 'false' } catch { /* Storage can be unavailable in private browsing. */ }
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
  const updatePreference = () => { reducedMotion.value = preference.matches ? 'reduce' : 'no-preference' }
  const updateVisibility = () => { pageVisibility.value = document.visibilityState }
  updatePreference(); updateVisibility()
  preference.addEventListener('change', updatePreference)
  document.addEventListener('visibilitychange', updateVisibility)
  cleanupAtmosphere = () => {
    preference.removeEventListener('change', updatePreference)
    document.removeEventListener('visibilitychange', updateVisibility)
  }
})
onBeforeUnmount(() => cleanupAtmosphere())
watch(ambientEnabled, enabled => {
  try { localStorage.setItem('homebase-ambient-enabled', String(enabled)) } catch { /* Keep the control usable without storage. */ }
})
const tab = ref<'train'|'schedule'|'cycle'|'exercises'|'history'|'progress'>('train')
const section = ref<'rhythm'|'training'|'guide'>('rhythm')
const selectedDate = ref(dateKey())
const loggerOpen = ref(false)
const viewedWorkoutId = ref<string | null>(null)
const activeWorkout = computed(() => viewedWorkoutId.value
  ? store.state.history.find(w => w.id === viewedWorkoutId.value) ?? null
  : store.state.draft)
const isViewingCompleted = computed(() => viewedWorkoutId.value !== null)
const exerciseOptionsId = ref<string | null>(null)
const weightIncrements = [0.5, 2.5, 5]
const selectedWeightStep = ref<number | null>(null)
const weightStep = computed(() => selectedWeightStep.value ?? (activeWorkout.value?.unit === 'kg' ? 2.5 : 5))

function closeExerciseOptions(id: string) {
  const trigger = document.getElementById('exercise-options-trigger-'+id)
  trigger?.focus({ preventScroll: true })
  exerciseOptionsId.value = null
}
watch(loggerOpen, () => {
  exerciseOptionsId.value = null
  selectedWeightStep.value = null
})

function readRoute() {
  const parts = window.location.hash.replace('#/','').split('/')
  const route = parts[0]
  section.value = route === 'training' || route === 'guide' ? route : 'rhythm'
  if (!window.location.hash || window.location.hash === '#' || route === '' || route === 'today') {
    selectedDate.value = dateKey()
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + '#/rhythm')
  }
  if (['train','schedule','cycle','exercises','history','progress'].includes(parts[1] || '')) tab.value = parts[1] as typeof tab.value
  else if(section.value==='training')tab.value='train'
}
readRoute()
watch([section,tab],()=>{const hash = section.value === 'training' ? '#/training/'+tab.value : '#/'+section.value; if(window.location.hash !== hash) window.location.hash=hash})
onMounted(()=>window.addEventListener('hashchange',readRoute))
onBeforeUnmount(()=>window.removeEventListener('hashchange',readRoute))
function openFromRhythm(date: string, id?: string) {
  selectedDate.value=date; weekAnchor.value=new Date(date+'T12:00:00')
  currentExercise.value=-1
  viewedWorkoutId.value=null
  const pending=[store.state.draft, ...(store.state.pausedDrafts ?? [])].find(w=>w?.id===id)
  const history=store.state.history.find(w=>w.id===id)
  if(pending)store.editWorkout(pending.id)
  else if(history?.status==='skipped'){
    if (!store.resumeSkippedWorkout(history.id)) { startFor(date); return }
  }
  else if(history)viewedWorkoutId.value=history.id
  else { startFor(date); return }
  loggerOpen.value=true
}
// Restoring a local or synced draft should never interrupt the landing page.
watch(()=>store.state.draft?.id,id=>{if(!id && !isViewingCompleted.value)loggerOpen.value=false})
const showExerciseForm = ref(false)
const editingExerciseId = ref<string | null>(null)
const toastError = ref('')
const weekAnchor = ref(new Date())
const plannerView = ref<InstanceType<typeof RhythmView> | null>(null)
async function openRideLog() {
  selectedDate.value = dateKey()
  section.value = 'rhythm'
  await nextTick()
  await plannerView.value?.openBikeLog()
}
async function openBikeTrends() {
  section.value = 'training'
  tab.value = 'train'
  await nextTick()
  document.getElementById('bike-trends')?.focus()
}
const importInput = ref<HTMLInputElement | null>(null)
watch(selectedDate,value=>{weekAnchor.value=new Date(value+'T12:00:00')})

const muscles = [...MUSCLE_GROUPS]
const equipmentOptions = ['Dumbbells','Barbell','Kettlebell','Cable','Machine','Bodyweight','Resistance band','EZ bar','Smith machine','Other']

const exerciseForm = reactive({
  name: '', equipment: '', variation: '', loadMode: 'external' as Exercise['loadMode'], loadBasis: 'total' as Exercise['loadBasis'],
  unilateral: false, repMin: 6, repMax: 12, notes: '', credits: {} as Record<string, number>
})

function resetExerciseForm() {
  Object.assign(exerciseForm, { name:'', equipment:'', variation:'', loadMode:'external', loadBasis:'total', unilateral:false, repMin:6, repMax:12, notes:'', credits:{} })
  editingExerciseId.value = null
}

function submitExercise() {
  if (!exerciseForm.name.trim()) return
  const payload = JSON.parse(JSON.stringify(exerciseForm))
  if (editingExerciseId.value) store.updateExercise(editingExerciseId.value, payload)
  else store.addExercise(payload)
  resetExerciseForm(); showExerciseForm.value = false
}

function editExercise(ex: Exercise) {
  editingExerciseId.value = ex.id
  Object.assign(exerciseForm, JSON.parse(JSON.stringify(ex)))
  showExerciseForm.value = true
}

function setCredit(muscle: string, value: number) {
  if (value <= 0) delete exerciseForm.credits[muscle]
  else exerciseForm.credits[muscle] = value
}

function cycleItemExercise(item: PlanItem) { return store.state.library.find(e => e.id === item.exerciseId) }

function weekDates(anchor = weekAnchor.value) {
  const d = new Date(anchor); d.setHours(12,0,0,0); d.setDate(d.getDate() - d.getDay())
  return Array.from({length:7}, (_,i) => { const x = new Date(d); x.setDate(x.getDate()+i); return x })
}
function iso(d: Date) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }
function fmtDay(d: Date) { return d.toLocaleDateString(undefined,{weekday:'short',day:'numeric'}) }
function moveWeek(n: number) { const d = new Date(weekAnchor.value); d.setDate(d.getDate()+n*7); weekAnchor.value = d; selectedDate.value=iso(d) }

function workoutForDate(date: string) { return store.state.history.find(w => w.date === date && w.kind !== 'freeform') }
function scheduledName(date: string) { return workoutForDate(date)?.name ?? store.scheduledSplitForDate(date)?.name ?? 'Rest' }

const chooser = ref<HTMLDialogElement|null>(null)
const chooserDate = ref(dateKey())
function startFor(date: string) {
  chooserDate.value = date
  chooser.value?.showModal()
}
const choices = computed(() => chooserDate.value ? store.workoutSplitsForDate(chooserDate.value) : [])
function chooseSplit(id: string) {
  selectedDate.value = chooserDate.value
  if (!store.startWorkout(selectedDate.value, id)) return
  chooser.value?.close()
  viewedWorkoutId.value = null
  currentExercise.value = -1
  loggerOpen.value = true
}
function startToday(id: string) {
  chooserDate.value = dateKey()
  chooseSplit(id)
}
function repeatToday(id: string) {
  const draft = store.repeatWorkout(id,dateKey())
  if (!draft) return
  selectedDate.value = draft.date
  viewedWorkoutId.value = null
  currentExercise.value = -1
  loggerOpen.value = true
  void chooseExercise(-1)
}
function startFreeformWorkout(date = dateKey()) {
  selectedDate.value=date
  viewedWorkoutId.value=null
  currentExercise.value=-1
  store.startFreeformWorkout(date)
  loggerOpen.value=true
}

function startSelectedSplit(event: Event) {
  const select = event.target as HTMLSelectElement
  if (!select.value) return
  viewedWorkoutId.value=null
  currentExercise.value=-1
  if (store.startWorkout(selectedDate.value, select.value)) loggerOpen.value=true
  select.value=''
}

function addSet(exIndex: number, kind: 'work' | 'warmup' | 'drop' = 'work') {
  const ex = store.state.draft?.exercises[exIndex]; if (!ex || isViewingCompleted.value) return
  const warmup = kind === 'warmup'
  const last = kind === 'drop' ? ex.sets.at(-1) : ex.sets.filter(s => s.warmup === warmup && !s.dropFrom).at(-1)
  if (kind === 'drop' && (!last || last.warmup || last.skipped)) return
  const set = freshSet(last?.weight ?? 0, last?.reps ?? 8, warmup)
  if (kind === 'drop' && last) set.dropFrom = last.id
  const firstWork = ex.sets.findIndex(s => !s.warmup)
  if (warmup && firstWork >= 0) ex.sets.splice(firstWork, 0, set)
  else ex.sets.push(set)
}

function removeSet(exIndex: number, setIndex: number) {
  if (isViewingCompleted.value) return
  const ex = store.state.draft?.exercises[exIndex]
  const set = ex?.sets[setIndex]
  if (!ex || !set) return
  if (set.done && !window.confirm('Remove this completed set? This changes your workout log.')) return
  ex.sets.splice(setIndex, 1)
  cleanDropLinks(ex.sets)
  delete skipUndos[ex.id]
}
function resumeActiveDraft() {
  viewedWorkoutId.value=null
  currentExercise.value=-1
  loggerOpen.value=true
}
function reopenWorkout() {
  const id=viewedWorkoutId.value
  if(!id)return
  store.editWorkout(id)
  viewedWorkoutId.value=null
  currentExercise.value=-1
}
function warmupsFor(exIndex: number) {
  const draft = store.state.draft, ex = draft?.exercises[exIndex]
  return draft && ex ? previousWarmups(store.state.history, ex, draft.unit, draft.date, draft.id) : []
}

function loadWarmups(exIndex: number) {
  const ex = store.state.draft?.exercises[exIndex]
  if (!ex || isViewingCompleted.value || ex.sets.some(s => s.warmup)) return
  ex.sets.unshift(...warmupsFor(exIndex).map(s => freshSet(s.weight, s.reps, true)))
}

const restTimer = ref<InstanceType<typeof RestTimer> | null>(null)
const liveWorkout = computed(() => !isViewingCompleted.value && activeWorkout.value?.date === dateKey() &&
  !store.state.history.some(w => w.id === activeWorkout.value?.id))
function setRest(id: string, seconds: number) {
  store.state.restSecondsByExercise ??= {}
  store.state.restSecondsByExercise[id] = seconds
  if (!seconds) restTimer.value?.start('',0)
}
function onSetDone(ex: LoggedExercise, set: LoggedSet) {
  const workout = store.state.draft
  if (!workout || isViewingCompleted.value || !set.done) return
  set.skipped = false
  if (!liveWorkout.value || set.warmup) return
  const flow = afterSet(workout,ex,set)
  restTimer.value?.start(set.id, flow.rest ? restFor(store.state.restSecondsByExercise,ex.exerciseId) : 0)
  if (flow.next !== -1) void chooseExercise(flow.next)
  else void revealNextSet()
}
async function revealNextSet() {
  await nextTick()
  const card = workoutDialog.value?.querySelector<HTMLElement>('.drawer-card')
  const row = card?.querySelector<HTMLElement>('.lift-set.current')
  const footer = card?.querySelector<HTMLElement>('.workout-navigation')
  if (!row || !footer || !card) return
  const covered = row.getBoundingClientRect().bottom - footer.getBoundingClientRect().top
  if (covered > 0) card.scrollBy({top:covered + 10,behavior:reducedMotion.value==='reduce'?'instant':'smooth'})
}
const supersetPositions = computed(() => {
  const exercises = activeWorkout.value?.exercises ?? []
  const positions = new Map<string, { label: string; next: LoggedExercise }>()
  let number = 0
  for (const group of supersetGroups(exercises).values()) {
    number++
    group.forEach((ex, i) => positions.set(ex.id, {
      label: `Superset ${number} · ${i + 1} of ${group.length}`,
      next: group[(i + 1) % group.length],
    }))
  }
  return positions
})
const activeSuperset = computed(() => {
  const ex = activeWorkout.value?.exercises[currentExercise.value]
  return ex && supersetPositions.value.get(ex.id)
})

const exercisePickerOpen = ref(false)
const exerciseSearch = ref('')
const quickCreatingExercise = ref(false)
const quickExerciseName = ref('')
const quickEquipment = ref('Bodyweight')
const quickMuscle = ref('')
const availableSessionExercises = computed(() =>
  store.state.library
    .filter(ex => !activeWorkout.value?.exercises.some(item => item.exerciseId === ex.id))
    .filter(ex => ex.name.toLowerCase().includes(exerciseSearch.value.trim().toLowerCase()))
    .sort((a,b) => a.name.localeCompare(b.name))
    .slice(0, 10)
)
function openExercisePicker() {
  if(isViewingCompleted.value)return
  exercisePickerOpen.value=true
  quickCreatingExercise.value=false
  void chooseExercise(-1)
}
function createQuickExercise() {
  const name=quickExerciseName.value.trim()
  if(!name||!store.state.draft||isViewingCompleted.value)return
  const existing=store.state.library.find(ex=>ex.name.toLowerCase()===name.toLowerCase())
  if(existing){addExerciseToDraft(existing.id);return}
  const equipment=quickEquipment.value
  const created=store.addExercise({
    name,equipment,variation:'',loadMode:equipment==='Bodyweight'?'bodyweight':'external',
    loadBasis:'total',unilateral:false,repMin:8,repMax:15,notes:'',
    credits:quickMuscle.value?{[quickMuscle.value]:1}:{}
  })
  addExerciseToDraft(created.id)
}
function removeDraftExercise(index:number) {
  const draft=store.state.draft
  if(!draft||isViewingCompleted.value)return
  const ex=draft.exercises[index]
  if(!ex)return
  if(ex.sets.some(s=>s.done)&&!window.confirm(`Remove ${ex.name} and its logged sets from this workout?`))return
  leaveSuperset(draft.exercises, ex)
  draft.exercises.splice(index,1)
  delete skipUndos[ex.id]
  currentExercise.value=-1
}
function addExerciseToDraft(exerciseId: string) {
  const draft = store.state.draft; const ex = store.state.library.find(e => e.id === exerciseId); if (!draft || !ex || isViewingCompleted.value) return
  if (draft.exercises.some(e => e.exerciseId === exerciseId)) return
  const sug = store.suggestion(ex.id, ex.equipment, ex.variation, draft.date, draft.id)
  currentExercise.value=draft.exercises.length
  draft.exercises.push({
    id: newId(), exerciseId: ex.id, name: ex.name, equipment: ex.equipment, variation: ex.variation,
    loadMode: ex.loadMode, loadBasis: ex.loadBasis, unilateral: ex.unilateral, credits: JSON.parse(JSON.stringify(ex.credits)),
    sets: [{ id: newId(), weight: sug?.load ?? 0, reps: sug?.reps ?? ex.repMin, rir: null, warmup:false, done:false, skipped:false }]
  })
  exercisePickerOpen.value=false
  exerciseSearch.value=''
  quickCreatingExercise.value=false
  quickExerciseName.value=''
  quickEquipment.value='Bodyweight'
  quickMuscle.value=''
}

async function importJson(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]; if (!file) return
  try {
    const raw = JSON.parse(await file.text())
    if (store.userId && !window.confirm('Import this backup and replace your synced Homebase data? Export your current data first if needed.')) return
    await store.importState(raw, true)
  } catch (e:any) { alert(e?.message ?? 'Could not import that file.') }
  ;(ev.target as HTMLInputElement).value = ''
}

const progressRows = computed(() => muscleRows(store.state, weekAnchor.value))
const atTarget = computed(() => progressRows.value.filter(r => r.total >= r.target).length)
const consistency = computed(() => consistencyStats(store.state.history, new Date(), store.state.settings?.weeklyWorkoutGoal ?? 3))
function setMuscleTarget(muscle: string, value: number) {
  store.state.settings ??= { weeklyWorkoutGoal: 3, defaultMuscleTarget: 3, muscleTargets: {} }
  store.state.settings.muscleTargets[muscle] = Math.max(0.25, value || 3)
}
function updateGoal(value: number) {
  store.state.settings ??= { weeklyWorkoutGoal: 3, defaultMuscleTarget: 3, muscleTargets: {} }
  store.state.settings.weeklyWorkoutGoal = Math.max(1, Math.min(7, Math.round(value || 3)))
}

const activeCycleLabel = computed(() => store.activeCycle ? `${store.activeCycle.name} · ${store.activeCycle.weeks} weeks` : 'No active cycle')

const workoutDialog = ref<HTMLDialogElement|null>(null)
const workoutHeader = ref<HTMLElement|null>(null)
const workoutHeaderHeight = ref(120)
watch(workoutHeader, (element, _, onCleanup) => {
  if (!element) return
  const observer = new ResizeObserver(() => { workoutHeaderHeight.value = element.getBoundingClientRect().height })
  observer.observe(element)
  onCleanup(() => observer.disconnect())
})
const currentExercise = ref(-1)
const reasonOpen=reactive<Record<string,boolean>>({})
const skipReasons=['time','fatigue','discomfort','equipment unavailable','substituted exercise','other']
const skipUndos = reactive<Record<string,SkipUndo>>({})
watch(()=>store.state.draft?.exercises.length,length=>{currentExercise.value=Math.min(currentExercise.value,Math.max(0,(length || 1)-1))})
const sessionProgress = computed(()=>activeWorkout.value ? workoutProgress(activeWorkout.value) : {total:0,completed:0,resolved:0})
const sessionTotals = computed(()=>activeWorkout.value ? liftTotals(activeWorkout.value) : null)
const progressUnit = computed(() => activeWorkout.value ? entryUnit(activeWorkout.value) : 'sets')
const canRestoreSplit = computed(() => {
  const draft = store.state.draft
  return draft?.splitId && !draft.exercises.length && !store.state.history.some(w=>w.id===draft.id)
    && store.workoutSplitsForDate(draft.date).some(s=>s.id===draft.splitId)
})
const firstPending = computed(() => activeWorkout.value ? firstPendingExercise(activeWorkout.value) : -1)
const exerciseSegments = computed(() => activeWorkout.value?.exercises.map(ex => ({
  id: ex.id, name: ex.name, ...exerciseSetProgress(ex),
})) ?? [])
watch(()=>activeWorkout.value?.id,()=>{
  exerciseOptionsId.value=null
  currentExercise.value=-1
  exercisePickerOpen.value=activeWorkout.value?.kind==='freeform' && !activeWorkout.value.splitId && !activeWorkout.value.exercises.length
  exerciseSearch.value=''
  quickCreatingExercise.value=false
  for(const id of Object.keys(skipUndos))delete skipUndos[id]
})
watch([loggerOpen,()=>activeWorkout.value?.id],async()=>{await nextTick();if(loggerOpen.value&&activeWorkout.value){if(!workoutDialog.value?.open)workoutDialog.value?.showModal()}else workoutDialog.value?.close()})
async function chooseExercise(index:number) {
  exerciseOptionsId.value=null
  if(index >= 0)exercisePickerOpen.value=false
  currentExercise.value=index
  await nextTick()
  const card=workoutDialog.value?.querySelector<HTMLElement>('.drawer-card')
  card?.scrollTo({top:0,behavior:'instant'})
  if(index >= 0)card?.querySelector<HTMLElement>('.log-ex-main h3')?.focus({preventScroll:true})
}
function skipExercise(index:number) {const ex=store.state.draft?.exercises[index];if(!ex||isViewingCompleted.value)return;const undo=skipRemainingSets(ex);if(undo)skipUndos[ex.id]=undo}
function undoExercise(index:number) {const ex=store.state.draft?.exercises[index];if(ex&&skipUndos[ex.id]){undoSkipRemaining(ex,skipUndos[ex.id]!);delete skipUndos[ex.id];reasonOpen[ex.id]=false}}
function saveWorkout() {
  if (isViewingCompleted.value || !store.state.draft) return
  if(!store.state.draft.date) {
    window.alert('Choose a workout date under Session options.')
    return
  }
  if(store.state.draft.exercises.some(ex => ex.sets.some(s => s.done && (!Number.isInteger(s.reps) || s.reps < 1 || (s.rir != null && (s.rir < 0 || s.rir > 5)))))) {
    window.alert('Check completed sets for missing reps or RIR outside 0 to 5.')
    return
  }
  if(sessionProgress.value.completed===0){
    window.alert('Log at least one working set before finishing. Close this session to resume it later.')
    return
  }
  const remaining = sessionProgress.value.total - sessionProgress.value.resolved
  const unit = remaining === 1 ? (progressUnit.value === 'entries' ? 'entry' : 'set') : progressUnit.value
  if (remaining > 0 && !window.confirm(`Finish workout? ${remaining} unfinished working ${unit} will be marked skipped.`)) return
  const id = store.state.draft.id
  restTimer.value?.start('',0)
  store.saveDraft()
  viewedWorkoutId.value = id
  void chooseExercise(-1)
}
function skipWorkoutFromOptions() {
  const workout = store.state.draft
  if (isViewingCompleted.value || !workout) return
  const hasWork = workout.exercises.some(ex => ex.sets.some(s => !s.warmup && s.done && !s.skipped))
  if (!window.confirm(hasWork
    ? 'End this session early? Completed working sets will be kept, and remaining sets will be skipped.'
    : 'Skip this workout? It will appear as skipped in your training history.')) return
  store.skipWorkoutDraft(workout.id)
}
function refreshCalendarsWhenReady(){
  if (document.visibilityState === 'visible' && store.userId && store.syncStatus === 'synced') {
    void refreshHomebaseCalendars(store).catch(() => { /* Planner shows connection errors. */ })
  }
}
let calendarRefreshTimer: number | undefined
watch([()=>store.userId,()=>store.syncStatus],refreshCalendarsWhenReady)
onMounted(async () => { store.hydrateLocal(); try { await openDeviceLink() } catch (error) { toastError.value=(error as Error).message }; await store.setSession(); refreshCalendarsWhenReady() })
onMounted(() => {
  calendarRefreshTimer=window.setInterval(refreshCalendarsWhenReady, 15*60_000)
  window.addEventListener('focus',refreshCalendarsWhenReady)
  document.addEventListener('visibilitychange',refreshCalendarsWhenReady)
})
onBeforeUnmount(() => {
  window.clearInterval(calendarRefreshTimer)
  window.removeEventListener('focus',refreshCalendarsWhenReady)
  document.removeEventListener('visibilitychange',refreshCalendarsWhenReady)
})

// Keep notification intent through device restoration and the first cloud refresh.
const launchParams = new URLSearchParams(window.location.search)
const notificationWorkout = ref<{ date: string; owner: string } | null>(
  launchParams.has('workout') ? { date: launchParams.get('workout')!, owner: launchParams.get('owner') || '' } : null
)
function openNotificationWorkout() {
  const request = notificationWorkout.value
  if (!request || !store.hydrated || !store.authReady || store.syncStatus !== 'synced') return
  notificationWorkout.value = null
  const url = new URL(window.location.href)
  url.searchParams.delete('workout')
  url.searchParams.delete('owner')
  window.history.replaceState(null, '', url)
  section.value = 'training'
  tab.value = 'train'
  if (request.owner !== store.userId || !/^\d{4}-\d{2}-\d{2}$/.test(request.date)) return
  const history = store.state.history.find(w => w.date === request.date && w.kind !== 'freeform')
  if (history?.status === 'skipped') {
    toastError.value = 'This workout has already been skipped.'
    return
  }
  const draft = [store.state.draft, ...(store.state.pausedDrafts || [])].find(w => w?.date === request.date && w.kind !== 'freeform')
  if (!history && !draft && !store.scheduledSplitForDate(request.date)) {
    toastError.value = 'Your schedule has changed. Choose a workout from Training.'
    return
  }
  openFromRhythm(request.date, history?.id || draft?.id)
}
function receiveWorkoutNotification(event: MessageEvent) {
  if (event.data?.type !== 'homebase-workout') return
  section.value = 'training'
  tab.value = 'train'
  if (!event.data.date) return
  notificationWorkout.value = { date: event.data.date, owner: event.data.owner }
  // Refresh before acting on a notification delivered while another device was active.
  void store.pullCloudOrSeed().then(openNotificationWorkout).catch(() => {
    toastError.value = 'Connect to the internet to open this workout reminder.'
  })
}
watch([() => store.hydrated, () => store.authReady, () => store.syncStatus], openNotificationWorkout)
onMounted(() => navigator.serviceWorker?.addEventListener('message', receiveWorkoutNotification))
onBeforeUnmount(() => navigator.serviceWorker?.removeEventListener('message', receiveWorkoutNotification))

</script>

<template>
  <AmbientAtmosphere :running="ambientRunning" />
  <div class="app-shell" :class="{'training-section':section==='training'}">
    <header class="topbar">
      <div>
        <a class="homebase-brand" href="#/rhythm" aria-label="Homebase home" @click="selectedDate=dateKey();section='rhythm'"><HomebaseBrand /></a>
      </div>
      <div class="account-cluster">
        <div class="sync-pill" :class="store.syncStatus">
          <span class="dot"></span>
          {{ !store.authReady ? 'Reconnecting…' : store.userId ? store.syncStatus : 'Saved on this device' }}
        </div>
      </div>
    </header>

    <div v-if="store.syncError || toastError" class="error-note">{{ store.syncError || toastError }}</div>
    <nav class="homebase-nav" aria-label="Homebase features">
      <button :class="{active:section==='rhythm'}" :aria-current="section==='rhythm'?'page':undefined" @click="section='rhythm'"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 4h2m4 0h2"/></svg>Planner<span>Your day & week</span></button>
      <button :class="{active:section==='training'}" :aria-current="section==='training'?'page':undefined" @click="section='training';tab='train'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14m12-14v14M3 8v8m18-8v8M6 12h12"/></svg>Training<span>Your training</span></button>
      <button :class="{active:section==='guide'}" :aria-current="section==='guide'?'page':undefined" @click="section='guide'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7a3 3 0 013 3v14a4 4 0 00-4-2H4V4zm10 3a3 3 0 013-3h3v15h-3a4 4 0 00-3 2"/></svg>Guide<span>Reflect & adjust</span></button>
      <button v-if="store.state.draft" class="resume-session" @click="resumeActiveDraft">Resume {{ store.state.draft.name }}</button>
    </nav>
    <div class="feature-content">
    <GuideView v-if="section==='guide' && store.hydrated" />
    <RhythmView ref="plannerView" @bike-trends="openBikeTrends" v-if="section==='rhythm' && store.hydrated" v-model:selected-date="selectedDate" @workout="openFromRhythm" @training="section='training';tab='progress'" />
    <nav v-if="section==='training'" class="tabs training-navigation" aria-label="Training pages">
      <button :class="{active:tab==='train'}" :aria-current="tab==='train'?'page':undefined" @click="tab='train'">Train</button>
      <button :class="{active:tab==='history'||tab==='progress'}" :aria-current="tab==='history'||tab==='progress'?'page':undefined" @click="tab='history'">History</button>
      <button :class="{active:['cycle','schedule','exercises'].includes(tab)}" :aria-current="['cycle','schedule','exercises'].includes(tab)?'page':undefined" @click="tab='cycle'">Program</button>
    </nav>
    <nav v-if="section==='training' && ['cycle','schedule','exercises'].includes(tab)" class="program-navigation" aria-label="Program tools"><button class="text-btn" :aria-current="tab==='cycle'?'page':undefined" @click="tab='cycle'">Plan & cycle</button><button class="text-btn" :aria-current="tab==='schedule'?'page':undefined" @click="tab='schedule'">Training week</button><button class="text-btn" :aria-current="tab==='exercises'?'page':undefined" @click="tab='exercises'">Exercise library</button><button class="text-btn" @click="tab='progress'">Muscle targets</button></nav>

    <main v-if="section==='training'">
      <TrainingAccess v-if="!loggerOpen" :history-page="tab==='history'" />
      <TrainingHome v-if="tab==='train'" @ride-log="openRideLog" @workout="openFromRhythm" @start="startToday"
        @repeat="repeatToday" @goal="updateGoal" @manage="tab='cycle'" @history="tab='history'"
        @progress="selectedDate=dateKey();weekAnchor=new Date();tab='progress'"
        @schedule="selectedDate=dateKey();weekAnchor=new Date();tab='schedule'"
        @freeform="startFreeformWorkout" @new-cycle="store.state.plan.startDate=dateKey();tab='cycle'" />
      <section v-else-if="tab==='schedule'" class="page">
        <div class="section-head">
          <div>
            <div class="eyebrow">LIFTCYCLE</div>
            <h1>Your training week</h1>
            <p>Your cycle, workouts, and progress—connected to Planner.</p>
          </div>
          <div class="head-actions">
            <button class="ghost" @click="moveWeek(-1)">←</button>
            <button class="ghost" @click="weekAnchor=new Date();selectedDate=dateKey()">Today</button>
            <button class="ghost" @click="moveWeek(1)">→</button>
          </div>
        </div>

        <div class="cycle-banner"><span>{{ activeCycleLabel }}</span><button class="text-btn" @click="tab='cycle'">Edit cycle</button></div>

        <div class="week-grid">
          <article v-for="d in weekDates()" :key="iso(d)" class="day-card" :class="{today:iso(d)===iso(new Date()), 'is-skipped':workoutForDate(iso(d))?.status==='skipped'}" @click="selectedDate=iso(d)">
            <div class="day-label">{{ fmtDay(d) }}</div>
            <div class="scheduled">{{ scheduledName(iso(d)) }}</div>
            <small v-if="store.state.history.some(w=>w.date===iso(d)&&w.kind==='freeform'&&w.status!=='skipped')" class="freeform-day-label">✓ Freeform logged</small>
            <template v-if="workoutForDate(iso(d))?.status === 'skipped'">
              <span class="skipped-badge">Skipped</span>
              <button class="restore-workout" :aria-label="`Restore ${scheduledName(iso(d))} workout on ${fmtDay(d)}`" @click.stop="store.deleteWorkout(workoutForDate(iso(d))!.id)">Restore</button>
            </template>
            <template v-else-if="workoutForDate(iso(d))">
              <div class="completed-badge">✓ Logged</div>
              <button class="ghost full" @click.stop="openFromRhythm(iso(d),workoutForDate(iso(d))!.id); tab='history'">View workout</button>
            </template>
            <template v-else-if="scheduledName(iso(d))!=='Rest'">
              <button class="primary full" @click.stop="startFor(iso(d))">Log workout</button>
              <button class="ghost full small" @click.stop="store.skipScheduledWorkout(iso(d))">Skip workout</button>
            </template>
            <div v-else class="rest">Rest</div>
          </article>
        </div>

        <section v-if="workoutForDate(selectedDate) && workoutForDate(selectedDate)!.status !== 'skipped'" class="panel" style="margin-top: 1rem">
          <div class="panel-head"><div><h2>{{ workoutForDate(selectedDate)!.name }} · {{ selectedDate }}</h2><p>Actual logged working sets, not plan targets. Warmups are excluded.</p></div><button class="ghost" @click="store.editWorkout(workoutForDate(selectedDate)!.id); loggerOpen=true; tab='history'">Edit workout</button></div>
          <div v-for="ex in workoutForDate(selectedDate)!.exercises" :key="ex.id" class="plan-item">
            <div><strong>{{ ex.name }}</strong><small>{{ ex.equipment }}{{ ex.loadBasis==='per-hand' ? ' · per hand' : '' }}</small></div>
            <div class="workout-summary"><strong>{{ actualExerciseSummary(ex, workoutForDate(selectedDate)!.unit).work }}</strong><small>{{ actualExerciseSummary(ex, workoutForDate(selectedDate)!.unit).note }}</small></div>
          </div>
        </section>

        <div class="quick-log">
          <input v-model="selectedDate" type="date" />
          <button class="ghost" @click="startFreeformWorkout(selectedDate)">+ Freeform workout</button>
          <select @change="startSelectedSplit">
            <option value="">Log another workout…</option>
            <option v-for="s in selectedDate ? store.workoutSplitsForDate(selectedDate) : []" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </div>
      </section>

      <section v-else-if="tab==='cycle'" class="page">
        <div class="section-head">
          <div><div class="eyebrow">BUILD YOUR PLAN</div><h1>{{ store.state.plan.name }}</h1><p>Choose your days and exercises, then apply your cycle. Incomplete Pull or Legs days are allowed.</p></div>
          <div class="head-actions"><button v-if="store.activeCycle" class="ghost" @click="store.updateActiveCycle()">Publish future update</button><button class="primary" @click="store.applyCycle()">Apply new cycle</button></div>
        </div>
        <div class="safety-banner"><strong>Future-only updates</strong><span>Publish a new plan version for upcoming sessions. Previous versions and logged workouts stay unchanged.</span></div>
        <div class="settings-row">
          <label>Start date <input v-model="store.state.plan.startDate" type="date" /></label>
          <label>Weeks <input v-model.number="store.state.plan.weeks" type="number" min="1" max="20" /></label>
          <label>Name <input v-model="store.state.plan.name" /></label>
        </div>
        <div class="weekday-builder">
          <label v-for="(d,i) in ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']" :key="d"><span>{{ d }}</span><select v-model="store.state.plan.days[i]"><option value="">Rest</option><option v-for="s in store.state.plan.splits" :key="s.id" :value="s.id">{{ s.name }}</option></select></label>
        </div>
        <div class="split-grid">
          <article v-for="split in store.state.plan.splits" :key="split.id" class="panel">
            <div class="panel-head"><div><h2>{{ split.name }}</h2><span>{{ split.items.length }} exercises</span></div></div>
            <div v-if="!split.items.length" class="empty-small">No movements yet. You can still apply this cycle and fill this day later.</div>
            <div v-for="item in split.items" :key="item.id" class="plan-item">
              <div><strong>{{ cycleItemExercise(item)?.name }}</strong><small>{{ item.equipment || cycleItemExercise(item)?.equipment || 'Choose equipment while logging' }}</small></div>
              <div class="plan-controls"><label>sets<input v-model.number="item.sets" type="number" min="1" /></label><label>reps<input v-model.number="item.reps" type="number" min="1" /></label><label>Equipment (optional)<select v-model="item.equipment"><option value="">Choose while logging</option><option v-for="eq in equipmentOptions" :key="eq" :value="eq">{{ eq }}</option></select></label></div>
            </div>
            <select class="full-select" @change="store.addPlanItem(split.id, ($event.target as HTMLSelectElement).value); ($event.target as HTMLSelectElement).value=''">
              <option value="">+ Add exercise</option><option v-for="e in store.state.library.filter(e=>!split.items.some(i=>i.exerciseId===e.id))" :key="e.id" :value="e.id">{{ e.name }}</option>
            </select>
          </article>
        </div>
      </section>

      <section v-else-if="tab==='exercises'" class="page">
        <div class="section-head"><div><div class="eyebrow">YOUR MOVEMENT LIBRARY</div><h1>Exercises</h1><p>Define how each exercise contributes to muscle-group volume. Sets, reps and load belong in the workout log—not here.</p></div><button class="primary" @click="resetExerciseForm(); showExerciseForm=true">Create exercise</button></div>
        <div v-if="showExerciseForm" class="panel form-panel">
          <div class="form-grid"><label>Name<input v-model="exerciseForm.name" /></label><label>Preferred equipment (optional)<input v-model="exerciseForm.equipment" placeholder="Choose while logging" list="equipment-list" /></label><label>Variation<input v-model="exerciseForm.variation" placeholder="Flat bench, neutral grip…" /></label><label>Rep range<div class="inline"><input v-model.number="exerciseForm.repMin" type="number" min="1" /><span>–</span><input v-model.number="exerciseForm.repMax" type="number" min="1" /></div></label><label>Load mode<select v-model="exerciseForm.loadMode"><option value="external">External load</option><option value="bodyweight">Bodyweight</option><option value="weighted">Weighted bodyweight</option></select></label><label>Load basis<select v-model="exerciseForm.loadBasis"><option value="total">Total</option><option value="per-hand">Per hand</option></select></label></div>
          <datalist id="equipment-list"><option v-for="eq in equipmentOptions" :key="eq" :value="eq" /></datalist>
          <h3>Muscle set credits</h3><p class="muted">Use 1.0 for a direct set, 0.5 or 0.25 for partial contribution.</p>
          <div class="credit-grid"><label v-for="m in muscles" :key="m"><span>{{ m }}</span><select :value="exerciseForm.credits[m]||0" @change="setCredit(m, Number(($event.target as HTMLSelectElement).value))"><option :value="0">—</option><option :value="1">1.0</option><option :value="0.75">0.75</option><option :value="0.5">0.5</option><option :value="0.25">0.25</option></select></label></div>
          <label>Notes<textarea v-model="exerciseForm.notes" rows="2"></textarea></label>
          <div class="modal-actions"><button class="ghost" @click="showExerciseForm=false; resetExerciseForm()">Cancel</button><button class="primary" @click="submitExercise">{{ editingExerciseId ? 'Save changes' : 'Create exercise' }}</button></div>
        </div>
        <div class="exercise-list">
          <article v-for="ex in store.state.library" :key="ex.id" class="exercise-card">
            <div><h3>{{ ex.name }}</h3><p>{{ [ex.equipment,ex.variation].filter(Boolean).join(' · ') }}</p><div class="chips"><span v-for="(v,m) in ex.credits" :key="m">{{ m }} ×{{ v }}</span></div></div>
            <div class="row-actions"><button class="ghost small" @click="editExercise(ex)">Edit</button><button class="danger small" @click="store.deleteExercise(ex.id)">Delete</button></div>
          </article>
          <div v-if="!store.state.library.length" class="empty">No seeded library. Create only the exercises you actually use.</div>
        </div>
      </section>

      <LiftHistory v-else-if="tab==='history'" @progress="tab='progress'" @workout="openFromRhythm" @repeat="repeatToday" />

      <section v-else class="page">
        <div class="section-head"><div><div class="eyebrow">WEEKLY MUSCLE SETS</div><h1>Weekly muscle sets</h1><p>Warmups are excluded. Direct and partial set credits are tracked separately.</p></div><div class="head-actions"><button class="ghost" @click="moveWeek(-1)">←</button><button class="ghost" @click="weekAnchor=new Date();selectedDate=dateKey()">This week</button><button class="ghost" @click="moveWeek(1)">→</button></div></div>
        <div class="progress-hero">
          <article class="metric-card muscle-metric">
            <div class="metric-top"><span class="metric-icon">◎</span><span class="metric-tag">WEEKLY PROGRESS</span></div>
            <div class="metric-label">Muscles at target</div>
            <div class="metric-number">{{ atTarget }}<span> / {{ progressRows.length }}</span></div>
            <div class="metric-description">Your muscles with at least their planned weekly sets.</div>
            <div class="metric-track"><div :style="{width: progressRows.length ? Math.min(100,atTarget/progressRows.length*100)+'%' : '0%'}"></div></div>
          </article>
          <article class="metric-card consistency-metric">
            <div class="metric-top"><span class="metric-icon">↗</span><span class="metric-tag">LAST FOUR WEEKS</span></div>
            <div class="metric-label">Workout consistency</div>
            <div class="metric-number">{{ consistency.average.toFixed(1) }}<span> / week</span></div>
            <div class="metric-description">{{ consistency.goalWeeks }} / {{ consistency.completedWeeks }} completed weeks met your workout goal.</div>
            <div class="goal-setting"><label>Weekly goal<select :value="store.state.settings?.weeklyWorkoutGoal ?? 3" @change="updateGoal(Number(($event.target as HTMLSelectElement).value))"><option v-for="n in 7" :key="n" :value="n">{{ n }} {{ n===1?'workout':'workouts' }}</option></select></label></div>
          </article>
        </div>
        <div class="volume-head"><div><div class="eyebrow">WEEKLY VOLUME</div><h2>Muscle targets</h2><p>Direct + partial credits count; warmup sets are excluded.</p></div><span class="target-caption">Default {{ store.state.settings?.defaultMuscleTarget ?? 3 }} sets / week</span></div>
        <div class="muscle-grid">
          <article v-for="row in progressRows" :key="row.muscle" class="muscle-card" :class="{hit:row.total>=row.target}">
            <div class="muscle-card-top"><strong>{{ row.muscle }}</strong><span class="target-status">{{ row.total>=row.target ? '✓ Target met' : Number((row.target-row.total).toFixed(2))+' to go' }}</span></div>
            <div class="muscle-numbers"><span>{{ Number(row.total.toFixed(2)) }}</span><small>/ {{ row.target }} sets</small></div>
            <div class="muscle-track"><div :style="{width: Math.min(100,row.target ? row.total/row.target*100 : 100)+'%'}"></div></div>
            <div class="muscle-card-footer"><span>{{ Number(row.direct.toFixed(2)) }} direct · {{ Number(row.partial.toFixed(2)) }} partial</span><label>Goal<input type="number" min="0.25" max="30" step="0.25" :value="row.target" @change="setMuscleTarget(row.muscle,Number(($event.target as HTMLInputElement).value))" /></label></div>
          </article>
          <div v-if="!progressRows.length" class="empty">Create exercises with muscle credits to set your weekly targets.</div>
        </div>
      </section>
    </main>

    </div>
    <datalist id="workout-equipment"><option v-for="eq in equipmentOptions" :key="eq" :value="eq" /></datalist>
    <dialog v-if="activeWorkout && loggerOpen" ref="workoutDialog" class="workout-drawer" :aria-label="isViewingCompleted ? 'View completed workout' : 'Log workout'" @cancel="loggerOpen=false" @close="loggerOpen=false">
      <div class="drawer-card" :style="{'--workout-header-height':workoutHeaderHeight+'px'}">
        <div ref="workoutHeader" class="drawer-head">
          <div class="workout-header-main">
            <div class="workout-heading-row">
              <input class="workout-title" v-model="activeWorkout.name" :disabled="isViewingCompleted" aria-label="Workout name" />
              <button type="button" class="ghost workout-close" autofocus @click="loggerOpen=false">Close</button>
            </div>
            <div class="workout-progress-row">
              <div class="workout-segments" role="group" aria-label="Working set progress by exercise">
                <button v-for="(segment,i) in exerciseSegments" :key="segment.id" type="button"
                  :class="{selected:currentExercise===i,complete:segment.total>0&&segment.completed===segment.total}"
                  :aria-current="currentExercise===i?'step':undefined"
                  :aria-label="`${segment.name}: ${segment.completed} of ${segment.total} working ${progressUnit} completed`"
                  :title="`${segment.name}: ${segment.completed} / ${segment.total} complete`"
                  @click="chooseExercise(i)">
                  <span class="workout-segment-fill" :style="{width:(segment.total?segment.completed/segment.total*100:0)+'%'}"></span>
                  <span v-if="segment.skipped" class="workout-segment-skipped" :style="{left:(segment.total?segment.completed/segment.total*100:0)+'%',width:(segment.total?segment.skipped/segment.total*100:0)+'%'}"></span>
                </button>
              </div>
              <span class="workout-progress-count" aria-live="polite">{{ sessionProgress.completed }} / {{ sessionProgress.total }} {{ progressUnit }}</span>
            </div>
          </div>
        </div>

        <div class="workout-workspace" :class="{'at-overview':currentExercise===-1}">
          <aside v-if="currentExercise!==-1" class="workout-overview">
            <div class="eyebrow">Your session</div>
            <p v-if="sessionTotals">{{ sessionTotals.reps }} reps<template v-if="sessionTotals.volume"> · {{ sessionTotals.volume.toLocaleString() }} {{ activeWorkout.unit }} volume</template></p>
            <nav aria-label="Workout exercises">
              <button type="button" class="overview-link" @click="chooseExercise(-1)"><span>⌂</span>Session overview</button>
              <button v-for="(ex,i) in activeWorkout.exercises" :key="ex.id" :class="{selected:currentExercise===i}" :aria-pressed="currentExercise===i" @click="chooseExercise(i)">
                <span>{{ String(i+1).padStart(2,'0') }}</span>{{ ex.name }}
                <small>{{ exerciseSegments[i].completed }} / {{ exerciseSegments[i].total }} {{ progressUnit }}<template v-if="ex.supersetId"> · {{ supersetPositions.get(ex.id)?.label }}</template></small>
              </button>
            </nav>
          </aside>
          <div class="workout-main">
        <section v-if="currentExercise===-1 && (!exercisePickerOpen || isViewingCompleted)" class="session-overview-panel">
          <template v-if="isViewingCompleted">
            <WorkoutRecap :workout="activeWorkout" />
            <div class="lift-row recap-actions">
              <button v-if="sessionProgress.completed" class="ghost" @click="repeatToday(activeWorkout.id)">↻ Repeat today</button>
              <button class="text-btn" @click="reopenWorkout">Reopen workout</button>
            </div>
          </template>
          <template v-else>
            <div class="eyebrow">{{ formatDate(activeWorkout.date,{weekday:'short',month:'short',day:'numeric',year:'numeric'}) }} · {{ activeWorkout.exercises.length }} exercises</div>
            <h2>Session overview</h2>
            <p v-if="sessionTotals && sessionProgress.completed">{{ sessionTotals.sets }} working {{ sessionTotals.sets===1 ? 'set' : 'sets' }} · {{ sessionTotals.reps }} reps<template v-if="sessionTotals.volume"> · {{ sessionTotals.volume.toLocaleString() }} {{ activeWorkout.unit }} volume</template></p>
            <p v-else-if="activeWorkout.repeatedFrom">Fresh sets from a previous workout. Your schedule stays in place.</p>
            <p v-else-if="activeWorkout.exercises.length">Choose any exercise to start. Your sets save as you go.</p>
          </template>
          <template v-if="!activeWorkout.exercises.length && !isViewingCompleted">
            <TrainingAccess v-if="activeWorkout.splitId" />
            <button v-if="canRestoreSplit" class="primary" @click="restoreSplit(store.state,activeWorkout)">Load exercises from plan</button>
            <div v-else class="freeform-empty-state"><h3>Your session is empty</h3><p>Add a movement and log your sets as you go. Bodyweight exercises need zero added weight.</p></div>
          </template>
          <div class="overview-exercise-list">
            <button v-for="(ex,i) in activeWorkout.exercises" :key="ex.id" type="button" @click="chooseExercise(i)" :aria-label="'View '+ex.name">
              <span class="overview-index">{{ String(i+1).padStart(2,'0') }}</span>
              <span class="overview-exercise-info">
                <strong>{{ ex.name }}</strong>
                <small v-if="isViewingCompleted">{{ actualExerciseSummary(ex,activeWorkout.unit).work }}</small>
                <small v-else>{{ [ex.equipment, ex.variation].filter(Boolean).join(' · ') || 'Exercise' }}</small>
                <small v-if="ex.supersetId" class="superset-caption">{{ supersetPositions.get(ex.id)?.label }}</small>
              </span>
              <span class="overview-progress">{{ exerciseSegments[i].completed }} / {{ exerciseSegments[i].total }}
                <span class="mini-sets" aria-hidden="true"><i v-for="set in ex.sets.filter(s=>!s.warmup)" :key="set.id" :class="{done:set.done,skipped:set.skipped}"></i></span>
              </span>
              <span class="overview-chevron" aria-hidden="true">→</span>
            </button>
          </div>
          <button v-if="!isViewingCompleted" type="button" class="ghost session-add-trigger" @click="openExercisePicker">+ Add or create exercise</button>
        </section>
        <section v-if="exercisePickerOpen && !isViewingCompleted" class="session-exercise-picker" aria-label="Add exercise to workout">
          <div class="session-exercise-picker-head"><h3>Add an exercise</h3><button type="button" class="text-btn" @click="exercisePickerOpen=false">Close</button></div>
          <label>Search your exercise library<input v-model="exerciseSearch" type="search" placeholder="Search exercises…" autocomplete="off" /></label>
          <div class="session-exercise-results">
            <button v-for="exercise in availableSessionExercises" :key="exercise.id" type="button" @click="addExerciseToDraft(exercise.id)">
              <strong>+ {{ exercise.name }}</strong><small>{{ exercise.equipment || 'Equipment not set' }}</small>
            </button>
            <p v-if="!availableSessionExercises.length" class="muted">No matching unused exercises.</p>
          </div>
          <button v-if="!quickCreatingExercise" type="button" class="text-btn session-create-trigger" @click="quickCreatingExercise=true;quickExerciseName=exerciseSearch">+ Create a new exercise</button>
          <div v-else class="session-quick-create">
            <label>Exercise name<input v-model="quickExerciseName" placeholder="e.g. Hindu push-up" @keyup.enter="createQuickExercise" /></label>
            <div class="session-quick-create-fields">
              <label>Equipment<select v-model="quickEquipment"><option v-for="item in equipmentOptions" :key="item" :value="item">{{ item }}</option></select></label>
              <label>Primary muscle · optional<select v-model="quickMuscle"><option value="">Choose later</option><option v-for="muscle in muscles" :key="muscle" :value="muscle">{{ muscle }}</option></select></label>
            </div>
            <p class="muted">Saved to your library for future workouts. Edit muscle credits in the Exercise Library anytime.</p>
            <button type="button" class="primary" :disabled="!quickExerciseName.trim()" @click="createQuickExercise">Create & add to workout</button>
          </div>
        </section>
        <template v-for="(ex,ei) in activeWorkout.exercises" :key="ex.id">
        <article v-if="currentExercise===ei" class="log-exercise mobile-active">
          <div class="log-ex-head">
            <div class="log-ex-main">
              <h3 tabindex="-1">{{ ex.name }}</h3>
              <small v-if="ex.equipment || ex.variation" class="current-exercise-setup">{{ [ex.equipment,ex.variation].filter(Boolean).join(' · ') }}</small>
            </div>
            <button type="button" class="ghost exercise-options-trigger" :aria-label="exerciseOptionsId===ex.id ? 'Hide options' : 'Exercise options'" :id="'exercise-options-trigger-'+ex.id"
              :aria-expanded="exerciseOptionsId===ex.id" :aria-controls="'exercise-options-'+ex.id"
              @click="exerciseOptionsId=exerciseOptionsId===ex.id?null:ex.id">
              {{ exerciseOptionsId===ex.id ? 'Close' : 'Options' }}
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
            </button>
          </div>
          <ExerciseOptions v-if="exerciseOptionsId===ex.id" :exercise="ex" :workout="activeWorkout" :read-only="isViewingCompleted"
            @close="closeExerciseOptions(ex.id)" @skip="skipExercise(ei);closeExerciseOptions(ex.id)" @remove="removeDraftExercise(ei)" />
          <div v-if="activeSuperset" class="superset-nav">
            <span>{{ activeSuperset.label }}</span>
            <button class="text-btn" :aria-label="'Go to '+activeSuperset.next.name+' in superset'"
              @click="chooseExercise(activeWorkout.exercises.indexOf(activeSuperset.next))">{{ activeSuperset.next.name }} →</button>
          </div>
          <div v-if="isViewingCompleted" class="lift-row"><span class="muted">Read-only</span><button class="text-btn" @click="reopenWorkout">Reopen workout</button></div>
          <ExerciseContext :exercise="ex" :workout="activeWorkout" :historical="isViewingCompleted" />
          <div v-if="skipUndos[ex.id] || ex.endedAt" class="skip-notice" role="status">Remaining working sets skipped<button v-if="!isViewingCompleted && skipUndos[ex.id]" class="text-btn" @click="undoExercise(ei)">Undo</button><button v-if="!isViewingCompleted" class="text-btn" @click="reasonOpen[ex.id]=!reasonOpen[ex.id]">{{ ex.skipReason?'Edit reason':'Add reason' }}</button><small v-if="ex.skipReason"> · {{ ex.skipReason }}</small><label v-if="!isViewingCompleted && reasonOpen[ex.id]">Reason · optional<select v-model="ex.skipReason" :aria-label="ex.name+' skip reason'"><option :value="undefined">No reason</option><option v-for="reason in skipReasons" :key="reason" :value="reason">{{ reason }}</option></select></label></div>
          <div v-if="!isViewingCompleted" class="lift-tools">
            <label v-if="liveWorkout" class="lift-rest-setting">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="14" r="8" /><path d="M9 2h6m-3 0v4m0 8 3-3m3-3 2-2"/></svg>
              Rest
              <select :aria-label="ex.name+' rest duration'" :value="restFor(store.state.restSecondsByExercise,ex.exerciseId)" @change="setRest(ex.exerciseId,Number(($event.target as HTMLSelectElement).value))">
                <option v-for="n in restChoices" :key="n" :value="n">{{ n ? clock(n) : 'Off' }}</option>
              </select>
            </label>
            <div v-if="ex.sets.length" class="weight-increments" role="group" aria-label="Weight increment">
              <span>Step</span>
              <div><button v-for="step in weightIncrements" :key="step" type="button" :aria-pressed="step===weightStep" @click="selectedWeightStep=step">{{ step }}</button></div>
            </div>
          </div>
          <WorkoutSets :exercise="ex" :workout="activeWorkout" :step="weightStep" :read-only="isViewingCompleted" @check="onSetDone(ex,$event)" @remove="removeSet(ei,$event)" />
          <div v-if="!isViewingCompleted" class="lift-add">
            <button class="text-btn" @click="addSet(ei,'warmup')">+ Warmup</button>
            <button v-if="!ex.sets.some(s=>s.warmup) && warmupsFor(ei).length" class="text-btn muted" @click="loadWarmups(ei)">Use previous warmups</button>
            <button v-if="ex.sets.length && !ex.sets.at(-1)?.warmup && !ex.sets.at(-1)?.skipped" class="text-btn" @click="addSet(ei,'drop')">+ Drop set</button>
            <button class="text-btn" @click="addSet(ei)">+ Working set</button>
          </div>
        </article>
        </template>
        <details v-if="!isViewingCompleted && !exercisePickerOpen" class="session-extras"><summary>Session options</summary><label class="session-date-field">Workout date<input v-model="activeWorkout.date" type="date" aria-label="Workout date" /></label><button type="button" class="ghost session-add-trigger" @click="openExercisePicker">+ Add or create exercise</button>
        <textarea aria-label="Workout notes" v-model="activeWorkout.notes" placeholder="Workout notes" rows="2"></textarea>
        <button type="button" class="text-btn session-skip-action" @click="skipWorkoutFromOptions">Skip workout</button>
        </details>
        <div v-else-if="activeWorkout.notes" class="session-readonly-notes"><strong>Session notes</strong><p>{{ activeWorkout.notes }}</p></div>
        </div></div>
        <div class="drawer-actions workout-navigation">
          <RestTimer v-if="liveWorkout" ref="restTimer" :workout="activeWorkout" />
          <button v-if="exercisePickerOpen" class="ghost nav-previous" @click="exercisePickerOpen=false">← Overview</button>
          <button v-else-if="currentExercise===-1 && !sessionProgress.completed && !isViewingCompleted" class="primary start-sets"
            @click="activeWorkout.exercises.length ? chooseExercise(Math.max(0,firstPending)) : openExercisePicker()">{{ activeWorkout.exercises.length?'Start sets →':'Add exercise' }}</button>
          <template v-else>
            <button v-if="currentExercise!==-1" class="ghost nav-previous" @click="chooseExercise(currentExercise-1)">{{ currentExercise===0 ? '← Overview' : '← Previous' }}</button>
            <div class="navigation-center">
              <button v-if="!isViewingCompleted" class="primary finish-session-btn" :disabled="!sessionProgress.completed" @click="saveWorkout">Finish</button>
              <button v-else class="primary finish-session-btn" @click="loggerOpen=false">Done</button>
              <span v-if="currentExercise!==-1" class="nav-progress">{{ currentExercise+1 }} / {{ activeWorkout.exercises.length }}</span>
            </div>
            <button class="ghost nav-next" :disabled="!activeWorkout.exercises.length" @click="chooseExercise(currentExercise===-1 ? Math.max(0,firstPending) : currentExercise===activeWorkout.exercises.length-1?-1:currentExercise+1)">{{ currentExercise===-1 ? (isViewingCompleted || firstPending<0?'View sets →':'Resume →') : currentExercise===activeWorkout.exercises.length-1?'Overview →':'Next →' }}</button>
          </template>
        </div>
      </div>
    </dialog>

    <dialog ref="chooser" class="workout-choice" aria-labelledby="choose-title">
      <header><h2 id="choose-title">Choose your workout</h2><button class="ghost" @click="chooser?.close()">Close</button></header>
      <label>Workout date<input type="date" v-model="chooserDate" required /></label>
      <TrainingAccess v-if="!choices.length" />
      <p v-if="chooserDate && !choices.length && (store.state.library.length || store.syncStatus==='synced')" class="muted">Add exercises to a split in Program, or start an empty workout.</p>
      <button v-for="split in choices" :key="split.id" :disabled="!chooserDate" @click="chooseSplit(split.id)"><strong>{{ split.name }}</strong><small>{{ store.scheduledSplitForDate(chooserDate)?.id === split.id ? 'Scheduled · ' : '' }}{{ split.items.length }} exercises</small></button>
      <button :disabled="!chooserDate" @click="chooser?.close();startFreeformWorkout(chooserDate)"><strong>Empty workout</strong><small>Add exercises as you go</small></button>
    </dialog>
    <footer>
      <div><strong class="footer-wordmark">homebase</strong><span>{{ store.userId ? 'Private cloud sync + local cache' : 'Saved in this browser' }}</span></div>
      <div class="footer-actions"><DeviceLink /><button class="text-btn ambient-toggle" :aria-pressed="ambientEnabled && reducedMotion !== 'reduce'" :disabled="reducedMotion === 'reduce'" :title="reducedMotion === 'reduce' ? 'Reduced motion follows your device settings' : 'Pause or resume background motion'" @click="ambientEnabled = !ambientEnabled">{{ ambientEnabled && reducedMotion !== 'reduce' ? 'Pause atmosphere' : 'Atmosphere off' }}</button><input ref="importInput" hidden type="file" accept="application/json" @change="importJson" /><button class="ghost small" @click="importInput?.click()">Import JSON</button><button class="ghost small" @click="store.exportState()">Export JSON</button></div>
    </footer>
  </div>
</template>
