<script setup lang="ts">
import { computed } from 'vue'
import type { LoggedExercise, Workout } from '../types'
import { useLiftStore } from '../store'
import { recentExerciseSetups } from '../workoutIntelligence'
import { leaveSuperset, supersetGroups, toggleSupersetMember } from '../supersets'

const props = defineProps<{ exercise: LoggedExercise; workout: Workout; readOnly: boolean }>()
const emit = defineEmits<{ close: []; skip: []; remove: [] }>()
const store = useLiftStore()
const groups = computed(() => supersetGroups(props.workout.exercises))
const members = computed(() => groups.value.get(props.exercise.supersetId ?? '') ?? [])
function otherGroup(other: LoggedExercise) {
  return !!(other.supersetId && props.exercise.supersetId && other.supersetId !== props.exercise.supersetId)
}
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
      <details v-if="workout.exercises.length>1 && !readOnly" class="superset-picker">
        <summary>Superset <span>{{ members.length ? members.length+' movements' : 'Choose movements' }}</span></summary>
        <fieldset>
          <legend>Alternate {{ exercise.name }} with</legend>
          <label v-for="other in workout.exercises.filter(e => e.id !== exercise.id)" :key="other.id">
            <input type="checkbox" :checked="!!other.supersetId && other.supersetId === exercise.supersetId"
              :disabled="otherGroup(other)" @change="toggleSupersetMember(workout.exercises, exercise, other)" />
            <span>{{ other.name }}
              <small v-if="otherGroup(other)">In another superset</small>
              <small v-else-if="!exercise.supersetId && other.supersetId">Join this group of {{ groups.get(other.supersetId)?.length }}</small>
            </span>
          </label>
        </fieldset>
        <p v-if="members.length">One working set per movement, in workout order. Rest after the round.</p>
        <button v-if="members.length" type="button" class="text-btn" @click="leaveSuperset(workout.exercises, exercise)">Leave superset</button>
      </details>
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
