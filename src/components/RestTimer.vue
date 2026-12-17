<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { adjustRest, clock, pendingWork, restRemaining, type Rest } from '../workoutFlow'
import type { Workout } from '../types'

const props = defineProps<{ workout: Workout }>()
const key = 'homebase-rest-v1'
const now = ref(Date.now())
const timer = ref<Rest | null>(null)
let interval: number | undefined
function tick() { now.value = Date.now() }

try {
  const saved: Rest = JSON.parse(sessionStorage.getItem(key) || 'null')
  if (saved?.workoutId === props.workout.id && saved.until > now.value && saved.until - now.value <= 3600000)
    timer.value = saved
} catch { /* Storage may be disabled. */ }

const remaining = computed(() => timer.value ? restRemaining(timer.value, now.value) : 0)
const percent = computed(() => timer.value && remaining.value ?
  Math.min(100, 100 * remaining.value * 1000 / Math.max(1, timer.value.until - timer.value.started)) : 0)

watch(() => {
  const rest = timer.value
  return !rest || (rest.workoutId === props.workout.id && props.workout.exercises.some(ex => ex.sets.some(pendingWork)) && props.workout.exercises.some(ex =>
    ex.sets.some(s => s.id === rest.setId && s.done && !s.skipped && !s.warmup)))
}, valid => { if (!valid) timer.value = null }, { immediate: true })

watch(timer, rest => {
  try {
    if (rest) sessionStorage.setItem(key, JSON.stringify(rest))
    else sessionStorage.removeItem(key)
  } catch { /* In-memory countdown still works. */ }
}, { immediate: true })

watch(() => remaining.value > 0, running => {
  window.clearInterval(interval)
  if (running) interval = window.setInterval(tick, 250)
}, { immediate: true })
document.addEventListener('visibilitychange', tick)
onBeforeUnmount(() => {
  window.clearInterval(interval)
  document.removeEventListener('visibilitychange', tick)
})

function start(setId: string, seconds: number) {
  tick()
  timer.value = seconds ? { workoutId: props.workout.id, setId, started: now.value, until: now.value + seconds * 1000 } : null
}
function adjust(delta: number) {
  tick()
  if (timer.value) timer.value = adjustRest(timer.value, now.value, delta)
}
defineExpose({ start })
</script>

<template>
  <div v-if="timer" class="rest-dock" :class="{ready:!remaining}" role="group" aria-label="Rest timer">
    <div class="rest-drain" :style="{transform:'scaleX('+percent/100+')'}"></div>
    <span class="rest-text"><span role="status">{{ remaining ? 'Rest' : 'Rest complete' }}</span>
      <strong v-if="remaining" role="timer">{{ clock(remaining) }}</strong>
    </span>
    <button v-if="remaining" aria-label="Subtract 15 seconds" @click="adjust(-15)">−15</button>
    <button aria-label="Add 15 seconds" @click="adjust(15)">+15</button>
    <button class="end-rest" @click="timer=null">{{ remaining ? 'Skip rest' : 'Dismiss' }}</button>
  </div>
</template>

<style scoped>
.rest-dock { position:relative; isolation:isolate; display:flex; align-items:center; gap:3px; justify-self:center; grid-column:1/-1; width:min(100%,500px); background:var(--surface); border-radius:15px; padding:3px 5px 3px 14px; overflow:hidden; }
.rest-drain { position:absolute; inset:0; background:linear-gradient(100deg,#573184,#754466); z-index:-1; transform-origin:left; transition:transform 1s linear; }
.rest-text { flex:1; display:flex; align-items:center; flex-wrap:wrap; gap:2px 8px; color:var(--text); font-size:14px; font-variant-numeric:tabular-nums; }
.rest-text strong { font-size:20px; }
.ready .rest-text { color:var(--success); }
.rest-dock button { background:#1b132d73; border:0; padding:0 10px; min-width:44px; min-height:44px; color:var(--text); font-size:14px; border-radius:11px; }
.rest-dock button:hover { background:var(--surface-hover); }
.rest-dock .end-rest { font-weight:600; }
@media (max-width:360px) { .rest-dock { padding-left:8px; } .rest-dock button { padding:0 6px; } .rest-text { font-size:12px; gap:4px; } .rest-text strong { font-size:17px; } }
</style>
