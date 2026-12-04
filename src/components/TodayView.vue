<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useLiftStore } from '../store'
import { primaryAttention } from '../attention'
import { dayEntries, weekSignals } from '../planning'
import { carryGoalsForward, dateKey, formatDate, formatHour, hourNow, isDone, shiftDay, weekFor } from '../rhythm'
import MomentumPanel from './MomentumPanel.vue'
import PlanAdjustments from './PlanAdjustments.vue'
import IntentionCapture from './IntentionCapture.vue'
const emit = defineEmits<{ rhythm:[date:string]; weeklyGoals:[]; workout:[date:string,id?:string]; guide:[]; training:[] }>()
const store=useLiftStore()
const clock=ref(new Date())
let timer:ReturnType<typeof setInterval>
onMounted(()=>{timer=setInterval(()=>{clock.value=new Date()},30000)})
onBeforeUnmount(()=>clearInterval(timer))
const today=computed(()=>dateKey(clock.value))
const hour=computed(()=>hourNow(clock.value))
const greeting=computed(()=>hour.value<12?'Good morning, Raj.':hour.value<17?'Good afternoon, Raj.':'Good evening, Raj.')
const entries=computed(()=>dayEntries(store.state,today.value))
const attention=computed(()=>primaryAttention(store.state,today.value,hour.value))
const tomorrow=computed(()=>dayEntries(store.state,shiftDay(today.value,1)).find(e=>e.intent==='fixed'&&!e.allDay) || dayEntries(store.state,shiftDay(today.value,1)).find(e=>e.kind==='workout'))
const visibleEntries=computed(()=>entries.value.filter(e=>e.untimed || e.allDay || e.endAt>hour.value || isDone(store.state.rhythm!,today.value,e)).filter(e=>!isDone(store.state.rhythm!,today.value,e)).filter(e=>(attention.value.kind!=='entry' || e.id!==attention.value.entry.id) && !(attention.value.kind==='draft' && e.workout?.id===attention.value.workoutId)).slice(0,4))
const earlier=computed(()=>entries.value.filter(e=>!e.untimed && !e.allDay && e.endAt<=hour.value && !isDone(store.state.rhythm!,today.value,e)).length)
const week=computed(()=>weekSignals(store.state,today.value))
const openGoals = computed(() => week.value.goals.filter(goal => !goal.done))
const training=computed(()=>entries.value.find(e=>e.kind==='workout'))
const guide=computed(()=>(store.state.reviews || []).filter(r=>r.weekEnd<today.value).sort((a,b)=>b.weekStart.localeCompare(a.weekStart))[0])
const capture=ref<InstanceType<typeof IntentionCapture>|null>(null)
function completeGoal(index: number) {
  const week = weekFor(today.value)[0]!
  const goals = carryGoalsForward(store.state.rhythm!.weeklyWins, week)
  const goal = goals[index]
  if (!goal) return
  goal.done = true
  store.state.rhythm!.weeklyWins[week] = goals
}
function toggleEntry(id: string) {
  const entry=entries.value.find(e=>e.id===id);if(!entry)return
  if(entry.kind==='intention'){const i=store.state.rhythm!.intentions?.find(i=>i.id===id);if(i)i.done=!i.done}
  else (store.state.rhythm!.daily[today.value] ||= {})[['read','walk'].includes(id)?id:`task-${id}`]=!isDone(store.state.rhythm!,today.value,entry)
}
</script>
<template>
  <section class="today-page">
    <div class="module-heading"><div><div class="eyebrow">{{ formatDate(today,{weekday:'long',month:'long',day:'numeric'}) }}</div><h1>{{ greeting }}</h1><p>Make room for what matters.</p></div><button class="ghost" aria-label="Quick capture" @click="capture?.open(today)">+ Quick capture</button></div>
    <div class="today-layout">
      <div class="today-primary">
        <section class="attention-area today-attention"><div class="eyebrow">{{ attention.label }}</div><h2>{{ attention.title }}</h2><p v-if="attention.kind==='entry' && !attention.entry.untimed && !attention.entry.allDay" class="attention-time">{{ formatHour(attention.entry.at) }}<template v-if="attention.entry.intent==='fixed'"> – {{ formatHour(attention.entry.endAt) }}</template></p><p>{{ attention.detail }}</p>
          <button v-if="attention.kind==='draft'" class="primary" @click="emit('workout',attention.date,attention.workoutId)">Resume workout</button>
          <button v-else-if="attention.kind==='entry' && attention.entry.kind==='workout'" class="primary" @click="emit('workout',today,attention.entry.workout?.id)">Start workout</button>
          <button v-else-if="attention.kind==='entry' && attention.entry.kind==='intention'" class="primary" @click="toggleEntry(attention.entry.id)">Complete intention</button>
          <button v-else-if="attention.kind==='goal'" class="primary" @click="capture?.open(today,undefined,attention.kind==='goal'?attention.goal.id:undefined)">Make room for a step</button>
          <button v-else class="primary" @click="emit('rhythm',today)">Open today</button>
          <small class="attention-rule">{{ attention.kind==='draft'?'An active workout comes first.':attention.kind==='entry'&&attention.entry.intent==='fixed'?'Fixed commitments take priority when current or within an hour.':attention.kind==='entry'&&attention.entry.kind==='workout'?'Your scheduled session is next when no fixed commitment is imminent.':attention.kind==='entry'?'An open intention, after time-sensitive plans.':attention.kind==='goal'?'Your first unfinished weekly priority.':'Your day has room for a choice.' }}</small>
        </section>
        <section v-if="visibleEntries.length || earlier" class="quiet-section today-agenda"><div class="section-title-row"><div><div class="eyebrow">TODAY</div><h2>Rest of today</h2></div><button class="text-btn" @click="emit('rhythm',today)">Open day →</button></div>
          <article v-for="entry in visibleEntries" :key="entry.id+'-'+entry.at" class="today-entry" :class="entry.intent"><div class="today-time">{{ entry.untimed?'Open':entry.allDay?'All day':formatHour(entry.at) }}<small>{{ entry.intent==='fixed'?'Fixed':'Flexible' }}</small></div><div class="today-entry-copy"><strong>{{ entry.title }}</strong><p>{{ entry.detail }}</p></div><button v-if="entry.kind==='task'||entry.kind==='intention'" class="rhythm-check" :aria-label="'Complete '+entry.title" @click="toggleEntry(entry.id)"></button><button v-else-if="entry.kind==='workout'" class="text-btn" @click="emit('workout',today,entry.workout?.id)">{{ entry.status==='skipped'?'Restore':'Open' }}</button></article>
          <p v-if="!visibleEntries.length" class="muted">The scheduled day is winding down. Leave room to rest, or choose one small intention.</p>
          <button v-if="earlier" class="text-btn muted" @click="emit('rhythm',today)">{{ earlier }} earlier items · review the full day</button>
        </section>
        <section class="quiet-section focus-section">
          <div class="section-title-row">
            <div><div class="eyebrow">FOCUS</div><h2>Your weekly priorities</h2></div>
            <span v-if="week.goals.length" class="muted">{{ week.goalsDone }} / {{ week.goals.length }} complete</span>
          </div>
          <div v-for="goal in openGoals.slice(0, 5)" :key="goal.index" class="home-goal">
            <button class="rhythm-check" :aria-label="'Complete ' + goal.text" @click="completeGoal(goal.index)"></button>
            <span>{{ goal.text }}</span>
          </div>
          <button class="text-btn" @click="emit('weeklyGoals')">
            {{ openGoals.length ? 'Manage weekly goals' : 'Add a weekly goal' }}
          </button>
        </section>
      </div>
      <aside class="today-context"><section v-if="training && !(attention.kind==='draft' || attention.kind==='entry' && attention.entry.kind==='workout')" class="quiet-section training-preview"><div class="eyebrow">TRAINING</div><h2>{{ training?.workout?.name || store.scheduledSplitForDate(today)?.name || 'Room to recover' }}</h2><p>{{ training ? training.status==='completed'?'Today’s session is saved.':training.status==='skipped'?'Today’s session was skipped.':'One session, one exercise at a time.' : 'No workout scheduled today.' }}</p><button class="text-btn" @click="training?emit('workout',today,training.workout?.id):emit('training')">{{ training?.status==='completed'?'View session':training?'Open workout →':'View training week →' }}</button></section><MomentumPanel :anchor="today" />
        <section v-if="guide" class="quiet-section guide-preview"><div class="eyebrow">FROM YOUR GUIDE · {{ formatDate(guide.weekEnd,{month:'short',day:'numeric'}) }}</div><h2>{{ guide.nextWeekFocus }}</h2><p>{{ guide.message }}</p><button class="text-btn" @click="emit('guide')">Read reflection →</button></section>
        <section v-if="hour>=18 && tomorrow" class="quiet-section tomorrow-preview"><div class="eyebrow">TOMORROW</div><h2>{{ tomorrow.title }}</h2><p>{{ tomorrow.allDay?'All day':formatHour(tomorrow.at) }} · {{ tomorrow.intent==='fixed'?'Fixed commitment':'Planned session' }}</p><button class="text-btn" @click="emit('rhythm',shiftDay(today,1))">Look ahead →</button></section>
      </aside>
      <div class="today-adjust"><PlanAdjustments :today="today" /></div>
    </div><IntentionCapture ref="capture" />
  </section>
</template>
