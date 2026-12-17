<script setup lang="ts">
import { computed } from 'vue'
import type { LoggedExercise, Workout } from '../types'
import { useLiftStore } from '../store'
import { recentExerciseSetups } from '../workoutIntelligence'
import { pairExercises } from '../workoutFlow'

const props = defineProps<{ exercise: LoggedExercise; workout: Workout; readOnly: boolean }>()
const emit = defineEmits<{ close: []; skip: []; remove: [] }>()
const store = useLiftStore()
const setups = computed(() => props.readOnly ? [] :
  recentExerciseSetups(store.state.history, props.exercise, props.workout.date, props.workout.id))
const same = (a?: string, b?: string) =>
  (a ?? '').trim().toLocaleLowerCase() === (b ?? '').trim().toLocaleLowerCase()
function selectSetup(setup: Pick<LoggedExercise, 'equipment' | 'variation'>) {
  if (!props.readOnly) Object.assign(props.exercise, setup)
}
</script>

<template>
  <section :id="'exercise-options-'+exercise.id" class="exercise-tools" :aria-label="exercise.name+' options'">
    <div v-if="setups.length" class="previous-setups">
      <h4>Previously used</h4>
      <div class="setup-choices">
        <button v-for="setup in setups" :key="JSON.stringify(setup)" type="button"
          :aria-pressed="same(exercise.equipment,setup.equipment) && same(exercise.variation,setup.variation)"
          @click="selectSetup(setup)">
          <strong>{{ setup.variation || setup.equipment }}</strong>
          <small v-if="setup.variation && setup.equipment">{{ setup.equipment }}</small>
        </button>
      </div>
    </div>
    <div class="session-setup">
      <label v-if="workout.exercises.length>1 && !readOnly">Superset with
        <select :value="exercise.supersetWith || ''" @change="pairExercises(workout, exercise, ($event.target as HTMLSelectElement).value)">
          <option value="">No superset</option>
          <option v-for="other in workout.exercises.filter(e=>e.id!==exercise.id && (!e.supersetWith || e.supersetWith===exercise.id))"
            :key="other.id" :value="other.id">{{ other.name }}</option>
        </select>
        <small v-if="exercise.supersetWith">Alternate working sets and rest after each pair.</small>
      </label>
      <div class="session-variation">
        <label>Equipment<input v-model="exercise.equipment" :disabled="readOnly" list="workout-equipment" placeholder="Choose equipment" /></label>
        <label>Variation<input v-model="exercise.variation" :disabled="readOnly" placeholder="Grip, bench angle…" /></label>
      </div>
      <label>Substituted for · optional<input v-model="exercise.substitutedFrom" :disabled="readOnly" placeholder="Original movement" /></label>
      <label>Exercise notes<textarea v-model="exercise.notes" :disabled="readOnly" rows="2" placeholder="Setup, tempo, how it felt…" /></label>
    </div>
    <div class="exercise-options-footer">
      <div v-if="!readOnly" class="exercise-actions">
        <button v-if="exercise.sets.some(set=>!set.done && !set.skipped && !set.warmup)" type="button" class="text-btn muted" @click="emit('skip')">Skip remaining sets</button>
        <button type="button" class="text-btn muted" @click="emit('remove')">Remove from session</button>
      </div>
      <button type="button" class="ghost exercise-options-done" @click="emit('close')">{{ readOnly ? 'Close options' : 'Done' }}</button>
    </div>
  </section>
</template>
