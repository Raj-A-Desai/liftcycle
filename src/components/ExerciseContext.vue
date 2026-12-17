<script setup lang="ts">
import { computed, ref } from 'vue'
import type { LoggedExercise, Workout } from '../types'
import { useLiftStore } from '../store'
import { exerciseHistory, progression, exerciseTrend } from '../workoutIntelligence'
import { actualExerciseSummary } from '../workoutSummary'
import { workSets, loadLabel } from '../liftInsights'
import { copySetSequence } from '../sessionTemplate'
import { formatDate } from '../rhythm'

const props = defineProps<{ exercise: LoggedExercise; workout: Workout; historical?: boolean }>()
const store = useLiftStore()
const opened = ref(false)
const detail = ref<HTMLDetailsElement>()
const sessions = computed(() => exerciseHistory(store.state.history, props.exercise, props.workout.date, props.workout.id))
const matching = computed(() => sessions.value.filter(s => s.comparable && s.workout.unit === props.workout.unit && workSets(s.exercise).length))
const previous = computed(() => matching.value[0])
const suggestion = computed(() => {
  const ex = store.state.library.find(e => e.id === props.exercise.exerciseId)
  return ex && !props.historical ? progression(ex, store.state.history, props.exercise, props.workout.unit, props.workout.date, props.workout.id) : null
})
const trend = computed(() => exerciseTrend(store.state.history, props.exercise, props.workout.unit, props.workout.date, props.workout.id))
const last = computed(() => previous.value && actualExerciseSummary(previous.value.exercise,props.workout.unit).work)
const target = computed(() => {
  const s = suggestion.value
  if (!s) return null
  if (previous.value) {
    const sets = workSets(previous.value.exercise).filter(set => !set.dropFrom)
    if (new Set(sets.map(s => s.weight)).size > 1) return 'Repeat last loads'
    if (sets.some(s => !Number.isFinite(s.rir)) && new Set(sets.map(s => s.reps)).size > 1) return 'Repeat last reps'
  }
  if (!s.load && props.exercise.loadMode !== 'bodyweight') return s.reps+' reps'
  return loadLabel(s.load, props.workout.unit, props.exercise.loadMode)+' × '+s.reps
})
const historyBars = computed(() => {
  const recent = matching.value.slice(0,6).reverse()
  const useReps = recent.every(s => workSets(s.exercise).every(w => !w.weight))
  const bars = recent.map(s => ({
    id:s.exercise.id, date:s.workout.date,
    value: Math.max(...workSets(s.exercise).map(set => useReps ? set.reps : set.weight)),
  }))
  return { bars, max: Math.max(1,...bars.map(b=>b.value)), label: useReps ? 'Best reps per set' : 'Heaviest set · '+props.workout.unit }
})
const canCopy = computed(() => !props.historical && !props.exercise.sets.some(s => s.done || s.skipped || s.rir != null))
function useSets(ex: LoggedExercise) {
  if (!canCopy.value || !matching.value.some(s=>s.exercise.id===ex.id)) return
  props.exercise.sets = copySetSequence(ex.sets.filter(s => s.done && !s.skipped))
  if (detail.value) detail.value.open = false
}
const shortDate = (date: string) => formatDate(date,{month:'short',day:'numeric'})
</script>

<template>
  <div class="exercise-context">
    <details ref="detail" class="lift-context" @toggle="opened=($event.target as HTMLDetailsElement).open">
      <summary>
        <span v-if="target">Suggested <strong>{{ target }}</strong></span>
        <span v-else-if="last">Last <strong>{{ last }}</strong></span>
        <span v-else>No previous sets with this setup</span>
        <span>{{ sessions.length ? 'History ('+sessions.length+')' : 'Details' }} <span aria-hidden="true">⌄</span></span>
      </summary>
      <div v-if="opened" class="lift-history">
        <p v-if="suggestion">{{ suggestion.reason }}</p>
        <p v-if="previous"><strong>Last · {{ shortDate(previous.workout.date) }}</strong> · {{ last }}</p>
        <p v-if="trend">{{ trend }}</p>
        <figure v-if="historyBars.bars.length>1">
          <figcaption>{{ historyBars.label }} · same setup</figcaption>
          <div v-for="bar in historyBars.bars" :key="bar.id">
            {{ shortDate(bar.date) }}<span><i :style="{width:bar.value/historyBars.max*100+'%'}"></i></span>{{ bar.value }}
          </div>
        </figure>
        <article v-for="session in sessions" :key="session.workout.id+'-'+session.exercise.id" class="past-session">
          <div class="section-title-row">
            <strong>{{ formatDate(session.workout.date,{month:'short',day:'numeric',year:'numeric'}) }}</strong>
            <small class="muted">{{ !session.comparable ? 'Different setup' : session.workout.unit !== workout.unit ? 'Different unit' : 'Same setup' }}</small>
          </div>
          <p>{{ [session.exercise.equipment,session.exercise.variation,session.exercise.loadBasis==='per-hand'?'per hand':''].filter(Boolean).join(' · ') || 'Setup not recorded' }}</p>
          <p v-if="session.exercise.substitutedFrom">Substituted for {{ session.exercise.substitutedFrom }}</p>
          <div v-for="set in session.exercise.sets" :key="set.id" class="past-set" :class="{warmup:set.warmup}">
            <span>{{ set.warmup ? 'Warmup' : set.dropFrom ? 'Drop set' : 'Working' }}</span><strong>{{ loadLabel(set.weight,session.workout.unit,session.exercise.loadMode) }} × {{ set.reps }}</strong>
            <small>{{ set.skipped?'Skipped':!set.done?'Unfinished':set.warmup?'Completed':set.rir==null?'RIR not recorded':set.rir+' RIR' }}</small>
          </div>
          <p v-if="session.exercise.endedAt" class="muted">Remaining working sets skipped. {{ session.exercise.skipReason }}</p>
          <p v-if="session.exercise.notes">Exercise note · {{ session.exercise.notes }}</p>
          <p v-if="session.workout.notes">Session note · {{ session.workout.notes }}</p>
          <button v-if="canCopy && session.comparable && session.workout.unit===workout.unit && workSets(session.exercise).length"
            class="ghost" @click="useSets(session.exercise)">Use these sets</button>
        </article>
        <button class="text-btn" @click="detail!.open=false">Close details</button>
      </div>
    </details>
  </div>
</template>
