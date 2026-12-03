<script setup lang="ts">
import { computed, ref } from 'vue'
import { bikeTrends, formatMiles, formatRideDuration, type RideRange } from '../bike'
import { formatDate } from '../rhythm'
import { useLiftStore } from '../store'

const props = defineProps<{ today: string }>()
const emit = defineEmits<{ planner: [] }>()
const store = useLiftStore()
const range = ref<RideRange>(4)
const stats = computed(() => bikeTrends(store.state.bikeRides, props.today, range.value))
const largest = computed(() => stats.value.periods.reduce((max, period) => Math.max(max, period.miles), 0))
function label(date: string) {
  return formatDate(date, range.value === 'all' ? { month: 'short', year: 'numeric' } : { month: 'short', day: 'numeric' })
}
</script>

<template>
  <section id="bike-trends" class="quiet-section bike-trends" aria-labelledby="bike-trends-title" tabindex="-1">
    <div class="bike-trends-head">
      <h2 id="bike-trends-title">Stationary bike</h2>
      <select v-if="store.state.bikeRides.length" v-model="range" aria-label="Bike trends period">
        <option :value="4">Last 4 weeks</option>
        <option :value="12">Last 12 weeks</option>
        <option value="all">All time</option>
      </select>
    </div>
    <template v-if="stats.count">
      <dl class="bike-metrics">
        <div><dt>Distance</dt><dd>{{ formatMiles(stats.miles) }} <small>mi</small></dd></div>
        <div><dt>Ride time</dt><dd>{{ formatRideDuration(stats.seconds) }}</dd></div>
        <div><dt>Rides</dt><dd>{{ stats.count }}</dd></div>
        <div><dt>Avg speed</dt><dd>{{ stats.mph?.toFixed(1) }} <small>mph</small></dd></div>
      </dl>
      <table>
        <caption>{{ range === 'all' ? 'Monthly ride totals' : 'Weekly ride totals' }}</caption>
        <thead><tr><th scope="col">{{ range === 'all' ? 'Month' : 'Week of' }}</th><th scope="col">Miles</th><th scope="col">Time</th><th scope="col">Rides</th></tr></thead>
        <tbody>
          <tr v-for="period in stats.periods" :key="period.date">
            <th scope="row">{{ label(period.date) }}</th>
            <td><span class="mileage"><span class="mileage-track" aria-hidden="true"><i :style="{width: (period.miles / largest * 100) + '%'}"></i></span>{{ formatMiles(period.miles) }}</span></td>
            <td>{{ formatRideDuration(period.seconds) }}</td><td>{{ period.count }}</td>
          </tr>
        </tbody>
      </table>
    </template>
    <p v-else>{{ store.state.bikeRides.length ? 'No rides logged in this period.' : 'Log your first ride in the Planner to see distance, time, and average speed here.' }}</p>
    <button class="text-btn" type="button" @click="emit('planner')">Log a ride in Planner</button>
  </section>
</template>

<style scoped>
.bike-trends { min-width: 0; }
.bike-trends-head { display: flex; align-items: center; justify-content: space-between; gap: .75rem; flex-wrap: wrap; }
.bike-trends-head h2 { margin: 0; }
.bike-trends-head select { width: auto; min-height: 44px; max-width: 100%; font-size: 1rem; }
.bike-metrics { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 1rem; margin: 1.125rem 0; }
.bike-metrics dt, .bike-trends th { color: var(--text-muted); font-size: .875rem; font-weight: 500; }
.bike-metrics dd { margin: .2rem 0 0; font-size: clamp(1.1rem,1.8vw,1.75rem); line-height: 1.15; font-variant-numeric: tabular-nums; }
.bike-metrics small { color: var(--text-muted); font-size: .875rem; }
.bike-trends table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; font-size: .95rem; }
.bike-trends caption { text-align: left; padding-bottom: .375rem; font-weight: 600; }
.bike-trends th, .bike-trends td { padding: .45rem .25rem; text-align: right; }
.bike-trends tbody tr { border-top: 1px solid var(--divider-subtle); }
.bike-trends th:first-child { text-align: left; padding-left: 0; }
.mileage { display: flex; align-items: center; justify-content: flex-end; gap: .65rem; }
.mileage-track { width: clamp(1.25rem,6vw,5rem); height: .3rem; border-radius: 1rem; background: var(--surface-hover); overflow: hidden; }
.mileage-track i { display: block; height: 100%; background: var(--brand-orange); border-radius: inherit; }
.bike-trends .text-btn { min-height: 44px; margin-top: .35rem; }
@media (max-width: 600px) {
  .bike-metrics { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .bike-metrics dd { font-size: 1.4rem; }
  .mileage { gap: .35rem; }
}
</style>
