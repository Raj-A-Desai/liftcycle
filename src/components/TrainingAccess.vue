<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLiftStore } from '../store'
import { originalHomebase, publicHomebase, otherDeviceLink } from '../deviceAccess'
import DeviceLink from './DeviceLink.vue'

const props = defineProps<{ historyPage?: boolean }>()
const store = useLiftStore()
const page = computed(() => props.historyPage ? 'history' : 'train')
const original = window.location.origin === originalHomebase
const offerLink = ref(original && new URLSearchParams(location.search).get('linkBrowser') === '1')
const busy = ref(false)
const message = ref('')
const savedAddress = computed(() => originalHomebase + '/?linkBrowser=1#/training/' + page.value)
const noTraining = computed(() => !store.state.history.length && !store.state.cycles.length && !store.state.library.length)
const waiting = computed(() => !store.authReady || busy.value)

function dismiss() {
  offerLink.value = false
  const url = new URL(location.href)
  url.searchParams.delete('linkBrowser')
  window.history.replaceState(history.state, '', url)
}
async function linkBrowser() {
  if (!original || !store.userId || store.syncStatus !== 'synced' || busy.value) return
  busy.value = true
  message.value = ''
  try {
    // Only a deliberate click on the already linked origin can issue a link.
    // No destination or credential is accepted from the incoming query.
    const url = new URL(await otherDeviceLink())
    if (url.origin !== publicHomebase) throw Error()
    dismiss()
    window.location.replace(url.href + '&page=' + page.value)
  } catch {
    message.value = 'Could not link both addresses. You can keep training here.'
  } finally { busy.value = false }
}
async function retry() {
  busy.value = true
  try { await store.setSession() } finally { busy.value = false }
}
</script>

<template>
  <aside v-if="offerLink && store.userId && store.syncStatus==='synced'" class="training-access">
    <div>
      <h2>Your saved workouts are here</h2>
      <p>Link the other Homebase address in this browser to sync its local drafts with your saved plan and history.</p>
      <p v-if="message" role="status">{{ message }}</p>
    </div>
    <div class="access-actions">
      <button class="primary" :disabled="busy" @click="linkBrowser">{{ busy ? 'Linking…' : 'Link both addresses' }}</button>
      <button class="text-btn" @click="dismiss">Stay here</button>
    </div>
  </aside>
  <aside v-else-if="noTraining && (!store.authReady || !store.userId || store.syncStatus!=='synced')" class="training-access">
    <h2 v-if="waiting" role="status">Checking for saved workouts…</h2>
    <template v-else>
      <div>
        <h2>Your saved workouts haven’t loaded here</h2>
        <p v-if="store.userId">Check your connection and try again. Any local draft stays on this device.</p>
        <p v-else-if="original">Open a private link from your synced device, or use a one-time recovery email.</p>
        <p v-else>Each Homebase address keeps its own browser data. Open your usual address or use a private link from a synced device.</p>
      </div>
      <div class="access-actions">
        <a v-if="!original && !store.userId" class="primary" :href="savedAddress" target="_blank" rel="noopener noreferrer">Open saved Homebase</a>
        <button class="ghost" @click="retry">Retry sync</button>
        <DeviceLink v-if="!store.userId" />
      </div>
    </template>
  </aside>
</template>

<style scoped>
.training-access { display:flex; align-items:center; flex-wrap:wrap; gap:14px 24px; max-width:1080px; padding:20px; margin:0 0 18px; background:var(--surface-low); border-radius:18px; }
.training-access h2 { font-size:18px; margin:0; }
.training-access p { max-width:58ch; margin:6px 0 0; color:var(--text-secondary); font-size:14px; line-height:1.5; }
.access-actions { display:flex; flex-wrap:wrap; gap:8px 12px; align-items:center; min-width:0; }
.access-actions :deep(.device-link-control) { flex-basis:100%; }
.access-actions :deep(summary) { font-size:14px; min-height:36px; padding:9px 0; cursor:pointer; }
.access-actions :deep(form) { display:grid; gap:8px; min-width:0; }
.access-actions a { display:inline-flex; align-items:center; text-decoration:none; border-radius:12px; background:var(--brand-orange); color:#25182f; font-weight:600; font-size:14px; padding:0 14px; min-height:44px; }
@media(max-width:480px) { .training-access { padding:16px; } .access-actions { gap:6px; } }
</style>
