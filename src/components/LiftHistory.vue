<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLiftStore } from '../store'
import { dateKey, formatDate, shiftDay, weekFor } from '../rhythm'
import { isCompletedSession } from '../metrics'
import { liftTotals } from '../liftInsights'
import type { Workout } from '../types'
import ExerciseContext from './ExerciseContext.vue'
import { actualExerciseSummary } from '../workoutSummary'

const emit = defineEmits<{ workout:[date:string,id:string]; repeat:[id:string]; progress:[] }>()
const store = useLiftStore()
const query = ref('')
const from = ref('')
const openId = ref('')
const today = dateKey()
const weekStart = weekFor(today)[0]
const shortDate = (date: string) => formatDate(date, {month:'short',day:'numeric'})
const all = computed(() => [...store.state.history].reverse().sort((a,b) => b.date.localeCompare(a.date)))
const sessions = computed(() => all.value.filter(w => w.date <= today && isCompletedSession(w)))
const weeks = computed(() => Array.from({length:8}, (_,index) => {
  const start = shiftDay(weekStart, (index-7)*7)
  const days = weekFor(start).map(date => {
    const completed = sessions.value.filter(w => w.date===date)
    return { date, sets:completed.reduce((n,w)=>n+liftTotals(w).sets,0), count:completed.length }
  })
  return { start, days, count:days.reduce((n,d)=>n+d.count,0) }
}))
const visible = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return all.value.filter(w => (!from.value || (w.date>=from.value && w.date<shiftDay(from.value,7))) &&
    (!keyword || [w.name,...w.exercises.flatMap(ex=>[ex.name,ex.equipment,ex.variation])].some(text=>text?.toLowerCase().includes(keyword))))
})
function removeSession(w: Workout) {
  if (window.confirm('Delete '+w.name+' from '+shortDate(w.date)+'? This removes its logged sets and records.')) store.deleteWorkout(w.id)
}
</script>

<template>
  <section class="page lift-history-page">
    <div class="section-head">
      <div><div class="eyebrow">TRAINING HISTORY</div><h1 v-if="all.length || store.syncStatus==='synced'">{{ sessions.length }} {{ sessions.length===1?'workout':'workouts' }}</h1><h1 v-else>Workout history</h1></div>
      <button class="ghost" @click="emit('progress')">Weekly muscle sets →</button>
    </div>
    <section v-if="sessions.length" class="activity-block" aria-label="Lifting activity over eight weeks">
      <div class="activity-title">
        <strong>Last 8 weeks</strong>
        <span>{{ weeks.reduce((n,w)=>n+w.count,0) }} workouts · {{ weeks.filter(w=>w.count).length }} active weeks</span>
      </div>
      <div class="activity-weeks">
        <div class="day-names" aria-hidden="true"><span v-for="(day,i) in ['S','M','T','W','T','F','S']" :key="i">{{ day }}</span></div>
        <button v-for="week in weeks" :key="week.start" :aria-label="'Week of '+shortDate(week.start)+', '+week.count+' workouts'" :aria-pressed="from===week.start"
          @click="from=from===week.start?'':week.start">
          <i v-for="day in week.days" :key="day.date" aria-hidden="true"
            :title="shortDate(day.date)+' · '+day.sets+' working sets'"
            :class="{future:day.date>today, active:day.count, today:day.date===today}"></i>
          <small>{{ week.start===weekStart?'Now':shortDate(week.start) }}</small>
        </button>
      </div>
      <div class="activity-caption"><span>Each mint mark is a lifting day.</span>
        <button v-if="from" class="text-btn" @click="from=''">Clear week ×</button>
        <span v-else>Tap a week to filter.</span>
      </div>
    </section>
    <div v-if="all.length" class="history-search">
      <input type="search" v-model="query" aria-label="Search training history" placeholder="Search workouts, exercises or equipment" />
      <span v-if="from">Week of {{ shortDate(from) }}</span>
    </div>
    <div class="history-list">
      <article v-for="w in visible" :key="w.id" class="history-card" :class="{skipped:w.status==='skipped'}">
        <div>
          <strong>{{ w.name }}</strong>
          <span>{{ formatDate(w.date,{weekday:'short',month:'short',day:'numeric',year:'numeric'}) }}{{ w.kind==='freeform'?' · Freeform':'' }}</span>
        </div>
        <div>{{ w.status==='skipped' ? 'Skipped' : liftTotals(w).sets+' sets · '+liftTotals(w).reps+' reps' }}</div>
        <div class="row-actions">
          <template v-if="w.status==='skipped'">
            <button class="primary small" @click="emit('workout',w.date,w.id)">Log instead</button>
            <button class="ghost small" @click="store.deleteWorkout(w.id)">Undo skip</button>
          </template>
          <template v-else>
            <button class="ghost small" @click="emit('workout',w.date,w.id)">View recap</button>
            <button v-if="liftTotals(w).sets" class="text-btn" @click="emit('repeat',w.id)">↻ Repeat</button>
          </template>
        </div>
        <div v-if="w.status!=='skipped'" class="history-movements">
          <button class="text-btn" :aria-expanded="openId===w.id" @click="openId=openId===w.id?'':w.id">{{ openId===w.id?'Hide details':'Exercises & progression' }} {{ openId===w.id?'⌃':'⌄' }}</button>
          <div v-if="openId===w.id">
            <div v-for="ex in w.exercises" :key="ex.id" class="history-lift">
              <h3>{{ ex.name }}</h3>
              <p>{{ actualExerciseSummary(ex,w.unit).work }}</p>
              <ExerciseContext :exercise="ex" :workout="w" historical />
            </div>
            <button class="danger small" @click="removeSession(w)">Delete workout</button>
          </div>
        </div>
      </article>
      <div v-if="!visible.length && (all.length || store.syncStatus==='synced' || store.state.library.length)" class="empty">{{ all.length ? 'No matching workouts. Try another week or search.' : 'Your completed sessions will appear here.' }}</div>
    </div>
  </section>
</template>

<style scoped>
.lift-history-page { max-width:1440px; margin:0; }
.activity-block { max-width:820px; margin:0 0 18px; }
.activity-title, .activity-caption, .history-search { display:flex; gap:8px 16px; flex-wrap:wrap; align-items:center; justify-content:space-between; }
.activity-title span, .activity-caption, .history-search span { font-size:14px; color:var(--text-muted); }
.activity-weeks { display:grid; grid-template-columns:18px repeat(8,minmax(0,1fr)); margin-block:10px; }
.activity-weeks > * { border:none; display:grid; gap:4px; grid-template-rows:repeat(7,13px) auto; background:transparent; color:var(--text-muted); padding:6px; }
.day-names { padding-inline:0; font-size:11px; text-align:center; }
.activity-weeks button:hover,.activity-weeks button[aria-pressed=true] { background:var(--surface-raised); border-radius:10px; }
.activity-weeks i { border-radius:4px; background:var(--surface); }
.activity-weeks i.future { opacity:.4; }
.activity-weeks i.active { background:var(--success); }
.activity-weeks i.today { outline:2px solid var(--brand-orange); outline-offset:0; }
.activity-weeks small { margin-top:8px; font-size:13px; }
.activity-caption { min-height:44px; }
.history-search { margin:18px 0; }
.history-search input { flex:1; min-width:0; max-width:560px; font-size:16px; min-height:46px; }
.history-list { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,480px),1fr)); gap:14px; align-items:start; }
.history-list .history-card { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:10px 18px; overflow-wrap:anywhere; }
.history-card > div:first-child { gap:6px; }
.history-card > div:first-child strong { font-size:20px; }
.history-card > div:first-child span { font-size:14px; }
.history-card > div:nth-child(2) { color:var(--text-secondary); font-size:14px; }
.row-actions, .history-movements { grid-column:1/-1; display:flex; gap:8px 20px; }
.row-actions { justify-content:flex-start; }
.history-card button, .activity-caption button { min-height:44px; font-size:14px; }
.history-movements { display:block; border-top:1px solid var(--divider-subtle); }
.history-lift { padding:12px 0; }
.history-lift h3 { margin:0; font-size:17px; }
.history-lift p { margin:6px 0; font-size:14px; }
@media(max-width:560px) {
  .activity-weeks > button { padding-inline:3px; }
  .activity-weeks small { font-size:11px; line-height:1.25; }
  .activity-caption { font-size:12px; }
  .activity-title span { font-size:13px; }
  .history-card > div:nth-child(2) { font-size:13px; }
  .history-search { display:grid; grid-template-columns:1fr; }
}
</style>
