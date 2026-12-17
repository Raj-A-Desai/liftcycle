<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { workoutDrafts } from '../workoutDrafts'
import { useLiftStore } from '../store'
import { dateKey, formatDate, shiftDay } from '../rhythm'
import { cycleOn } from '../planning'
import { actualExerciseSummary } from '../workoutSummary'
import { isCompletedSession, muscleRows } from '../metrics'
import { liftingWeek, workoutRecap } from '../liftInsights'
import { entryUnit, workoutProgress } from '../workoutIntelligence'
import BikeTrends from './BikeTrends.vue'
import CycleArchive from './CycleArchive.vue'
import WorkoutReminders from './WorkoutReminders.vue'
import GoalRing from './GoalRing.vue'

const emit = defineEmits<{
  workout: [date: string, id?: string]; start: [split: string]; repeat: [id: string]
  manage: []; schedule: []; history: []; progress: []; freeform: []; newCycle: []; rideLog: []; goal: [value: number]
}>()
const store = useLiftStore()
const today = ref(dateKey())
const refreshDate = () => { today.value = dateKey() }
const dateTimer = window.setInterval(refreshDate, 30000)
document.addEventListener('visibilitychange', refreshDate)
onBeforeUnmount(() => {
  window.clearInterval(dateTimer)
  document.removeEventListener('visibilitychange', refreshDate)
})
const selectedDay = ref('')
const drafts = computed(() => workoutDrafts(store.state))
const resume = computed(() => drafts.value.find(w => w.date === today.value))
const otherDrafts = computed(() => drafts.value.filter(w => w.id !== resume.value?.id))
const upcoming = computed(() => Array.from({ length: 28 }, (_, i) => shiftDay(today.value, i))
  .flatMap(date => {
    const split = store.scheduledSplitForDate(date)
    if (!split || store.state.history.some(w => w.date === date && w.kind !== 'freeform')) return []
    return [{ date, split }]
  }))
const next = computed(() => upcoming.value[0])
const week = computed(() => liftingWeek(store.state.history, today.value, store.state.settings?.weeklyWorkoutGoal))
const muscles = computed(() => muscleRows(store.state, new Date(today.value+'T12:00:00'))
  .filter(row => row.total > 0 && row.target > 0).slice(0,5))
const remaining = computed(() => week.value.target - week.value.count)
const cycle = computed(() => cycleOn(store.state, next.value?.date || today.value))
const ended = computed(() => cycle.value && today.value >= shiftDay(cycle.value.startDate, cycle.value.weeks * 7))
const weekNumber = computed(() => cycle.value ? Math.floor((Date.parse(today.value) - Date.parse(cycle.value.startDate)) / 604800000) + 1 : 0)
const history = computed(() => store.state.history.filter(w => w.date <= today.value && isCompletedSession(w))
  .reverse().sort((a,b) => b.date.localeCompare(a.date)))
const recent = computed(() => history.value[0])
const recap = computed(() => recent.value && workoutRecap(store.state.history, recent.value))
const lastSame = computed(() => history.value.find(w => w.name === next.value?.split.name))
const startable = computed(() => next.value && store.workoutSplitsForDate(today.value)
  .some(s => s.id === next.value.split.id && s.items.length))
const hasSplits = computed(() => store.workoutSplitsForDate(today.value).length > 0)
const focusDay = computed(() => week.value.byDay.find(d => d.date === selectedDay.value))
const dayLabel = (date: string) => formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' })
const dayPlan = (date: string) => store.scheduledSplitForDate(date)?.name
const dayDraft = (date: string) => drafts.value.find(w => w.date === date)
const skipped = (date: string) => store.state.history.some(w => w.date === date && w.status === 'skipped' && w.kind !== 'freeform')
const otherSessions = computed(() => upcoming.value.slice(resume.value ? 0 : 1, 4)
  .filter(item => item.date !== resume.value?.date || item.split.id !== resume.value?.splitId))
</script>

<template>
  <section class="page train-page" aria-label="Strength training">
    <div class="lift-dashboard">
      <section class="lift-launch">
        <svg class="lift-landscape" viewBox="0 0 480 240" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="lift-sky" x1="0" x2="0.2" y1="0" y2="1">
              <stop stop-color="#583884"/><stop offset=".67" stop-color="#b56d90"/><stop offset="1" stop-color="#f5af80"/>
            </linearGradient>
            <radialGradient id="lift-light"><stop stop-color="#ffc493" stop-opacity=".65"/><stop offset="1" stop-color="#ffc493" stop-opacity="0"/></radialGradient>
          </defs>
          <path fill="url(#lift-sky)" d="M0 0h480v240H0z"/>
          <circle fill="url(#lift-light)" cx="380" cy="96" r="110"/>
          <circle fill="#ffd4a7" cx="380" cy="96" r="33"/>
          <path fill="#75486e" d="M0 165 188 126 243 142 317 86 369 128 428 90 480 127V240H0Z"/>
          <path fill="#563660" d="M0 178 147 124 228 162 298 130 331 147 389 119 419 134 480 86V240H0Z"/>
          <path fill="#3c2954" d="M0 166 109 110 246 170 289 154 336 174 431 123 480 147V240H0Z"/>
          <path fill="#2c2043" d="M0 210 184 150 314 197 410 158 439 163 480 142V240H0Z"/>
          <path fill="#211930" d="M0 237 141 162 317 216 480 171V240H0Z"/>
        </svg>
        <div class="launch-content">
          <div class="eyebrow">{{ resume ? 'In progress' : next ? (next.date === today ? 'Today' : 'Up next') : ended ? 'Cycle complete' : 'Strength training' }}</div>
          <h1>{{ resume?.name || next?.split.name || (recent ? 'Train your way' : 'Start lifting') }}</h1>
          <p v-if="resume && !resume.exercises.length">Draft saved · No exercises loaded</p>
          <p v-else-if="resume">{{ workoutProgress(resume).completed }} of {{ workoutProgress(resume).total }} working {{ entryUnit(resume) }} logged</p>
          <p v-else-if="next">{{ dayLabel(next.date) }} · {{ next.split.items.length }} exercises</p>
          <p v-else>{{ ended ? 'Continue your cycle below or lift on your own.' : hasSplits ? 'Choose a split or build a workout as you go.' : 'You can also start an empty workout and add exercises as you go.' }}</p>
          <div class="launch-actions">
            <button v-if="resume" class="primary" @click="emit('workout',today,resume.id)">Resume workout</button>
            <button v-else-if="startable" class="primary" @click="emit('start',next.split.id)">{{ next.date === today ? 'Start workout' : 'Start today' }}</button>
            <button v-else-if="hasSplits" class="primary" @click="emit('workout',today)">Start workout</button>
            <button v-if="(resume || startable) && hasSplits" class="launch-secondary" @click="emit('workout',today)">Choose another</button>
            <button v-else class="launch-secondary" @click="emit('freeform')">+ Empty workout</button>
          </div>
        </div>
      </section>

      <section class="lift-week" aria-label="This week's lifting goal">
        <div class="lift-week-lead">
          <GoalRing :count="week.count" :target="week.target" />
          <div>
            <div class="eyebrow">This week</div>
            <h2>{{ remaining <= 0 ? 'Weekly goal met' : remaining === 1 ? 'One workout to go' : week.count ? remaining+' workouts to go' : 'A fresh week' }}</h2>
            <p>{{ week.sets }} working sets<template v-if="week.streak>1"> · {{ week.streak }}-week streak</template><template v-else-if="week.streak && remaining>0"> · Goal met last week</template></p>
          </div>
        </div>
        <div class="lift-days">
          <button v-for="day in week.byDay" :key="day.date" type="button" :class="{today: day.date===today, trained: day.sessions.length, planned: dayPlan(day.date) && !skipped(day.date)}"
            :aria-pressed="day.date === selectedDay" :aria-label="dayLabel(day.date)+' · '+(day.sessions.length ? day.sessions.map(w => w.name).join(', ')+' completed' : dayDraft(day.date)?.name || (skipped(day.date) ? 'Skipped' : dayPlan(day.date) || 'Rest'))"
            @click="selectedDay=selectedDay===day.date?'':day.date">
            <span>{{ formatDate(day.date,{weekday:'short'}) }}</span>
            <strong>{{ day.sessions.length ? '✓' : Number(day.date.slice(-2)) }}</strong>
          </button>
        </div>
        <div v-if="focusDay" class="lift-day-detail">
          <strong>{{ dayLabel(focusDay.date) }}</strong>
          <button v-for="session in focusDay.sessions" :key="session.id" class="text-btn" @click="emit('workout',session.date,session.id)">View {{ session.name }} →</button>
          <button v-if="dayDraft(focusDay.date)" class="text-btn" @click="emit('workout',focusDay.date,dayDraft(focusDay.date)?.id)">Resume {{ dayDraft(focusDay.date)?.name }}</button>
          <span v-else-if="!focusDay.sessions.length">{{ skipped(focusDay.date) ? 'Skipped' : dayPlan(focusDay.date) || 'Rest day' }}</span>
        </div>
        <div class="lift-row">
          <label class="lift-goal">Goal
            <select aria-label="Weekly workout goal" :value="week.target" @change="emit('goal',Number(($event.target as HTMLSelectElement).value))">
              <option v-for="n in 7" :key="n" :value="n">{{ n }} / week</option>
            </select>
          </label>
          <button class="text-btn" @click="emit('schedule')">Full schedule →</button>
        </div>
      </section>

      <div class="lift-main">
        <section v-if="otherDrafts.length" class="lift-block">
          <div class="eyebrow">Unfinished workouts</div>
          <div v-for="draft in otherDrafts" :key="draft.id" class="lift-row">
            <span>{{ draft.name }} <small>{{ dayLabel(draft.date) }}</small></span>
            <div class="lift-actions"><button class="text-btn" @click="emit('workout',draft.date,draft.id)">Resume</button>
              <button class="text-btn muted" @click="store.skipWorkoutDraft(draft.id)">Skip</button></div>
          </div>
        </section>
        <section v-if="recent" class="lift-block">
          <div class="lift-row"><div class="eyebrow">Last workout</div><button class="text-btn" @click="emit('history')">History →</button></div>
          <h2>{{ recent.name }} <small>{{ dayLabel(recent.date) }}</small></h2>
          <p>{{ recap.sets }} working sets · {{ recap.reps }} reps<template v-if="recap.volume"> · {{ recap.volume.toLocaleString() }} {{ recent.unit }} volume</template></p>
          <p v-if="recap.records.length" class="lift-win">✦ {{ recap.records[0].name }} · {{ recap.records[0].title }} · {{ recap.records[0].label }}</p>
          <div class="lift-actions">
            <button class="ghost" @click="emit('workout',recent.date,recent.id)">View recap</button>
            <button class="text-btn" @click="emit('repeat',recent.id)">↻ Repeat today</button>
          </div>
        </section>
        <section v-if="lastSame && lastSame.id!==recent?.id" class="lift-block">
          <details><summary>Last {{ lastSame.name }} · {{ dayLabel(lastSame.date) }}</summary>
            <div v-for="ex in lastSame.exercises" :key="ex.id" class="training-history-row"><strong>{{ ex.name }}</strong><span>{{ actualExerciseSummary(ex,lastSame.unit).work }}</span></div>
            <button class="text-btn" @click="emit('workout',lastSame.date,lastSame.id)">View recap →</button>
          </details>
        </section>
        <section class="lift-block">
          <div class="eyebrow">{{ ended ? 'Last program' : 'Your program' }}</div>
          <h2>{{ cycle?.name || 'Plan your split' }}</h2>
          <p v-if="cycle">{{ ended ? 'Schedule ended' : weekNumber>0 ? 'Week '+weekNumber+' of '+cycle.weeks : 'Starts '+dayLabel(cycle.startDate) }}</p>
          <div class="lift-actions">
            <button v-if="ended" class="ghost" @click="store.continueCycle(today)">Continue existing cycle</button>
            <button v-else-if="cycle" class="ghost" @click="emit('manage')">Review program</button>
            <button class="text-btn" @click="emit('newCycle')">Build new cycle</button>
            <button v-if="resume || startable" class="text-btn" @click="emit('freeform')">+ Empty workout</button>
          </div>
        </section>
      </div>
      <aside class="lift-side">
        <section v-if="otherSessions.length" class="lift-block">
          <div class="eyebrow">Coming up</div>
          <div v-for="item in otherSessions" :key="item.date" class="lift-row"><strong>{{ item.split.name }}</strong><small>{{ dayLabel(item.date) }}</small></div>
        </section>
        <WorkoutReminders />
      </aside>
      <div class="lift-metrics">
        <section v-if="muscles.length" class="lift-block">
          <div class="lift-row"><div class="eyebrow">Muscles this week</div><button class="text-btn" @click="emit('progress')">All targets →</button></div>
          <div v-for="row in muscles" :key="row.muscle" class="lift-credit">
            <span>{{ row.muscle }}</span>
            <span aria-hidden="true"><i :class="{met:row.total>=row.target}" :style="{width:Math.min(row.total/row.target*100,100)+'%'}"></i></span>
            <span>{{ Number(row.total.toFixed(2)) }} / {{ row.target }}</span>
          </div>
          <p>Working sets include partial muscle credits.</p>
        </section>
        <BikeTrends :today="today" @planner="emit('rideLog')" />
      </div>
    </div>
    <details v-if="store.state.cycles.length" class="lift-archive">
      <summary>Full cycle history</summary>
      <CycleArchive @workout="(date,id)=>emit('workout',date,id)" />
    </details>
  </section>
</template>
