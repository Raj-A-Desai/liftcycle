<script setup lang="ts">
import { computed } from 'vue'
import { useLiftStore } from '../store'
import { dateKey, formatDate, weekFor } from '../rhythm'
import { workoutRecap, liftingWeek } from '../liftInsights'
import type { Workout } from '../types'
import GoalRing from './GoalRing.vue'

const props = defineProps<{ workout: Workout }>()
const store = useLiftStore()
const results = computed(() => workoutRecap(store.state.history, props.workout))
const comparison = computed(() => results.value.comparison)
const measure = computed(() => comparison.value?.metric === 'volume' ? props.workout.unit : 'reps')
const scale = computed(() => comparison.value ? Math.max(1,comparison.value.value,comparison.value.best) : 1)
const week = computed(() => liftingWeek(store.state.history, dateKey(), store.state.settings?.weeklyWorkoutGoal))
const inWeek = computed(() => props.workout.date <= dateKey() && weekFor(dateKey()).includes(props.workout.date))
</script>

<template>
  <section class="lift-recap" aria-label="Workout recap">
    <div class="recap-lead">
      <div>
        <div class="eyebrow">{{ formatDate(workout.date,{weekday:'long',month:'short',day:'numeric',year:'numeric'}) }}</div>
        <h2>{{ results.sets ? 'Workout complete' : 'Workout saved' }}</h2>
        <p v-if="inWeek && results.sets">{{ week.count >= week.target ? 'Weekly goal met' : week.count+' of '+week.target+' workouts this week' }}<template v-if="week.streak>1"> · {{ week.streak }}-week streak</template></p>
        <p v-else-if="!results.sets">No working sets logged.</p>
      </div>
      <GoalRing v-if="inWeek && results.sets" :count="week.count" :target="week.target" />
    </div>
    <dl class="recap-metrics">
      <div><dt>Work sets</dt><dd>{{ results.sets }}</dd></div>
      <div><dt>Reps</dt><dd>{{ results.reps.toLocaleString() }}</dd></div>
      <div v-if="results.volume"><dt>Volume · {{ workout.unit }}</dt><dd>{{ results.volume.toLocaleString() }}</dd></div>
    </dl>
    <div v-if="results.records.length" class="recap-records">
      <div v-for="record in results.records" :key="record.setId">
        <span class="record-star" aria-hidden="true">✦</span>
        <div><strong>{{ record.name }}</strong><small>{{ record.title }} · {{ record.label }} <span>from {{ record.prior }}</span></small></div>
      </div>
    </div>
    <div v-if="comparison" class="recap-compare">
      <div class="recap-delta">
        <strong>{{ comparison.metric === 'volume' ? 'Volume' : 'Reps' }} vs. {{ formatDate(comparison.date,{month:'short',day:'numeric'}) }}</strong>
        <span>{{ comparison.value>comparison.previous?'+':'' }}{{ Number((comparison.value-comparison.previous).toFixed(2)).toLocaleString() }} {{ measure }}</span>
      </div>
      <div v-for="row in [{name:'This time',value:comparison.value},{name:'Last',value:comparison.previous},{name:'Prior best',value:comparison.best}]" :key="row.name" class="recap-bar">
        {{ row.name }}<span><i :style="{width:100*row.value/scale+'%'}"></i></span>{{ row.value.toLocaleString() }}
      </div>
    </div>
    <small v-else-if="results.sets" class="recap-note">A baseline for this combination of lifts and sets.</small>
    <details v-if="results.sets" class="recap-help">
      <summary>How this is counted</summary>
      <p>Only completed working sets count. Volume uses the weight entered × reps, with per-hand weights counted once and no estimated body weight. Comparisons match the exercises, setups, units and working set counts. A rep PR beats a prior set at the same weight. A weight PR beats your highest previous load for that setup.</p>
    </details>
  </section>
</template>

<style scoped>
.lift-recap { background:linear-gradient(135deg,#3b2953,var(--surface-low) 100%); padding:clamp(16px,2vw,28px); border-radius:20px; margin-bottom:16px; }
.recap-lead, .recap-delta { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.recap-lead h2 { margin:6px 0; }
.recap-lead p, .recap-note, .recap-help { color:var(--text-muted); margin:0; font-size:13px; line-height:1.5; }
.recap-lead .goal-ring { width:74px; }
.recap-metrics { display:flex; gap:12px; margin:18px 0; }
.recap-metrics div { flex:1 1 auto; }
.recap-metrics dt, .recap-records small { display:block; font-size:13px; color:var(--text-secondary); }
.recap-metrics dd { font-size:clamp(22px,3vw,32px); font-weight:600; line-height:1.25; margin:5px 0 0; }
.recap-records > div { display:flex; align-items:center; gap:12px; padding:12px 0; border-top:1px solid var(--divider-subtle); overflow-wrap:anywhere; }
.recap-records small, .record-star { color:var(--brand-orange); }
.record-star { font-size:24px; }
.recap-records small span { color:var(--text-muted); }
.recap-delta { margin:10px 0; font-size:15px; }
.recap-delta span { color:var(--brand-lavender); }
.recap-bar { margin:6px 0; display:grid; grid-template-columns:58px 1fr auto; align-items:center; gap:12px; color:var(--text-secondary); font-size:13px; }
.recap-bar span { height:7px; border-radius:4px; background:var(--surface-hover); }
.recap-bar i { display:block; height:100%; background:#b69bda; border-radius:inherit; }
.recap-bar:nth-child(2) i { background:var(--success); }
.recap-help summary { cursor:pointer; padding:12px 0 0; }
@media (max-width:360px) { .recap-metrics dt { font-size:12px; } .recap-lead .goal-ring { width:60px; } }
@media (prefers-reduced-motion:no-preference) {
  .record-star { animation:lift-star .6s ease-out; }
  .recap-bar i { transform-origin:left; animation:reveal-result .55s ease-out; }
}
@keyframes lift-star { from { transform:scale(.4) rotate(-60deg); } 70% { transform:scale(1.18); } }
@keyframes reveal-result { from { transform:scaleX(0); } }
</style>
