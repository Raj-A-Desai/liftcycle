<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { formatMiles, formatRideDuration, rideDuration } from '../bike'
import { newId } from '../id'
import { useLiftStore } from '../store'
import type { BikeRide } from '../types'

const props = defineProps<{ date: string }>()
const emit = defineEmits<{ trends: [] }>()
const store = useLiftStore()
const rides = computed(() => store.state.bikeRides.filter(ride => ride.date === props.date))
const editorOpen = ref(false)
const editingId = ref<string | null>(null)
const miles = ref<number | ''>('')
const minutes = ref('')
const seconds = ref('')
const error = ref('')
const addButton = ref<HTMLButtonElement | null>(null)
const distanceInput = ref<HTMLInputElement | null>(null)
const secondsInput = ref<HTMLInputElement | null>(null)

async function edit(ride?: BikeRide) {
  editingId.value = ride?.id ?? null
  miles.value = ride?.miles ?? ''
  minutes.value = ride ? String(Math.floor(ride.durationSeconds / 60)) : ''
  seconds.value = ride ? String(ride.durationSeconds % 60).padStart(2, '0') : ''
  error.value = ''
  editorOpen.value = true
  await nextTick()
  distanceInput.value?.focus()
}

async function close() {
  editorOpen.value = false
  editingId.value = null
  await nextTick()
  addButton.value?.focus({ preventScroll: true })
}

function save() {
  const distance = Number(miles.value)
  const duration = rideDuration(minutes.value, seconds.value)
  if (!Number.isFinite(distance) || distance <= 0) {
    error.value = 'Enter a distance greater than zero.'
    distanceInput.value?.focus()
    return
  }
  if (duration === null) {
    error.value = 'Enter a duration longer than 00:00. Seconds can range from 00 to 59.'
    return
  }
  if (editingId.value) {
    const index = store.state.bikeRides.findIndex(ride => ride.id === editingId.value)
    if (index < 0) { error.value = 'This ride was removed on another device. Cancel to start a new ride.'; return }
    const original = store.state.bikeRides[index]!
    store.state.bikeRides.splice(index, 1, { ...original, miles: distance, durationSeconds: duration })
  } else {
    store.state.bikeRides.push({ id: newId(), date: props.date, miles: distance, durationSeconds: duration })
  }
  void close()
}

function remove() {
  if (!editingId.value || !window.confirm('Remove this stationary bike ride?')) return
  store.state.bikeRides = store.state.bikeRides.filter(ride => ride.id !== editingId.value)
  void close()
}

function pasteClock(event: ClipboardEvent) {
  const match = /^(\d+):([0-5]\d)$/.exec(event.clipboardData?.getData('text').trim() ?? '')
  if (!match) return
  event.preventDefault()
  minutes.value = match[1]!
  seconds.value = match[2]!
}
defineExpose({ edit })
</script>

<template>
  <section class="bike-day" aria-labelledby="bike-day-title">
    <div class="bike-log-heading">
      <h3 id="bike-day-title">Stationary bike</h3>
      <button v-if="!editorOpen" id="bike-log-add" ref="addButton" type="button" class="ghost" @click="edit()">Log ride</button>
    </div>
    <ul v-if="rides.length" class="logged-rides" aria-label="Rides on this day">
      <li v-for="(ride, i) in rides" :key="ride.id">
        <span><strong>{{ formatMiles(ride.miles) }} mi</strong> · {{ formatRideDuration(ride.durationSeconds) }}</span>
        <button v-if="!editorOpen" type="button" class="text-btn" :aria-label="'Edit ride '+(i+1)" @click="edit(ride)">Edit</button>
      </li>
    </ul>
    <form v-if="editorOpen" @submit.prevent="save" @keydown.esc.prevent="close">
      <div class="ride-fields">
        <label>Distance (mi)
          <input ref="distanceInput" v-model.number="miles" type="number" min="0" step="any" inputmode="decimal" placeholder="0.00" required />
        </label>
        <fieldset @paste="pasteClock">
          <legend>Duration (MM:SS)</legend>
          <div class="ride-clock">
            <input v-model="minutes" aria-label="Ride minutes" type="text" inputmode="numeric" pattern="[0-9]*" placeholder="MM"
              @keydown="event => { if (event.key === ':') { event.preventDefault(); secondsInput?.focus() } }" />
            <span aria-hidden="true">:</span>
            <input ref="secondsInput" v-model="seconds" aria-label="Ride seconds" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" placeholder="SS" />
          </div>
        </fieldset>
      </div>
      <p v-if="error" class="error-note" role="alert">{{ error }}</p>
      <div class="bike-log-actions">
        <button v-if="editingId" type="button" class="text-btn remove-ride" @click="remove">Remove ride</button>
        <button type="button" class="ghost" @click="close">Cancel</button>
        <button type="submit" class="primary">{{ editingId ? 'Save changes' : 'Save ride' }}</button>
      </div>
    </form>
    <button v-if="rides.length && !editorOpen" type="button" class="text-btn bike-trends-link" @click="emit('trends')">View bike trends</button>
  </section>
</template>

<style scoped>
.bike-day { margin-top: .875rem; padding-top: .75rem; border-top: 1px solid var(--divider-subtle); }
.bike-log-heading, .logged-rides li, .bike-log-actions { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.bike-log-heading h3 { margin: 0; font-size: 1rem; font-weight: 600; }
.bike-day button, .bike-day input { min-height: 44px; }
.logged-rides { list-style: none; margin: .25rem 0 0; padding: 0; font-variant-numeric: tabular-nums; }
.logged-rides li { min-height: 44px; }
.logged-rides .text-btn { min-width: 44px; }
.ride-fields { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .75rem; margin: .625rem 0 .875rem; }
.ride-fields label, .ride-fields legend { color: var(--text-secondary); font-size: .875rem; }
.ride-fields label { display: grid; gap: .375rem; }
.ride-fields fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
.ride-fields legend { margin: 0 0 .375rem; padding: 0; }
.ride-fields input { width: 100%; min-width: 0; font-size: 1rem; }
.ride-clock { display: grid; grid-template-columns: minmax(0,1fr) auto minmax(0,1fr); align-items: center; gap: .25rem; }
.ride-clock input { text-align: center; padding-inline: .25rem; }
.bike-log-actions { justify-content: flex-end; flex-wrap: wrap; gap: .5rem; }
.bike-log-actions .remove-ride { margin-right: auto; color: var(--danger-text); }
.bike-trends-link { color: var(--brand-lavender); }
</style>
