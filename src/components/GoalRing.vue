<script setup lang="ts">
defineProps<{ count: number; target: number }>()
</script>
<template>
  <div class="goal-ring" :class="{reached:count>=target}" role="img" :aria-label="count+' of '+target+' weekly workouts complete'">
    <svg viewBox="0 0 92 92" aria-hidden="true">
      <circle v-for="n in target" :key="n" cx="46" cy="46" r="39" pathLength="100"
        :stroke-dasharray="target===1 ? '100 0' : (100/target-4)+' 100'"
        :transform="'rotate('+(-90+360*(n-1)/target+(target===1?0:7.2))+' 46 46)'"
        :class="{filled:n<=count}" />
    </svg>
    <div aria-hidden="true">{{ count }}<small>/{{ target }}</small></div>
  </div>
</template>
<style scoped>
.goal-ring { width:88px; flex:none; display:grid; place-items:center; font-variant-numeric:tabular-nums; }
.goal-ring > * { grid-area:1 / 1; }
.goal-ring svg { width:100%; height:auto; overflow:visible; }
.goal-ring circle { fill:none; stroke:var(--surface-hover); stroke-width:7; stroke-linecap:round; transition:stroke 300ms; }
.goal-ring .filled { stroke:var(--brand-orange); }
.goal-ring.reached .filled { stroke:var(--success); }
.goal-ring div { font-size:26px; font-weight:600; }
.goal-ring small { font-size:16px; color:var(--text-muted); font-weight:500; }
</style>
