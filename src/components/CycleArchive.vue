<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useLiftStore } from '../store'
import { cycleArchive, cycleDays } from '../cycleHistory'
import { dateKey, formatDate } from '../rhythm'
import { actualExerciseSummary } from '../workoutSummary'
const emit=defineEmits<{workout:[date:string,id?:string]}>()
const store=useLiftStore(),today=dateKey(),selected=ref('')
const groups=computed(()=>cycleArchive(store.state))
watch(groups,groups=>{if(!groups.some(g=>g.id===selected.value))selected.value=groups[0]?.id || ''},{immediate:true})
const group=computed(()=>groups.value.find(g=>g.id===selected.value))
const rows=computed(()=>cycleDays(store.state,selected.value,today))
const completed=computed(()=>rows.value.filter(r=>r.status==='Completed').length)
const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
</script>
<template>
<section v-if="groups.length" class="quiet-section cycle-archive">
  <div class="eyebrow">YOUR CYCLES</div><h2>Full cycle history</h2>
  <p>Browse the whole schedule, saved program editions, and every recorded session.</p>
  <label>Cycle<select v-model="selected"><option v-for="g in groups" :key="g.id" :value="g.id">{{ g.latest.name }} · {{ formatDate(g.start,{month:'short',day:'numeric',year:'numeric'}) }} – {{ formatDate(g.end,{month:'short',day:'numeric',year:'numeric'}) }}</option></select></label>
  <template v-if="group">
    <p>{{ completed }} completed · {{ rows.filter(r=>r.status==='Skipped').length }} skipped · {{ rows.filter(r=>r.status==='Not logged').length }} not logged</p>
    <details class="cycle-editions"><summary>Program & exercises · {{ group.versions.length }} saved {{ group.versions.length===1?'edition':'editions' }}</summary>
      <article v-for="version in group.versions" :key="version.id" class="cycle-edition">
        <h3>{{ version.name }} · {{ version.startDate }}</h3><p>{{ version.weeks }} weeks<template v-if="version.effectiveFrom"> · Effective {{ version.effectiveFrom }}</template></p>
        <p>{{ version.days.map((id,i)=>id?`${weekdays[i]}: ${version.splits.find(s=>s.id===id)?.name || id}`:'').filter(Boolean).join(' · ') }}</p>
        <div v-for="split in version.splits" :key="split.id"><strong>{{ split.name }}</strong><p v-if="!split.items.length" class="muted">No exercises planned.</p><ul v-else><li v-for="item in split.items" :key="item.id">{{ store.state.library.find(e=>e.id===item.exerciseId)?.name || 'Exercise no longer in library' }} · {{ item.sets }} × {{ item.reps }}<template v-if="item.load"> · {{ item.load }} {{ store.state.unit }}</template><template v-if="item.equipment"> · {{ item.equipment }}</template></li></ul></div>
      </article>
    </details>
    <div v-if="rows.length" class="cycle-session-list">
      <article v-for="(row,i) in rows" :key="row.workout?.id || row.date+'-'+i" class="cycle-session">
        <div class="cycle-session-heading"><div><small>{{ formatDate(row.date,{weekday:'short',month:'short',day:'numeric'}) }}</small><strong>{{ row.name }}</strong></div><span class="cycle-session-status">{{ row.status }}</span><button v-if="row.workout" class="text-btn" @click="emit('workout',row.date,row.workout.id)">{{ row.status==='In progress'?'Resume':'View session' }}</button></div>
        <details v-if="row.workout?.exercises.length"><summary>Recorded exercises & sets</summary><div v-for="ex in row.workout.exercises" :key="ex.id" class="training-history-row"><strong>{{ ex.name }}</strong><span>{{ actualExerciseSummary(ex,row.workout.unit).work }}</span></div></details>
      </article>
    </div><p v-else class="muted">No scheduled or recorded sessions in this cycle.</p>
  </template>
</section>
</template>
