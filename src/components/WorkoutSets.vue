<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLiftStore } from '../store'
import { changeSetWeight } from '../sessionTemplate'
import { liftRecords, loadLabel } from '../liftInsights'
import { previousSetReference } from '../setReference'
import { canLinkDrop, cleanDropLinks, setPositions, workingSetGroups } from '../dropSets'
import { formatDate } from '../rhythm'
import type { LoggedExercise, LoggedSet, Workout } from '../types'
import WorkoutWeight from './WorkoutWeight.vue'

const props = defineProps<{ exercise: LoggedExercise; workout: Workout; step: number; readOnly: boolean }>()
const emit = defineEmits<{ check: [set: LoggedSet]; remove: [index: number] }>()
const store = useLiftStore()
const menu = ref('')
const records = computed(() => liftRecords(store.state.history, props.workout, props.exercise))
const first = computed(() => {
  const sets = props.exercise.sets
  const pending = (s: LoggedSet) => !s.done && !s.skipped
  const chain = workingSetGroups(sets).find(group => group.length > 1 && group.some(s => s.done) && group.some(pending))
  const nextDrop = chain?.find(pending)
  return nextDrop ? sets.indexOf(nextDrop) : sets.findIndex(pending)
})
const rows = computed(() => {
  const positions = setPositions(props.exercise.sets)
  return props.exercise.sets.map((s, i) => {
    const { number, drop } = positions[i]
    const ordinal = s.warmup ? 'W' : drop ? number+'.'+drop : String(number)
    return {
      s, ordinal, number, drop, hasDrop: !!positions[i+1]?.drop,
      label: props.exercise.name+(s.warmup ? ' warmup ' : ' set ')+number+(drop ? ' drop '+drop : ''),
      record: records.value.find(r => r.setId === s.id),
      previous: previousSetReference(store.state.history, props.workout, props.exercise, i),
    }
  })
})
function usePrevious(s: LoggedSet, previous: LoggedSet) {
  if (props.readOnly || s.done || s.skipped) return
  s.weight = previous.weight
  s.reps = previous.reps
}
function toggle(s: LoggedSet, type: 'warmup'|'skip'|'drop', index: number) {
  if (props.readOnly) return
  if (type === 'drop') {
    if (s.dropFrom) delete s.dropFrom
    else if (canLinkDrop(props.exercise.sets, index)) s.dropFrom = props.exercise.sets[index-1].id
  } else if (type === 'warmup') {
    s.warmup = !s.warmup
    cleanDropLinks(props.exercise.sets)
  } else {
    s.skipped = !s.skipped
    if (s.skipped) s.done = false
  }
  if (s.skipped || s.warmup) s.rir = null
  menu.value = ''
  document.getElementById('set-options-'+s.id)?.focus({ preventScroll: true })
  if (type === 'skip' && s.skipped) {
    const chain = workingSetGroups(props.exercise.sets).find(group => group.includes(s))
    const performed = chain?.find(stage => stage.done && !stage.skipped)
    if (performed && chain?.every(stage => stage.done || stage.skipped)) emit('check', performed)
  }
}
function valid(s: LoggedSet) {
  return Number.isInteger(s.reps) && s.reps > 0 && (s.rir == null || (Number.isFinite(s.rir) && s.rir >= 0 && s.rir <= 5))
}
</script>

<template>
  <div class="lift-sets">
    <div class="lift-set-head" aria-hidden="true">
      <span>Set</span><span>{{ workout.unit }}{{ exercise.loadBasis==='per-hand'?' / hand':'' }}</span><span>Reps</span><span>RIR</span><span>Done</span>
    </div>
    <div v-for="({ s, label, record, previous, ordinal, number, drop, hasDrop }, i) in rows" :key="s.id" class="lift-set" :class="{logged:s.done, skipped:s.skipped, warm:s.warmup, drop, 'has-drop':hasDrop, current:!readOnly && i===first}">
      <button v-if="!readOnly" :id="'set-options-'+s.id" class="lift-set-no" :aria-label="label+' options'" :aria-expanded="menu===s.id" :aria-controls="'set-actions-'+s.id" @click="menu=menu===s.id?'':s.id">
        {{ ordinal }}
        <svg viewBox="0 0 12 7" aria-hidden="true"><path d="m2 1 4 4 4-4"/></svg>
      </button>
      <span v-else class="lift-set-no">{{ ordinal }}</span>
      <WorkoutWeight :model-value="s.weight" :label="label+' weight'" :step="step" :unit="workout.unit"
        :disabled="!!s.skipped" :read-only="readOnly" @update:model-value="value=>changeSetWeight(exercise.sets,i,value)" />
      <input v-model.number="s.reps" :aria-label="label+' reps'" type="number" min="1" inputmode="numeric"
        :disabled="readOnly || s.skipped" @focus="($event.target as HTMLInputElement).select()" />
      <span v-if="s.warmup || s.skipped" class="lift-no-rir" aria-label="RIR not needed">—</span>
      <input v-else :value="s.rir ?? ''" :aria-label="label+' RIR'" type="number" min="0" max="5" step="0.5" inputmode="decimal" placeholder="—"
        :disabled="readOnly" @focus="($event.target as HTMLInputElement).select()"
        @input="s.rir=($event.target as HTMLInputElement).value==='' ? null : Number(($event.target as HTMLInputElement).value)" />
      <label class="lift-check">
        <input type="checkbox" v-model="s.done" :aria-label="label+' done'" :disabled="readOnly || s.skipped || (!s.done && !valid(s))" @change="emit('check',s)" />
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5L19 7"/></svg>
      </label>
      <div v-if="drop || previous || s.warmup || s.skipped || record || !valid(s)" class="lift-reference">
        <span v-if="drop" class="drop-label">Drop {{ drop }} of set {{ number }}</span>
        <template v-if="previous">
          <button v-if="!readOnly && !s.done && !s.skipped"
            :aria-label="'Use last '+label+', '+loadLabel(previous.set.weight,workout.unit,exercise.loadMode)+' for '+previous.set.reps+' reps'"
            :title="'Use weight and reps from '+formatDate(previous.date,{month:'short',day:'numeric'})"
            @click="usePrevious(s,previous.set)">↶ Last {{ loadLabel(previous.set.weight,workout.unit,exercise.loadMode) }} × {{ previous.set.reps }}{{ previous.set.rir!=null && !s.warmup ? ' · '+previous.set.rir+' RIR' : '' }}</button>
          <span v-else>Last {{ loadLabel(previous.set.weight,workout.unit,exercise.loadMode) }} × {{ previous.set.reps }}{{ previous.set.rir!=null && !s.warmup ? ' · '+previous.set.rir+' RIR' : '' }}</span>
        </template>
        <strong v-if="!valid(s) && !s.skipped && !readOnly" role="alert">Enter whole reps above 0 and optional RIR from 0 to 5.</strong>
        <strong v-else-if="record" role="status">✦ {{ record.title }}</strong>
        <strong v-else-if="s.skipped">Skipped</strong>
        <strong v-else-if="s.warmup">Warmup</strong>
      </div>
      <div v-if="!readOnly" v-show="menu===s.id" :id="'set-actions-'+s.id" class="lift-set-actions">
        <button :disabled="s.skipped" :aria-pressed="s.warmup" @click="toggle(s,'warmup',i)">{{ s.warmup?'Make working':'Warmup' }}</button>
        <button v-if="drop || canLinkDrop(exercise.sets,i)" :aria-pressed="!!drop" @click="toggle(s,'drop',i)">{{ drop ? 'Unlink drop' : 'Drop set' }}</button>
        <button :aria-pressed="!!s.skipped" @click="toggle(s,'skip',i)">{{ s.skipped?'Unskip':'Skip set' }}</button>
        <button :aria-label="'Remove '+label" @click="emit('remove',i)">Remove</button>
      </div>
    </div>
  </div>
</template>
